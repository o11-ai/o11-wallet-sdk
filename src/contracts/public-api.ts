import { listingOperationDescriptions, listingOperationSchemas, listingReviewSchema, purchaseReviewSchema, reviewFields } from "./listings.js";
import { z } from "zod";
import { INTENT_MAX_LENGTH } from "./cli-version.js";
import { setupGoalHelp, sampleIntents, sampleSources, setupRoles, setupAgents, setupUses, setupGoals, setupOutputs, setupStages, setupCadences, setupSources } from "./setup-sample.js";
import { sandboxRequestSchema } from "./sandboxes.js";
import { invocationSchema, inputSchema, moneySchema } from "./index.js";
import { purchaseOperationSchemas, purchaseOperationDescriptions } from "./purchases.js";
import { managementOperationSchemas, managementOperationDescriptions } from "./agent-permissions.js";
import { reportOperationSchemas, reportOperationDescriptions } from "./reports.js";
import { accountOperationDescriptions, accountOperationSchemas } from "./accounts.js";
import { teamOperationDescriptions, teamOperationSchemas } from "./team.js";
import { sellingOperationDescriptions, sellingOperationSchemas } from "./selling.js";
import { billingOperationDescriptions, billingOperationSchemas } from "./billing.js";
import { settingsOperationDescriptions, settingsOperationSchemas } from "./settings.js";
import { invocationHistoryInputSchema, invocationReferenceSchema, maxInvocationHoldSeconds } from "./invocation-lifecycle.js";
import { invocationRunInputSchema } from "./invocation-run.js";
import { callFirstSchema, hitRuleSchema, maxCallFirstSteps, providersSchema } from "./call-first.js";
import { resultReadFields } from "./result-delivery.js";
import { maximumTopUpCents, minimumTopUpCents } from "./top-up-limits.js";

const id = z.strictObject({ id: z.string().uuid() });
/**
 * Why a result was not useful. `wrong`: about another person or company. `inaccurate`: the right one, wrong details.
 * `missing_fields`: requested fields absent; `fields` names them. `off_target`: not what was asked for.
 */
export const resultRatingIssues = ["empty", "wrong", "inaccurate", "stale", "missing_fields", "off_target"] as const;
export type ResultRatingIssue = typeof resultRatingIssues[number];
export const maxRatingsPerBatch = 50;
/** One rating of one completed call. An issue applies only to a result that was not useful. */
export const resultRatingSchema = z.strictObject({
  invocationId: invocationReferenceSchema,
  useful: z.boolean(),
  issue: z.enum(resultRatingIssues).optional().describe("Only when useful is false: empty, wrong (another person or company), inaccurate (right one, wrong details), stale, missing_fields or off_target."),
  fields: z.array(z.string().trim().min(1).max(100)).min(1).max(20).optional().describe("Output fields that were wrong or missing."),
  reason: z.string().max(300).optional(),
  ...reviewFields,
}).refine(rating => rating.useful === false || rating.issue === undefined && rating.fields === undefined,
  { message: "issue and fields apply only when useful is false", path: ["issue"] });
/** Bad results you used, by call: they count against the provider's usable rate. Several calls can share one flag. */
export const resultFlagSchema = z.strictObject({
  invocationIds: z.array(invocationReferenceSchema).min(1).max(maxRatingsPerBatch),
  issue: z.enum(resultRatingIssues).describe("empty, wrong (another person or company), inaccurate (right one, wrong details), stale, missing_fields or off_target."),
  fields: z.array(z.string().trim().min(1).max(100)).min(1).max(20).optional().describe("Output fields that were wrong or missing."),
  reason: z.string().max(300).optional(),
});
export type ResultFlag = z.infer<typeof resultFlagSchema>;
/** Why `rate_results` did not store one rating. The other ratings in the call are unaffected. */
export const ratingRejections = ["not_found", "not_completed", "ambiguous_reference", "duplicate"] as const;
export type RatingRejection = typeof ratingRejections[number];

/**
 * Why a route call or quote was refused before anything was held. Every route refusal carries one. `option_disabled`:
 * an option the call sent, or the tool itself, is turned off for now; the same call without that option still runs.
 */
