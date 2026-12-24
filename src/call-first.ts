import { callHit, isFinalCallState, type CallFirstResult, type callFirstSchema } from "./contracts/call-first.js";
import { rateLimitedStep, waitingMessage } from "./contracts/invocation-lifecycle.js";
import { callNotices, type InvocationReceipt } from "./contracts/receipts.js";
import type { z } from "zod";
import type { InvocationWaitOptions, InvocationWaitResult } from "./invocation-wait.js";

export type CallFirstRequest = z.input<typeof callFirstSchema>;
export type CallFirstStepResult = CallFirstResult["steps"][number];
export type CallFirstOptions = {
  /** Longest wait for the whole list, in milliseconds. 0 sends the list once and returns the first answer. */
  waitMs?: number;
  /** A step is still running: its invocation id, before the client waits on it, and what it waits for when the wallet says so. */
  onPending?: (invocationId: string, step: number, waitingFor?: string) => void;
};
/** What the loop needs from a client: one call_first request, and a wait on one invocation. */
export type CallFirstClient = {
  callFirstOnce(request: CallFirstRequest, options?: { waitMs?: number }): Promise<CallFirstResult>;
  waitForInvocationResult(id: string, options?: InvocationWaitOptions): Promise<Pick<InvocationWaitResult<InvocationReceipt>, "outcome" | "receipt">>;
};

const total = (steps: CallFirstStepResult[]) => steps.reduce((sum, step) =>
  sum + (typeof step.billedMicros === "string" && /^\d{1,30}$/.test(step.billedMicros) ? BigInt(step.billedMicros) : 0n), 0n).toString();

/**
 * Runs an ordered list to its end: the first hit, no hit, or the wait limit. When the wallet answers "pending" (a
 * step outlasted its hold), the client waits on that one call, judges it with the step's own rule, and on a miss sends
 * the steps after it under the same key and step numbers. A step that is still running or held for approval when the
 * wait ends is never skipped: the answer stays "pending" and sending the same list with the same key picks it up.
 */
export async function callFirstToEnd(client: CallFirstClient, request: CallFirstRequest, options: CallFirstOptions & { waitMs: number }): Promise<CallFirstResult> {
  const key = request.idempotencyKey ?? crypto.randomUUID();
  const deadline = Date.now() + options.waitMs;
  const steps = new Map<number, CallFirstStepResult>();
  let next: CallFirstRequest = { ...request, idempotencyKey: key };
  // The run the wallet recorded the list under: the one sent, or the one its first answer returned.
  let runId = request.runId;
  // What this command billed: each answer's new charges, and what a pending step billed once it finished.
  let fresh = 0n;
  for (;;) {
    const answer = await client.callFirstOnce(next, { waitMs: Math.max(0, deadline - Date.now()) });
    for (const step of answer.steps) steps.set(step.step, step);
    fresh += BigInt(answer.newBilledMicros ?? answer.billedMicros);
    const pending = answer.pending;
    runId = pending?.runId ?? answer.runId ?? runId;
    const merged = () => { const all = [...steps.values()].sort((a, b) => a.step - b.step); return { key, ...(runId ? { runId } : {}), steps: all, billedMicros: total(all), newBilledMicros: fresh.toString() }; };
    if (answer.outcome !== "pending" || !pending) return { ...answer, ...merged() };
    const open = answer.steps.find(step => step.outcome === "pending"), index = open?.step ?? pending.firstStep - 1;
    const left = deadline - Date.now();
    if (left < 1) return { ...answer, ...merged() };
    options.onPending?.(pending.id, index, waitingMessage(open?.receipt));
    // A failed read leaves the step pending; the call exists, so it is never sent again here.
    const waited = await client.waitForInvocationResult(pending.id, { timeoutMs: left, holdSeconds: pending.waitSeconds }).catch(() => undefined);
    const finished = waited?.receipt, sent = steps.get(index)?.receipt;
    const receipt = finished && { ...finished, ...(sent && typeof sent === "object" ? callNotices(sent) : {}) };
    // A call that can still finish (running, held, state unknown) is not a miss: the later steps stay unsent.
    if (!receipt || waited?.outcome !== "completed" || receipt.id !== pending.id || !isFinalCallState(receipt.state))
      return { ...answer, ...merged() };
    if (typeof receipt.billedMicros === "string" && /^\d+$/.test(receipt.billedMicros)) fresh += BigInt(receipt.billedMicros);
    const verdict = callHit(receipt, pending.hit);
    steps.set(index, { step: index, tool: steps.get(index)?.tool ?? receipt.toolId,
      outcome: verdict.hit ? "hit" : receipt.state === "succeeded" ? "miss" : "error",
      basis: verdict.basis, reason: (pending.remaining.length ? rateLimitedStep(receipt) : undefined) ?? verdict.reason, billedMicros: receipt.billedMicros,
      // As the wallet answers: the hit's result sits at the top level only.
      receipt: verdict.hit ? { ...receipt, result: undefined } : receipt });
    const after = pending.remaining.map((_, offset) => pending.firstStep + offset);
    if (verdict.hit) return { outcome: "hit", hitStep: index, result: receipt.result, notRun: after, ...merged() };
    if (!pending.remaining.length) return { outcome: "no_hit", notRun: [], ...merged() };
    // The run and its maximum travel with the rest of the list, so the maximum still covers the whole list.
    const runMaxMicros = pending.runMaxMicros ?? request.runMaxMicros;
    next = { steps: pending.remaining, firstStep: pending.firstStep, idempotencyKey: key,
      ...(runId ? { runId } : {}), ...(runMaxMicros ? { runMaxMicros } : {}) };
  }
}
