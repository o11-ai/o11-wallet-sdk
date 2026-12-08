import { z } from 'zod';
import { errorWorthReporting, receiptWorthReporting } from './contracts/report-hint.js';
import { ToolClientError } from './client.js';

// Which failures get the hint is one rule shared with the wallet (report-hint.ts); this file only shapes the command.
const receipt = z.object({ id: z.string().optional(), shortId: z.string().optional(), state: z.string(),
  failure: z.object({ stage: z.string(), retryable: z.boolean().optional() }).optional() });
const reference = (value: z.infer<typeof receipt>) => /^[0-9a-f-]{8,36}$/.test(value.shortId ?? value.id ?? '') ? value.shortId ?? value.id : undefined;

/** The one command that reports a failed call, or nothing when the failure is the caller's to fix. */
export function reportCommand(cli: string, target: { invocation?: string; runId?: string } = {}) {
  return `${cli} report "what went wrong"${target.invocation ? ` --invocation ${target.invocation}` : target.runId ? ` -r ${target.runId}` : ''}`;
}
/** call, status, wait and invoke: a receipt that ended failed or unknown. */
export function receiptReportHint(cli: string, result: unknown) {
  const parsed = receipt.safeParse(result);
  return parsed.success && receiptWorthReporting(parsed.data) ? { report: reportCommand(cli, { invocation: reference(parsed.data) }) } : {};
}
/** first: the step whose call failed. A refused or missed step is not a defect. */
export function firstReportHint(cli: string, result: unknown) {
  const parsed = z.object({ steps: z.array(z.object({ outcome: z.string(), receipt: z.unknown().optional() })) }).safeParse(result);
  if (!parsed.success) return {};
  const failed = parsed.data.steps.flatMap(step => { const value = receipt.safeParse(step.receipt);
    return step.outcome === 'error' && value.success && receiptWorthReporting(value.data) ? [value.data] : []; })[0];
  return failed ? { report: reportCommand(cli, { invocation: reference(failed) }) } : {};
}
/** batch: rows that ran and failed, reported as their run. */
export function batchReportHint(cli: string, result: unknown) {
  const parsed = z.object({ runId: z.uuid(), failed: z.number() }).safeParse(result);
  return parsed.success && parsed.data.failed > 0 ? { report: reportCommand(cli, { runId: parsed.data.runId }) } : {};
}
/** A refused submission: only a server fault is worth reporting. Input, funds, permission, busy and try-again answers name their fix. */
export function errorReportHint(cli: string, cause: unknown) {
  const body = cause instanceof ToolClientError ? z.object({ error: z.string().optional(), retryable: z.boolean().optional() }).safeParse(cause.response).data : undefined;
  return cause instanceof ToolClientError && errorWorthReporting(cause.status, body?.error, body?.retryable) ? { report: reportCommand(cli) } : {};
}
