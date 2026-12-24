import { z } from "zod";
import { moneySchema } from "./money.js";

/** `failure.codes` of a call that ended because its provider limits requests. */
export const RATE_LIMITED = "RATE_LIMITED";

/** A pending call that waits: for what, when o11 tries again, and one sentence to show. Never sent for a call that is running. */
export const waitingForSchema = z.object({ reason: z.literal("rate_limit"), retryAt: z.iso.datetime(), message: z.string() });
export type WaitingFor = z.infer<typeof waitingForSchema>;
/** The sentence a pending receipt gives for its wait; undefined when the call is not known to wait. */
export const waitingMessage = (receipt: unknown) => receipt && typeof receipt === "object"
  ? waitingForSchema.safeParse((receipt as Record<string, unknown>).waitingFor).data?.message : undefined;

export const skippedStepReason = "Skipped: the provider is limiting requests. Nothing was charged.";
/**
 * Why a list went past a step whose provider limits requests, read from the step's finished receipt; undefined for any other
 * ending. The server and the SDK share it, so a step reads the same whether the list ran in one request or in several.
 */
export function rateLimitedStep(receipt: unknown): string | undefined {
  if (!receipt || typeof receipt !== "object") return undefined;
  const { state, billedMicros, failure } = receipt as Record<string, unknown>;
  const codes = failure && typeof failure === "object" ? (failure as Record<string, unknown>).codes : undefined;
  return state === "failed" && billedMicros === "0" && Array.isArray(codes) && codes.includes(RATE_LIMITED) ? skippedStepReason : undefined;
}

/** Short references remain card-scoped aliases; durable receipt IDs stay UUIDs. */
export const invocationShortIdSchema = z.string().regex(/^[0-9a-fA-F]{8}$/);
export const invocationReferenceSchema = z.union([z.uuid(), invocationShortIdSchema])
  .describe("Invocation shortId (8 characters) or full UUID from a receipt or history. Use the same card.");
export const invocationShortId = (id: string) => id.slice(0, 8).toLowerCase();
export function invocationReferenceMatches(reference: string, id: string) {
  return reference.toLowerCase() === id.toLowerCase() ||
    invocationShortIdSchema.safeParse(reference).success && invocationShortId(reference) === invocationShortId(id);
}

export const invocationStateSchema = z.enum([
  "awaiting_approval", "queued", "executing", "waiting", "succeeded", "failed", "unknown", "cancelled",
]);
export const executionFailureSchema = z.object({
  stage: z.enum(['response-recovery', 'dispatch-authorization', 'routing-credential', 'aggregate-execution',
    'aggregate-receipt', 'native-execution', 'credentials', 'supplier-metering', 'pricing',
    'observe-result', 'result-storage', 'billing-finalization']),
  codes: z.array(z.string().regex(/^[A-Z0-9_]{2,50}$/)).max(4),
  occurredAt: z.iso.datetime(),
  /** Set when nothing reached a supplier and the same call can simply be made again (a busy wallet at dispatch). */
  retryable: z.boolean().optional(),
});
export type ExecutionFailure = z.infer<typeof executionFailureSchema>;
/**
 * The get_invocation wait a pending receipt advertises (`wait.waitSeconds`). Installed CLIs parse receipts with this
 * maximum, so it stays 25 even though a request may hold longer (maxInvocationHoldSeconds).
 */
export const maxInvocationWaitSeconds = 25;
/**
 * The longest get_invocation `waitSeconds` one request can hold (MCP and HTTP), also the MCP `call` wait. It stays
 * under the 60 s default request timeout of MCP SDK clients, which receive one JSON response and no progress.
 */
export const maxInvocationHoldSeconds = 45;
export const invocationLifecycleSchema = z.object({
  polling: z.object({ recommendedAfterMs: z.number().int().nonnegative() }).optional(),
  /** Pending calls: wait in get_invocation instead of polling on a timer; repeat only while still pending. */
  wait: z.object({ operation: z.literal("get_invocation"), waitSeconds: z.number().int().min(1).max(maxInvocationWaitSeconds) }).optional(),
  /** Pending calls: why the call is not running right now, such as a provider that limits requests. A reason this client does not know is left out. */
  waitingFor: waitingForSchema.optional().catch(undefined),
  completedAt: z.iso.datetime().nullable(),
  cancellation: z.object({ supported: z.boolean(), requested: z.boolean() }),
  nextAction: z.enum(["poll", "inspect_result", "request_approval", "request_manager_review", "none"]),
});
export type InvocationLifecycle = z.infer<typeof invocationLifecycleSchema>;
export const invocationHistoryInputSchema = z.strictObject({
  cursor: z.string().max(500).optional(),
  limit: z.number().int().min(1).max(25).default(10),
  state: invocationStateSchema.optional(),
  toolId: z.string().min(1).max(250).optional(),
  runId: z.uuid().optional(),
  /** Only the calls one route or recipe made for itself, by the parent's full invocation id. */
  parentId: z.uuid().optional()
    .describe("Full invocation id of a route or recipe call. Lists the calls it made for you, which are otherwise left out of history."),
  /** Only calls created at or after this instant. */
  since: z.iso.datetime({ offset: true }).optional(),
});
export type InvocationHistoryInput = z.input<typeof invocationHistoryInputSchema>;
/** Lifetime E2B compute on the original create. Separate from the one-time call fee and run totals. */
export const sandboxRuntimeSchema = z.object({
  billingMode: z.enum(["platform", "customer"]),
  heldMicros: moneySchema, chargedMicros: moneySchema, releasedMicros: moneySchema,
});
export type SandboxRuntime = z.infer<typeof sandboxRuntimeSchema>;
export const invocationSummarySchema = z.object({
  id: z.uuid(), shortId: invocationShortIdSchema.optional(), toolId: z.string(), toolName: z.string(), state: invocationStateSchema,
  reservedMicros: moneySchema, billedMicros: moneySchema.nullable(), sandboxRuntime: sandboxRuntimeSchema.optional(),
  createdAt: z.iso.datetime(), completedAt: z.iso.datetime().nullable(), runId: z.uuid().optional(),
});
export const invocationHistoryPageSchema = z.object({
  items: z.array(invocationSummarySchema), cursor: z.string().optional(),
  /** Tools this page paid for that the workspace has not reviewed since; optional for older servers. */
  toReview: z.array(z.string()).optional(),
});