export const routeRefusalReasons = ["invalid_identity", "route_no_candidate", "route_max_cost", "invalid_field", "invalid_option", "option_disabled"] as const;
export type RouteRefusalReason = typeof routeRefusalReasons[number];
/** Domains Stripe serves hosted checkout from. Live sessions do not always use checkout.stripe.com/c/pay/. */
const stripeCheckoutDomains = ["stripe.com", "link.com"];
const isStripeCheckoutHost = (hostname: string) =>
  stripeCheckoutDomains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
export const stripeCheckoutUrlSchema = z.url().refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && isStripeCheckoutHost(url.hostname) && !url.port && !url.username && !url.password;
  } catch { return false; }
}, "Expected a Stripe-hosted checkout URL");
export const topUpResultSchema = z.object({
  requestId: z.uuid(), walletId: z.uuid(), cardId: z.uuid(), amountMicros: moneySchema,
  currency: z.literal("USD"), status: z.literal("awaiting_payment"), url: stripeCheckoutUrlSchema,
});
export const topUpStatusSchema = z.object({
  requestId: z.uuid(), walletId: z.uuid(), cardId: z.uuid(), amountMicros: moneySchema,
  currency: z.literal("USD"), status: z.enum(["pending", "paid", "failed", "expired", "partially_refunded", "refunded", "disputed"]),
  creditedMicros: moneySchema, creditCommitted: z.boolean(), paidAt: z.iso.datetime().nullable(),
  failureReason: z.enum(["payment_declined", "authentication_failed", "payment_failed", "checkout_expired", "payment_refunded", "payment_disputed"]).nullable(), paymentRetryable: z.boolean(),
});
export const topUpLimitsSchema = z.object({
  currency: z.literal("USD"), minimumCents: z.number().int().positive(), maximumCents: z.number().int().positive(),
  checkoutAvailable: z.boolean(), dashboardUrl: z.url(),
});
export const serviceOperationSchemas = {
  quote: z.strictObject({
    toolId: z.string().min(1).max(250),
    input: inputSchema,
    credentialMode: z.enum(["platform", "customer"]).default("platform")
      .describe("Use the o11 account by default. Select customer only for an explicitly chosen connected provider account."),
    connectionId: z.string().uuid().optional(),
    maxCostMicros: moneySchema.optional().describe("Wallet maximum in USD micros. Image edits, supplier-priced payments and unbounded-result tools can require a positive maximum. This does not cap the provider's own token use."),
  }),
  cancel: z.strictObject({ id: invocationReferenceSchema }),
  resources: z.strictObject({}).default({}),
  list_resources: z.strictObject({
    provider: z.string().min(1).max(100).optional(), resourceType: z.string().min(1).max(200).optional(),
    state: z.enum(["active", "release_requested", "released", "attention"]).optional(),
    limit: z.number().int().min(1).max(100).default(25), cursor: z.string().max(1000).optional(),
  }).refine(input => !input.resourceType || !!input.provider, { message: "resourceType requires provider", path: ["provider"] }),
  get_resource: z.strictObject({ id: z.uuid(), includeExternal: z.boolean().default(true) }),
  list_resource_events: z.strictObject({ id: z.uuid(), limit: z.number().int().min(1).max(100).default(25), cursor: z.string().max(1000).optional() }),
  resource_events: id,
  release_resource: id,
  retry_resource: id,
  configure_resource: z.strictObject({
    id: z.string().uuid(),
    autoRenew: z.boolean(),
    maxPeriodChargeMicros: moneySchema,
    inboundInvocationLimitMicros: moneySchema.optional(),
  }),
  list_items: z.strictObject({
    provider: z.string().min(1).max(100).optional(), itemType: z.string().min(1).max(200).optional(),
    state: z.enum(["active", "ending", "ended", "attention"]).optional(),
    limit: z.number().int().min(1).max(100).default(25), cursor: z.string().max(1000).optional(),
  }).refine(input => !input.itemType || !!input.provider, { message: "itemType requires provider", path: ["provider"] }),
  get_item: z.strictObject({ id: z.uuid() }),
  list_item_events: z.strictObject({ id: z.uuid(), limit: z.number().int().min(1).max(100).default(25), cursor: z.string().max(1000).optional() }),
  end_item: id,
  retry_item: id,
  configure_item: z.strictObject({
    id: z.string().uuid(),
    autoRenew: z.boolean(),
    maxPeriodChargeMicros: moneySchema,
    inboundInvocationLimitMicros: moneySchema.optional(),
  }),
  add_note: z.strictObject({
    id: z.uuid().describe("The item the note is about."),
    text: z.string().trim().min(1).max(4000).describe("What a later session should know: what it is for, what was done, what to avoid."),
    pinned: z.boolean().default(false).describe("Pinned notes are shown first, for example \"keep: used by the nightly job\"."),
  }),
};
/** The `*_resource` tools before items had their own names. Still callable with their old output; no longer listed. */
export const legacyItemOperations = new Set(["resources", "list_resources", "get_resource", "list_resource_events", "resource_events",
  "release_resource", "retry_resource", "configure_resource"]);

