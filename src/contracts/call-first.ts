import { z } from "zod";
import { missPlaceholders } from "./record-output-contracts.js";
import { moneySchema } from "./money.js";

/**
 * call_first: the caller gives an ordered list of calls; o11 runs them in that order and stops at the first hit.
 * o11 never adds, removes or reorders steps. Each step is an ordinary `call` with its own tool and params, billed,
 * limited and recorded as its own call. What counts as a hit is the caller's rule, per step.
 */
export const callFirstToolName = "call_first";
export const maxCallFirstSteps = 10;

/**
 * A place in a result: names joined by dots, with [n] list indexes, e.g. data.email or people[0].id (a leading "$." is
 * allowed). Checked before anything runs: a mistyped path would otherwise read as a miss and pay for the next step.
 */
// A name is a field name, never an expression: "data.email==null" or "data,email" sent as a path would pass as one odd
// name, always miss, and buy every step. A bare "$" is the root marker, not a field, so it is no name either. A list
// index has no leading zeros, as JSON writes it.
// A dotted number is an index too (a.0), so it has no leading zeros either. Slashes, backticks, braces, semicolons and
// backslashes belong to other path syntaxes or to quoting, never to a field name a provider returns.
const pathName = String.raw`(?!\$(?:[.[]|$))(?!0\d)[^.[\]\s=,<>!()"'|&*?/\\\`;{}]+`, pathIndex = String.raw`\[(?:0|[1-9]\d*)\]`;
const pathPattern = new RegExp(`^(?:\\$\\.|\\$(?=\\[))?(?:${pathName}|${pathIndex})(?:\\.${pathName}|${pathIndex})*$`);
export const validHitPath = (path: string) => pathPattern.test(path);
// Only "$." or "$[" is the root marker: a field named "$schema" keeps its "$".
const pathSegments = (path: string) => path.replace(/^\$(?:\.|(?=\[))/, "").replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
export const hitPathSchema = z.string().min(1).max(200)
  .refine(validHitPath, { message: "Not a field path. Use names joined by dots and [n] for list items, such as data.email or people[0].id." });

/**
 * Reads own values only, so an inherited member (toString, an array's length) is never a value. A list takes indexes
 * only. Unlike the shared valueAt, which other readers rely on as it is.
 */
export function ownValueAt(value: unknown, path: string): unknown {
  let current: unknown = value;
  for (const key of pathSegments(path)) {
    if (!current || typeof current !== "object") return undefined;
    if (Array.isArray(current) ? !/^\d+$/.test(key) : !Object.hasOwn(current, key)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** One condition on a step's result. `path` reads the result as the caller sees it (dots and [n] indexes). */
export const hitConditionSchema = z.strictObject({
  path: hitPathSchema.describe("Where to look in the step's result, e.g. \"data.email\" or \"people[0].id\"."),
  equals: z.json().optional().describe("The value must equal this. Works for false, 0 and null (a field that is present and null)."),
  in: z.array(z.json()).min(1).max(50).optional().describe("The value must be one of these."),
  contains: z.string().min(1).max(200).optional().describe("The value, as text, must contain this text (case-insensitive)."),
  minItems: z.number().int().min(1).max(10_000).optional().describe("The value must be a list with at least this many items."),
  exists: z.boolean().optional().describe("false: a hit only when the value is missing or empty. Default: the value must be present and not empty. Empty means null, \"\", [], {} or a placeholder such as \"N/A\", \"none\", \"null\", \"-\", \"not found\" or \"no-results-found\"; false and 0 are values."),
}).refine(rule => rule.exists !== false || (rule.equals === undefined && !rule.in && rule.contains === undefined && rule.minItems === undefined),
  { message: "exists: false means the value is missing or empty, so it cannot be combined with equals, in, contains or minItems." });
export type HitCondition = z.infer<typeof hitConditionSchema>;

/** A path alone means "this field has a value". A list means every condition must hold. */
const hitRuleShape = "Send a field path such as \"data.email\", a condition such as {\"path\":\"data.email\",\"contains\":\"@\"} (path, equals, in, contains, minItems, exists), or a list of 1 to 10 of them.";
export const hitRuleSchema = z.union([hitPathSchema, hitConditionSchema,
  z.array(z.union([hitPathSchema, hitConditionSchema], { error: hitRuleShape })).min(1).max(10)], { error: hitRuleShape });
export type HitRule = z.infer<typeof hitRuleSchema>;

/** Text providers put in the answer field to say "nothing" (compared trimmed, in lower case). They count as empty. */
export const hitPlaceholders: readonly string[] = missPlaceholders.filter(text => text !== "");
/** A present boolean or number is a value: false and 0 are not empty. */
const empty = (value: unknown) => value === undefined || value === null || (Array.isArray(value) && !value.length)
  || (typeof value === "string" && (!value.trim() || hitPlaceholders.includes(value.trim().toLowerCase())))
  || (typeof value === "object" && !Array.isArray(value) && !Object.keys(value as object).length);
/** JSON with object keys in order, so two objects with the same members compare equal however they were written. */
const canonical = (value: unknown): string => Array.isArray(value) ? `[${value.map(canonical).join(",")}]`
  : value && typeof value === "object" ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`
  : JSON.stringify(value) ?? "null";
const same = (left: unknown, right: unknown) => left !== undefined && canonical(left) === canonical(right);

/** Every non-empty text or number inside a value, at any depth, without key names. */
function textValues(value: unknown, found: string[] = []): string[] {
  if (found.length >= 5_000) return found;
  if (typeof value === "string") { if (!empty(value)) found.push(value); }
  else if (typeof value === "number" || typeof value === "boolean") found.push(String(value));
  else if (Array.isArray(value)) for (const item of value) textValues(item, found);
  else if (value && typeof value === "object") for (const item of Object.values(value)) textValues(item, found);
  return found;
}

function conditionHolds(result: unknown, condition: string | HitCondition): boolean {
  const rule = typeof condition === "string" ? { path: condition } : condition;
  // The schema refuses a malformed path before anything runs; a rule that skipped the schema never holds on one.
  if (!validHitPath(rule.path)) return false;
  const value = ownValueAt(result, rule.path);
  if (rule.exists === false) return empty(value);
  // equals and in compare the value as it is, so they can name false, 0, null or a placeholder text. Without them the
  // value must be present and not empty.
  if (rule.equals === undefined && !rule.in && empty(value)) return false;
  if (rule.equals !== undefined && !same(value, rule.equals)) return false;
  if (rule.in && !rule.in.some(option => same(value, option))) return false;
  if (rule.minItems !== undefined && !(Array.isArray(value) && value.length >= rule.minItems)) return false;
  if (rule.contains !== undefined) {
    if (empty(value)) return false;
    // In a list or an object only its text values are searched: a key name ("email") or a placeholder ("N/A") is no answer.
    const text = (typeof value === "string" ? value : textValues(value).join("\n")).slice(0, 200_000).toLowerCase();
    if (!text.includes(rule.contains.toLowerCase())) return false;
  }
  return true;
}

/** The caller's rule against a finished call's result. Pure: the server, the SDK and the CLI share it. */
export function hitRuleHolds(result: unknown, rule: HitRule): boolean {
  return (Array.isArray(rule) ? rule : [rule]).every(condition => conditionHolds(result, condition));
}

/**
 * Whether a finished call is a hit. With a rule, the call must have succeeded and the rule must hold. Without one, the
 * call must have succeeded and o11 must not have classified its output as empty or failed (unclassified output counts
 * as a hit, so give a rule for tools whose "no result" is a normal success).
 */
export function callIsHit(receipt: { state: string; result?: unknown; outputQuality?: { status?: string } | null }, rule?: HitRule): boolean {
  return callHit(receipt, rule).hit;
}

/**
 * The same decision with its reason, for receipts and step results. `receipt.result` is the public result, the one
 * the caller sees. `basis` says who decided: the caller's rule, o11's classification of the output, or nothing
 * ("unclassified": the call succeeded and o11 has no empty signal for this tool, so it counts as a hit).
 */
export function callHit(receipt: { state: string; result?: unknown; outputQuality?: { status?: string } | null }, rule?: HitRule):
  { hit: boolean; basis: "state" | "rule" | "classified" | "unclassified"; reason: string } {
  if (receipt.state !== "succeeded") return { hit: false, basis: "state", reason: `call ${receipt.state}` };
  if (rule !== undefined) {
    const hit = hitRuleHolds(receipt.result, rule);
    return { hit, basis: "rule", reason: hit ? "your hit rule holds" : "your hit rule does not hold" };
  }
  const status = receipt.outputQuality?.status ?? "unknown";
  if (status === "empty" || status === "failed") return { hit: false, basis: "classified", reason: `output classified ${status}` };
  if (status === "complete" || status === "partial") return { hit: true, basis: "classified", reason: `output classified ${status}` };
  return { hit: true, basis: "unclassified", reason: "succeeded; o11 has no empty signal for this tool, so send a hit rule to decide" };
}

const money = moneySchema;

/**
 * States in which a call can still finish, so it is neither a hit nor a miss yet. `unknown` is one: its worker was
 * lost, and the call may be picked up again and bill later, so a list must not go on to pay another provider.
 */
export const openCallStates: readonly string[] = ["queued", "executing", "waiting", "awaiting_approval", "unknown"];

/** A new or malformed receipt state must never authorize spending on another step. */
export const isFinalCallState = (state: unknown) => state === "succeeded" || state === "failed" || state === "cancelled";

/**
 * The `hit` object a receipt gains when the caller sent a rule with `call` or `get_invocation`. Undefined while the
 * call can still finish: a miss reported then would invite a second paid call for the same answer.
 */
export function receiptHit(receipt: unknown, rule: HitRule | undefined) {
  if (rule === undefined || !receipt || typeof receipt !== "object" || !("state" in receipt) || typeof receipt.state !== "string") return undefined;
  if (!isFinalCallState(receipt.state)) return undefined;
  return callHit(receipt as { state: string; result?: unknown; outputQuality?: { status?: string } | null }, rule);
}

/** A step takes `call`'s per-call fields. Run-level fields (cardId, runId, runMaxMicros, idempotencyKey) sit on the list. */
export const callFirstStepSchema = z.strictObject({
  tool: z.string().min(1).max(250),
  params: z.json().optional(),
  query: z.record(z.string(), z.json()).optional(),
  body: z.json().optional(),
  path: z.record(z.string(), z.string()).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  maxCostMicros: money.optional(),
  credentialMode: z.enum(["platform", "customer"]).default("platform"),
  connectionId: z.uuid().optional(),
  allowWrite: z.boolean().default(false),
  acceptRecurring: z.boolean().default(false),
  hit: hitRuleSchema.optional().describe("What a hit is for this step. A field path, a condition, or a list of them. providers gives each tool's ready rule, e.g. {\"path\":\"data.email\",\"contains\":\"@\"}. Omit it and a hit is a succeeded call whose output o11 did not classify empty or failed."),
});

export const callFirstSchema = z.strictObject({
  steps: z.array(callFirstStepSchema).min(1).max(maxCallFirstSteps).describe(`1 to ${maxCallFirstSteps} calls, tried in this order. The list stops at the first hit.`),
  idempotencyKey: z.string().min(1).max(180).optional().describe("One key for the list; generated when omitted and returned as `key`. Step n uses <key>-<n>, so a retry replays finished steps instead of paying twice."),
  firstStep: z.number().int().min(0).max(1000).default(0).describe("Only when continuing a list after a pending step: the number of the first step sent here, from `pending.firstStep`, with the same idempotencyKey and with pending.runId and pending.runMaxMicros as runId and runMaxMicros. Keeps step numbers, keys and the run maximum in line with the original list. A continued list with runMaxMicros and no runId is refused."),
  runId: z.uuid().optional().describe("The run every step is recorded under; generated when omitted and returned as `runId`. Send the returned one when continuing a list."),
  runMaxMicros: money.optional().describe("Spending maximum for the whole list, in USD micros, counted across every call with this runId."),
});

/**
 * What happened to one step. `receipt` is the step's ordinary call receipt with one change to keep the answer small:
 * the hit step's receipt has no `result` (it is the list's top-level `result`), and a miss or failed step's `result`
 * over `maxStepResultChars` characters is replaced by `resultPreview` (its first characters, as JSON text) and
 * `resultTruncated: true`. get_invocation with the receipt's id returns the whole result.
 */
export const maxStepResultChars = 2_000;
export const stepResultPreviewChars = 500;
export const callFirstStepResultSchema = z.object({
  step: z.number().int().min(0),
  tool: z.string(),
  outcome: z.enum(["hit", "miss", "error", "pending", "refused"]),
  /** Who decided hit or miss: see callHit. */
  basis: z.enum(["state", "rule", "classified", "unclassified"]).optional(),
  reason: z.string().optional(),
  /** What this call has billed in total. A step replayed under the same key shows its earlier charge, not a new one. */
  billedMicros: z.string().nullable().optional(),
  /** True when this step's call was made by an earlier send of the same list: its charge is not new. */
  replayed: z.boolean().optional(),
  receipt: z.unknown().optional(),
  /** A step o11 refused or could not start: the same error body a plain `call` answers with. No receipt then. */
  error: z.unknown().optional(),
});

export const callFirstResultSchema = z.object({
  /**
   * hit: a step hit. no_hit: every step ran or was refused for its own reasons, and none hit. pending: a step is still
   * running. stopped: the list ended early on a step that could not be started safely (see `stopped`); later steps did
   * not run and are in `notRun`.
   */
  outcome: z.enum(["hit", "no_hit", "pending", "stopped"]),
  /** The list's idempotency key, sent or generated. */
  key: z.string(),
  /** The run every step was recorded under: the one sent, or one generated for the list. Read its spending with get_run. */
  runId: z.string().optional(),
  /** Index of the step that hit. */
  hitStep: z.number().int().min(0).optional(),
  /** The hit step's result. Always here on a hit, and only here: the hit step's receipt carries no `result`. */
  result: z.unknown().optional(),
  /**
   * Why the list ended early. retryable: a temporary fault (wallet busy, lost connection); send the same list with the
   * same key. key_conflict: the key was used for a different request. run_maximum: the run's maximum refused the step.
   * access: the caller's key or card was refused after earlier steps ran (revoked, paused, tools turned off).
   */
  stopped: z.object({ step: z.number().int().min(0), reason: z.enum(["retryable", "key_conflict", "run_maximum", "access"]) }).optional(),
  steps: z.array(callFirstStepResultSchema),
  /** Steps that were not attempted: after a hit, after a pending step, or after the step the list stopped on. */
  notRun: z.array(z.number().int().min(0)),
  /** One line asking for a review of each paid tool in the list (review-reminder.ts); step receipts carry none. */
  review: z.string().optional(),
  /** The total billed by the steps in this answer, earlier charges of replayed steps included: not new charges only. */
  billedMicros: z.string(),
  /** What this send billed: billedMicros less the charges of steps replayed from an earlier send. */
  newBilledMicros: z.string().optional(),
  /**
   * When a step is still running at the end of the wait: its invocation id, and the steps after it exactly as sent.
   * The caller reads the pending call with get_invocation, then sends `remaining` as a new call_first if it missed.
   */
  pending: z.object({ id: z.string(), waitSeconds: z.number().int().optional(),
    /** The pending step's own rule, so the caller can judge its result with the same rule once it finishes. */
    hit: hitRuleSchema.optional(),
    /** Send these as `steps`, with `firstStep` and the same `key`, if the pending step turns out a miss. */
    remaining: z.array(callFirstStepSchema), firstStep: z.number().int().min(0),
    /** The list's run and its maximum, to send back as `runId` and `runMaxMicros` so the maximum still covers the whole list. */
    runId: z.string().optional(), runMaxMicros: z.string().optional() }).optional(),
});
export type CallFirstResult = z.infer<typeof callFirstResultSchema>;

/**
 * providers: every provider tool for one capability, side by side, with what o11 has measured. Information only:
 * o11 does not pick. Rows come back ordered by tool id unless the caller asks for a sort.
 */
export const providersSchema = z.strictObject({
  capability: z.string().min(1).max(120).optional().describe("A capability id such as people.email.find. Omit it and send query to find capabilities."),
  query: z.string().min(1).max(200).optional().describe("Words describing the job, to list matching capabilities."),
  sort: z.enum(["tool", "price", "hit_rate", "speed"]).default("tool"),
}).refine(input => !!input.capability || !!input.query, { message: "Send capability or query", path: ["capability"] });

export const providerRowSchema = z.object({
  toolId: z.string(),
  provider: z.string(),
  /** Whether this card can run it now, and why not when it cannot. */
  available: z.boolean(),
  unavailableReason: z.string().optional(),
  priceText: z.string().optional(),
  priceMicros: z.string().nullable().optional(),
  priceBasis: z.string().optional(),
  /** How the tool bills, in its own units: "$0.001 / record", "$0.012 / call + $0.00012 / row", "Free". */
  billing: z.string().optional(),
  /** true: a call that finds nothing is still billed. null: not known. */
  billsMiss: z.boolean().nullable().optional(),
  /** What changed about the price lately: "An empty answer now costs $0.01. It was free until December 23, 2026." */
  priceNotice: z.string().optional(),
  calls: z.number().int().optional(),
  successRate: z.number().nullable().optional(),
  hitRate: z.number().nullable().optional(),
  medianSeconds: z.number().nullable().optional(),
  daysSinceLastSuccess: z.number().nullable().optional(),
  /** Set when `calls` and the rates were measured on another ID of the same endpoint, which this tool replaced. */
  measuredAs: z.string().optional(),
  /** The main fields the caller supplies for this job, in the tool's own names. inspect lists all of its inputs. */
  accepts: z.array(z.string()).optional(),
  /** Fields this tool needs with one fixed value (`realtime: true`): send them beside `accepts`, as they are. */
  fixed: z.record(z.string(), z.json()).optional(),
  /** Where the answer sits in this tool's result, when known. For reference: send `hit` when it is given. */
  hitPath: z.string().optional(),
  /** A ready-to-send hit rule that encodes this tool's own "nothing found" answer, when the supported conditions can express it. */
  hit: hitRuleSchema.optional(),
  /** Given instead of `hit` when this tool's "nothing found" answer cannot be written as a rule: read one result first. */
  hitNote: z.string().optional(),
});
export const providersResultSchema = z.object({
  capability: z.string().optional(),
  providers: z.array(providerRowSchema).optional(),
  /** With a query, or when the capability id is not known: the capabilities that match. */
  capabilities: z.array(z.object({ capability: z.string(), description: z.string().optional(), providers: z.number().int() })).optional(),
  note: z.string().optional(),
});
export type ProvidersResult = z.infer<typeof providersResultSchema>;