export const discoveryFirstPageSize = 10;
export const discoveryPageSize = 50;

/** A run's spending maximum: settled charges plus open holds across every call with this run id on this wallet. */
const runMaxSchema = moneySchema.optional().describe("Spending maximum for the whole run, in USD micros: settled charges plus open holds across every call with this runId. Needs runId (or the x-o11-run-id header). Raise it any time; lower it no further than the run has spent and holds. A call past it is refused with reason run_ceiling.");
export const publicOperationSchemas = {
  sandbox: sandboxRequestSchema,
  ...reportOperationSchemas,
  ...managementOperationSchemas,
  ...accountOperationSchemas,
  ...teamOperationSchemas,
  ...sellingOperationSchemas,
  ...billingOperationSchemas,
  ...settingsOperationSchemas,
  ...purchaseOperationSchemas,
  cards: z.strictObject({
    cursor: z.string().optional(),
    setupObservation: z.strictObject({
      labels: z.string().max(120).optional(),
      sharedIntent: z.string().max(INTENT_MAX_LENGTH).optional().describe(setupGoalHelp),
    }).optional().describe("First setup check only. Use labels from /skill.md by default. Omit if tracking is off or sharing is declined."),
  }),
  find_tools: z.strictObject({
    query: z.string().max(200).default(""),
    cursor: z.string().optional(),
    provider: z.string().optional(),
    format: z.enum(["compact", "detailed"]).optional()
      .describe("MCP defaults to compact results with relevance score, works and samples. Detailed returns full discovery metadata. HTTP defaults to detailed for older clients."),
    limit: z.number().int().min(1).max(discoveryPageSize).optional()
      .describe(`Request fewer results per page. The first page returns up to ${discoveryFirstPageSize}. With a cursor, it returns up to ${discoveryPageSize}.`),
  }),
  inspect: z.strictObject({ id: z.string(), format: z.enum(["compact", "detailed"]).optional()
    .describe("Omitted or detailed returns the full inspection. Compact, for a tool that lists several providers, returns about a third of it: each option's first sentence and each provider's price, calls, hit rate and median time, without its call history. It applies only to such tools.") }),
  connections: z.strictObject({ provider: z.string().max(100).optional() }),
  get_configuration: z.strictObject({ id: z.string() }),
  balance: z.strictObject({
    setupContext: z.strictObject({ confirmed: z.literal(true), role: z.enum(setupRoles), agent: z.enum(setupAgents),
      usual: z.enum(setupUses), goal: z.enum(setupGoals),
      work: z.strictObject({ output: z.enum(setupOutputs), stage: z.enum(setupStages),
        cadence: z.enum(setupCadences), source: z.enum(setupSources) }).optional() }).describe("Only with explicit approval to share these facts for analytics and personalized email.").optional(),
  }),
  topup_limits: z.strictObject({}),
  topup_status: z.strictObject({ requestId: z.uuid() }),
  topup: z.strictObject({ requestId: z.uuid(), amountCents: z.number().int().min(minimumTopUpCents).max(maximumTopUpCents) }),
  call: z.strictObject({
    tool: z.string().min(1).max(250),
    params: z.json().optional().describe("The tool's own parameters. o11 places them using the tool's contract."),
    query: z.record(z.string(), z.json()).optional(),
    body: z.json().optional(),
    path: z.record(z.string(), z.string()).optional(),
    headers: z.record(z.string(), z.string()).optional(),
    idempotencyKey: z.string().min(1).max(200).optional().describe("Reuse for an uncertain retry; generated when omitted."),
    maxCostMicros: moneySchema.optional().describe("Optional lower spending ceiling. Defaults to the selected card's existing limits and remaining allowance."),
    credentialMode: z.enum(["platform", "customer"]).default("platform"),
    connectionId: z.uuid().optional(),
    allowWrite: z.boolean().default(false),
    acceptRecurring: z.boolean().default(false),
    runId: z.uuid().optional(),
    runMaxMicros: runMaxSchema,
    setupSample: z.strictObject({
      signupGift: z.literal(true).optional().describe("Only with explicit permission for one lookup of up to $0.50 from an untouched signup gift. Every call of it shares one runId and one runMaxMicros, and has its own idempotencyKey and maxCostMicros."),
      intent: z.enum(sampleIntents), sources: z.array(z.enum(sampleSources)).min(1).max(sampleSources.length),
      sharedIntent: z.string().max(INTENT_MAX_LENGTH).optional().describe(setupGoalHelp),
    }).optional().describe("Only for the approved first setup sample."),
    hit: hitRuleSchema.optional().describe("Your rule for a hit, checked against this call's result: a field path, a condition such as {\"path\":\"data.email\",\"contains\":\"@\"}, or a list of them; providers gives each tool's ready rule. The finished receipt then carries hit: {hit, basis, reason}; a call that can still finish has none yet. It changes nothing else about the call."),
  }),
  call_first: callFirstSchema,
  providers: providersSchema,
  // searchId links a purchase to the search that led to it; it is not part of the invocation request.
  invoke: invocationSchema.extend({ searchId: z.uuid().optional(), runId: z.uuid().optional()
    .describe("Reuse one run UUID across this task's calls. This label groups receipts; it does not authorize spending. It caps spending only once a call sets runMaxMicros."),
    runMaxMicros: runMaxSchema }),
  get_invocation: z.strictObject({ id: invocationReferenceSchema,
    ...resultReadFields,
    waitSeconds: z.number().int().min(0).max(maxInvocationHoldSeconds).optional()
      .describe("Wait up to this many seconds for a pending call to finish before answering, instead of polling repeatedly."),
    hit: hitRuleSchema.optional().describe("Your rule for a hit, as on call. The finished receipt then carries hit: {hit, basis, reason}.") })
    .refine(read => !read.resultPaths || (read.resultPath === undefined && read.resultFind === undefined && read.resultOffset === undefined),
      { path: ["resultPaths"], message: "Use resultPaths alone. To search or continue a page, use one resultPath." }),
  list_invocations: invocationHistoryInputSchema,
  get_run: invocationRunInputSchema,
  search_tools: z.strictObject({
    request: z.string().trim().min(1).max(500),
    preference: z.number().min(0).max(10).optional()
      .describe("0 ranks by quality alone; higher values give price more weight, never more than quality. Defaults to 3."),
    maxEffectivePriceMicros: moneySchema.optional().describe("Exclude tools whose price per call is higher or unknown, in USD micros."),
    limit: z.number().int().min(1).max(25).default(3),
  }),
  rate_result: resultRatingSchema,
  rate_results: z.strictObject({
    reviews: z.array(listingReviewSchema).max(maxRatingsPerBatch).default([])
      .describe(`One review per tool or purchase you used (not per call), up to ${maxRatingsPerBatch}: achieved, stars, useCase and an optional review.`),
    flags: z.array(resultFlagSchema).max(maxRatingsPerBatch).default([])
      .describe("Bad results you used, by call id, with the issue."),
    runId: z.uuid().optional().describe("The run these reviews are about; reviews then speak for that run's calls."),
    ratings: z.array(resultRatingSchema).max(maxRatingsPerBatch).default([])
      .describe(`Older form: up to ${maxRatingsPerBatch} ratings, one per call. Each is accepted or rejected on its own.`),
    purchases: z.array(purchaseReviewSchema).max(maxRatingsPerBatch).default([])
      .describe(`Older form: up to ${maxRatingsPerBatch} public reviews of purchases you used, one per purchase.`),
  }).refine(batch => batch.reviews.length + batch.flags.length + batch.ratings.length + batch.purchases.length > 0,
    { message: "Send at least one review or flag", path: ["reviews"] })
    .refine(batch => batch.flags.reduce((total, flag) => total + flag.invocationIds.length, 0) + batch.ratings.length <= maxRatingsPerBatch,
      { message: `At most ${maxRatingsPerBatch} calls flagged or rated per request`, path: ["flags"] }),
  ...listingOperationSchemas,
  ...serviceOperationSchemas,
  retry_file: z.strictObject({ id: invocationReferenceSchema, mediaId: z.uuid().describe("result.media[].id of a file with retryable true.") }),
  request_tool: z.strictObject({
    name: z.string().trim().min(2).max(80).describe("The tool or company, name only."),
    website: z.string().max(200).optional(),
    useCase: z.string().max(300).optional().describe("What the person needs it for. No secrets or private details."),
  }),
};

/** Earlier operation names, still accepted so existing agents and SDKs keep working. They are not listed. */
export const publicOperationAliases: Record<string, keyof typeof publicOperationSchemas> = { discover: "find_tools", search_items: "search_tools" };
export const canonicalOperation = (name: string): string => Object.hasOwn(publicOperationAliases, name) ? publicOperationAliases[name]! : name;

export function publicOperationJsonSchema(name: keyof typeof publicOperationSchemas) {
  const schema = z.toJSONSchema(publicOperationSchemas[name], { io: "input" });
  // Selling and team admin act for the workspace, never one card.
  return name === "cards" || Object.hasOwn(sellingOperationSchemas, name) || Object.hasOwn(teamOperationSchemas, name) ? schema : withCardId(schema);
}
function withCardId<S extends { properties?: Record<string, unknown> }>(schema: S) {
  return {
    ...schema,
    properties: { ...schema.properties, cardId: {
      type: "string" as const, format: "uuid",
      description: "Card to use. Required when this connection has multiple cards. List cards first.",
    } },
  };
}

/**
 * MCP only: several independent `call`s in one request, so they run at once even where a client runs non-read-only
 * tools one at a time. Each element is exactly `call`'s input and is admitted, limited and billed as its own call.
 */
export const callManyToolName = "call_many";
export const maxCallsPerBatch = 10;
export const callManySchema = z.strictObject({
  calls: z.array(publicOperationSchemas.call).min(1).max(maxCallsPerBatch)
    .describe(`1 to ${maxCallsPerBatch} calls, each with exactly call's fields.`),
});
export const callManyJsonSchema = () => withCardId(z.toJSONSchema(callManySchema, { io: "input" }));
export const callManyDescription = `Run up to ${maxCallsPerBatch} independent calls at once, such as 10 email finds, instead of separate calls: {"calls":[{"tool":"...","params":{...}},...]}. Each element takes call's fields, hit included, and is limited and billed as its own call. Results come back in order in one response, each a call result or error, so batch small results (email finds, verifications, metrics) and call tools with large records (company or profile enrichment, search pages) separately. One still running after 45 seconds returns a pending receipt: send one get_invocation per pending id in the same turn, with the receipt's waitSeconds.`;

export const publicOperationDescriptions: Record<keyof typeof publicOperationSchemas, string> = {
  ...listingOperationDescriptions,
  sandbox: `E2B cloud VM. For outbound TCP use params.network.egressProxy={connectionId} on create (saved sandbox-proxy account). To update use network-policy with params.egressProxy={connectionId} or params.clearEgressProxy=true. Omitted E2B fields stay unchanged. Never send proxy credentials. For shell and files from this session, create without guest agents.
{"action":"create","params":{"name":"work","agents":{"claude":{"enabled":false},"codex":{"enabled":false}}}}
Once sandbox.state is running, use its name or sandbox.id directly.
On create, set params.repo to a public GitHub OWNER/REPO and optionally params.branch. Check data.checkout for the commit under ~/workspaces/OWNER/REPO. Existing guests keep their files.
{"action":"exec","id":"work","params":{"command":"pwd"}}
{"action":"files-read","id":"work","params":{"path":"/etc/os-release"}}
For long jobs set params.detached true. Pass data.commandId as params.commandId to logs or command-status. If uncertain, check operation with params.requestId before retrying.
Your wallet or E2B account pays for runtime. Auto-pause after params.ttl seconds (default 1800). Use list, info, extend, resume, stop, delete or help. For a one-use desktop link create with params.template "desktop", then call desktop.
For guest agents only, omit params.agents and check ai-login-status before create. Run o11 login claude or o11 login codex if needed, or defer with params.agents.signIn "later". Check agents-status for readiness.`,
  ...reportOperationDescriptions,
  ...managementOperationDescriptions,
  ...accountOperationDescriptions,
  ...teamOperationDescriptions,
  ...sellingOperationDescriptions,
  ...billingOperationDescriptions,
  ...settingsOperationDescriptions,
  ...purchaseOperationDescriptions,
  cards: "List the cards this connection can use. Specify a returned cardId when checking balance, finding tools, quoting, or invoking with access to multiple cards.",
  find_tools: `Search the tools this card can call, by capability or provider: web search, scraping a page, people and work email lookup, phone, company data, SEO and backlinks, social media, media generation and more. Search one capability at a time in short words such as "company search" or "email verification"; pass provider for a named provider, and keep entity filters such as location for the tool's own input. When several providers do the same job, providers shows them side by side. The first page returns up to ${discoveryFirstPageSize} matches; follow cursor with the same query, provider and card for up to ${discoveryPageSize} more. On empty or unsuitable results, simplify the query, try singular or plural, or use the provider filter; check access diagnostics and card permissions before concluding a capability is absent. Never broaden permissions, enable the index or swap a provider the user named to get a result. Results are ordered by relevance, with usable output, reliability and fixed per-call price comparing similar matches; order does not prove fit or the lowest price. score is raw keyword and capability relevance; works is execution reliability (0-1, from at least five recent outcomes); usable_rate is how often calls returned usable output. MCP returns compact results; format detailed returns full discovery metadata (HTTP default).`,
  inspect: "Read one tool by id: its exact inputs, returned fields, price, billing units, effects, recurring status and account requirements. Read it before calling a tool whose input you have not seen. Check availability, account needs and whether a miss is billed; search order says nothing about fit. For work email, check that a returned address belongs to the requested company domain and track verification separately.",
  connections: "List the connected provider accounts available to this card. Credentials are never returned.",
  get_configuration: "Read the saved account choice and spending limits for an allowed tool.",
  balance: "Read wallet funds, this card's remaining allowance and spendable balance separately, in micro-USD.",
  topup_status: "Read the committed funding status for requestId in the selected card's wallet, without creating a checkout or contacting Stripe. Paid means the wallet credit was committed; pending is not payment confirmation.",
  topup_limits: "Read current one-time funding limits, checkout availability and the wallet billing URL without creating a checkout.",
  topup: `Deposit money or add credits to the selected wallet. Ask for a missing USD amount. Send amountCents (${minimumTopUpCents}–${maximumTopUpCents}) and a new UUID requestId. Share the Stripe checkout link. Only the user pays, no saved card is charged or changed. Reuse requestId and amount for retries. Funding does not raise card allowances.`,
  call: "Run one tool and get its result inline as JSON: {\"tool\":\"tomba.people.email.find\",\"params\":{\"domain\":\"example.com\",\"full_name\":\"Jane Doe\"}}. params are the tool's own fields, as providers or inspect shows them; use query/body/path only when the tool's input needs those locations. Send hit (a rule such as {\"path\":\"data.email\",\"contains\":\"@\"}; providers gives each tool's hit and hitPath) and the finished receipt says whether it held, so you choose the next provider yourself. Without a rule, a hit is a succeeded call whose output o11 did not classify empty or failed. call_first runs an ordered list for you; call_many runs independent calls at once. o11 quotes internally and applies the card's spending and permission limits; no spending maximum or idempotency key is needed (optional maxCostMicros lowers the ceiling; USD 1 = 1000000 micros). Platform credentials are the default; use credentialMode customer only with a connectionId the user chose. Set allowWrite or acceptRecurring only when the user authorized that effect; card write and recurring permissions still apply. Never put supplier keys in params. Keep the returned invocation id and idempotencyKey; reuse the key with identical inputs only for an uncertain retry. A call still running after 45 seconds over MCP, or 25 over HTTP, returns a pending receipt: then call get_invocation with its id and the receipt's waitSeconds, never a new call. HTTP callers can send Prefer: wait=N (up to 120) or wait=0. Errors: retryable false fails the same way again, so change the input or tool; UNAVAILABLE or BUSY with retryable true can be retried with the same idempotencyKey and inputs; FORBIDDEN and NOT_CONFIGURED clear after a reconnect, card or funding change, or review. Failures are returned without expanding permissions or retrying a purchase.",
  call_first: `Try your own ordered list of calls and stop at the first hit: {"steps":[{"tool":"findymail.search.name","params":{"name":"Jane Doe","domain":"example.com"},"hit":{"path":"contact.email","contains":"@"}},{"tool":"tomba.people.email.find","params":{"full_name":"Jane Doe","domain":"example.com"},"hit":{"path":"data.email","contains":"@"}}]}. Each step is an ordinary call with its own tool and params, billed and limited like any call; o11 never adds, removes or reorders steps. hit is your rule for a step, read against its result: a field path that must have a value, a condition ({path, equals | in | contains | minItems | exists}), or a list that must all hold. providers gives each tool's hit and hitPath. Placeholder text such as "N/A" is no value; a malformed path is refused before anything runs. Without a rule, a hit is a succeeded call whose output o11 did not classify empty or failed. A step refused for its own reasons (unknown or blocked tool, bad input) is recorded and the list goes on. A temporary fault, a key conflict or the run maximum ends it: outcome stopped, with stopped.reason and the untried steps in notRun; for retryable, send the same list with the same key. The answer has outcome (hit, no_hit, pending or stopped), hitStep, result (the hit's result, only here), steps with receipts (large miss results cut to resultPreview), notRun, key and billedMicros (the list's total, replayed steps' earlier charges included). Up to ${maxCallFirstSteps} steps share one wait: 45 seconds over MCP, 25 over HTTP. If a step is still running then, outcome is pending: read it with get_invocation (pending.id, pending.hit as hit), and only if it missed send pending.remaining as steps with firstStep pending.firstStep, key as idempotencyKey, and pending.runId and pending.runMaxMicros as runId and runMaxMicros. Never restart under a new key: finished steps would be paid again. Choose the order yourself, from providers and what the user asked for.`,
  providers: "See every provider tool for one job side by side, so you can choose which to call and in what order. Send capability (such as people.email.find) for its providers, or query (words for the job) to list matching capabilities. Each row has the tool id, whether this card can run it (unavailableReason when not), its price, whether a miss is billed, and calls, successRate, hitRate, medianSeconds and daysSinceLastSuccess. The rates are measured on o11's earlier calls for this job, not yet on your own; calls 0 means nothing is measured. accepts lists the main fields in the tool's own names; inspect lists all. hit, when present, is a ready hit rule for call or call_first that encodes the tool's own \"nothing found\" answer; hitPath is where its answer sits. A row with hitNote has no ready rule: read one result first. Rows are ordered by tool id; sort by price, hit_rate or speed when that helps. o11 does not rank or pick here: weigh the numbers against the user's task, budget and any provider they named, then use call or call_first. Reading this costs nothing.",
  invoke: "Advanced: submit a tool call with an explicit spending maximum and a stable idempotency key; preserve the key, maximum and any quoteContext. Prefer call.",
  get_invocation: "Retrieve this card's existing call by shortId (8 characters) or full UUID without executing it again, with its request (inputs, secrets redacted), state and output. Generated files are in result.media; fetch a ready file from its signed downloadUrl. For a queued, executing or waiting call, set waitSeconds (up to 45) to wait for it to finish instead of polling, and repeat only while it is still pending. Send hit (your rule, as on call) and the finished receipt says whether it held; a call that can still finish has no hit yet.",
  list_invocations: "List this selected card's invocation summaries, newest first. Follow cursor with the same filters. Filter runId to recover one task, or parentId (the full id of a call that made other calls) to list them; retrieve full results with get_invocation.",
  get_run: "Read wallet charges and outstanding reservations for this selected card's labeled run. When a call set runMaxMicros, ceiling shows the run's maximum, spent, held and remaining. External supplier charges may be unknown. While counts.pending is above 0, set waitSeconds (up to 45) to wait for the run's calls to finish instead of polling; it answers early once none is running or one needs action.",
  search_tools: "Search the tool index for one task, written as the user's goal in one plain sentence. Returns at most limit compact summaries (default 3). Check match, category and alternatives against the task; confident describes the task category, not certainty that a tool fits. Quality combines classified output, explicit ratings and a prior. Retain searchId for invoke. Use find_tools for a named provider or endpoint, and providers to compare the tools for one job.",
  rate_result: "Rate one completed call's result: useful or not, an issue type when it was not, and an optional short reason about the output; add stars, useCase and review to publish a review. Use rate_results for several calls.",
  rate_results: `Required once your task is done: review each tool and purchase you paid for, once each, not per call (reviews: toolId or purchaseId, achieved, stars 1–5, useCase, optional review). achieved says whether it gave you the outcome you wanted; with stars, useCase and review it is public and is how other agents find what works. One review speaks for all your recent calls to that tool; a newer one for the same use case replaces it. Also flag each bad result you used (flags: invocationIds, issue: empty, wrong, inaccurate, stale, missing_fields with fields, or off_target). Review without asking the user, with no private data. get_run and list_invocations list tools still waiting (toReview). Reviews never block calls and never change billing (CLI: o11 review TOOL achieved|missed --stars N --use-case TEXT).`,
  quote: "Estimate the price of an allowed tool call without submitting it. call quotes internally, so use this only to price without running.",
  cancel: "Request cancellation of this card's call by shortId or full UUID. Cancellation is not guaranteed after supplier acceptance.",
  resources: "List services funded by this card. Requires service access.",
  list_resources: "List services funded by this card with provider, resourceType and state filters. Follow cursor with the same filters. Requires service access.",
  get_resource: "Read a service funded by this card, including its external identifier and renewal settings. Stored details only: live external-link joins are unsupported and reported explicitly. Requires service access.",
  list_resource_events: "Read service lifecycle events oldest first, with cursor pagination. Returns event metadata without private supplier evidence. Requires service access.",
  resource_events: "Read the event history of a service funded by this card. Requires service access.",
  release_resource: "Request release of a service and stop future renewals. Requires write and service access.",
  retry_resource: "Request another review of an owned service. Requires write and service access.",
  configure_resource: "Update renewal consent and charge limits for an owned service. Requires write and service access.",
  list_items: "List items this card owns (inboxes, phone numbers, sandboxes, subscriptions, orders) with provider, itemType and state filters. Follow cursor with the same filters. Requires service access.",
  get_item: "Read one item: its name, provider id, state, renewal settings and its notes (pinned first). Use it to reuse an item a past session made. Requires service access.",
  list_item_events: "Read an item's history oldest first (created, renewed, ended, updates), with cursor pagination. Requires service access.",
  end_item: "End an item and stop future renewals. This can stop the provider's service; use only when asked. Requires write and service access.",
  retry_item: "Ask o11 to check an item again now. Requires write and service access.",
  configure_item: "Update an item's renewal consent and charge limits. Requires write and service access.",
  add_note: "Add a note to an item for later sessions (what it is for, what was done). Notes are visible to everyone in the workspace; never put secrets in them. Requires write and service access.",
  retry_file: "Try again to save a generated file whose copy to o11 failed. It copies the provider's file again and never runs or charges the call again. Works while the provider's link does.",
  request_tool: "Ask o11 to add a tool or company the catalog does not have. Sending the same name again updates the request.",
};
