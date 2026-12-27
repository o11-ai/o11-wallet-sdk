import { z } from "zod";
import { supplierPriceReferenceSchema } from "./supplier-price-reference.js";
import { moneySchema, platformAccountHealthSchema } from "./index.js";
import { executionAccountSchema } from "./execution-account.js";
import { priceRangeShape, publishedTariffSchema, tariffRateSchema } from "./published-tariff.js";
import { publishedInputSchema } from "./published-input.js";
import { sandboxRuntimeSchema, executionFailureSchema, invocationLifecycleSchema, invocationShortIdSchema, invocationShortId } from "./invocation-lifecycle.js";
import { toolHealthSummarySchema } from "./health.js";
import { toolNoticeSchema } from "./tool-replacement.js";
import { resultOutcomeSchema, providerResultOutcome, outputQualitySchema, emailConfidenceSchema } from "./result-outcome.js";
export { resultOutcomeSchema, providerResultOutcome, type ResultOutcome } from "./result-outcome.js";
/** Why a settled call cost what it did: charged, answered from a cached identical request, or free. */
export const receiptBillingSchema = z.object({
  basis: z.enum(["charged", "cached", "no_charge"]),
  note: z.string(),
  /**
   * Charged by quantity: the listed price per unit, with any fee per call, the call was admitted at. The supplier can bill
   * a unit lower or higher (plan tiers, a minimum); `billedMicros` is the charge. Absent when the tool lists several prices.
   */
  listedRate: z.string().optional(),
  /** The provider charged more than the call's hold. The caller paid at most the hold; o11 reviews the price. */
  exceededHold: z.literal(true).optional(),
});
export type ReceiptBilling = z.infer<typeof receiptBillingSchema>;
export const receiptSchema = z.object({
  ...invocationLifecycleSchema.partial().shape,
  id: z.string().uuid(),
  shortId: invocationShortIdSchema.optional(),
  runId: z.uuid().optional(),
  cardId: z.uuid().optional(),
  toolId: z.string(),
  toolName: z.string(),
  state: z.enum([
    "awaiting_approval",
    "queued",
    "executing",
    "waiting",
    "succeeded",
    "failed",
    "unknown",
    "cancelled",
  ]),
  canResume: z.boolean().default(false),
  reservedMicros: moneySchema,
  billedMicros: moneySchema.nullable(),
  settlementBasis: z
    .enum(["catalog", "provider", "operator", "none"])
    .nullable(),
  supplierCostMicros: moneySchema.nullable().optional(),
  /** Settled calls only; optional so older servers and clients stay compatible. */
  billing: receiptBillingSchema.optional(),
  sandboxRuntime: sandboxRuntimeSchema.optional(),
  executionAccount: executionAccountSchema.nullable().optional(),
  providerJobId: z.string().nullable(),
  result: z.unknown(),
  error: z.string().nullable(),
  failure: executionFailureSchema.optional(),
  resultOutcome: resultOutcomeSchema.optional(),
  outputQuality: outputQualitySchema.optional(),
  /** Email results only: the provider's verification label on one documented scale (see email-confidence.ts). */
  emailConfidence: emailConfidenceSchema.optional(),
  /** Paid, finished calls only: the line asking for one review of the tool when the task is done (review-reminder.ts). */
  review: z.string().optional(),
  /** The tool still works and stops on a date: what to use instead (tool-replacement.ts). On the answer of the call itself only. */
  notice: toolNoticeSchema.optional().catch(undefined),
  /** The supplier raised its price and the call's own maximum covered it, so it wasn't refused for that. On the answer of the call itself only. */
  priceNotice: z.string().optional(),
  /** awaiting_approval only: what a person must approve, where, and by when. */
  message: z.string().optional(),
  approval: z.object({ status: z.literal("pending"), expiresAt: z.iso.datetime(), url: z.url() }).optional(),
  /** Status reads only: the stored request, secrets redacted. Optional so older servers stay compatible. */
  request: z.object({
    input: z.object({ pathParams: z.record(z.string(), z.unknown()), queryParams: z.record(z.string(), z.unknown()),
      headers: z.record(z.string(), z.unknown()), body: z.unknown().optional() }),
    credentialMode: z.enum(["platform", "customer"]), connectionId: z.string().optional(),
    maxCostMicros: moneySchema, allowWrite: z.boolean(), acceptRecurring: z.boolean(),
  }).optional(),
  createdAt: z.iso.datetime(),
});
export type InvocationReceipt = z.infer<typeof receiptSchema>;
/** What only the answer of the call itself says: its tool stops on a date, its price went up. A later read of the call does not. */
export const callNotices = <N, P>({ notice, priceNotice }: { notice?: N; priceNotice?: P }) => ({ ...(notice ? { notice } : {}), ...(priceNotice ? { priceNotice } : {}) });
export const spendingEligibilitySchema = z.object({
  mode: z.enum(["available", "free_only", "blocked"]),
  reason: z.enum(["wallet_inactive", "wallet_debt", "wallet_unfunded", "allowance_inactive", "allowance_unavailable", "allowance_exhausted", "allowance_exceeded", "hierarchy_invalid"]).optional(),
});
export type SpendingEligibility = z.infer<typeof spendingEligibilitySchema>;
export const balanceSchema = z.object({
  signupCredit: z.discriminatedUnion("granted", [
    z.object({ granted: z.literal(true), amountMicros: moneySchema }),
    z.object({ granted: z.literal(false), message: z.string(), reason: z.string().optional() }),
  ]).optional(),
  availableMicros: moneySchema,
  reservedMicros: moneySchema,
  status: z.enum(["active", "suspended", "archived"]),
  wallet: z.object({ id: z.uuid(), balanceVisible: z.boolean(), availableMicros: moneySchema.nullable(), reservedMicros: moneySchema.nullable(), debtMicros: moneySchema.nullable() }).optional(),
  card: z.object({ id: z.uuid(), remainingAllowanceMicros: moneySchema.nullable(), availableMicros: moneySchema, reservedMicros: moneySchema }).optional(),
  spending: spendingEligibilitySchema.optional(),
  execution: z.object({ ready: z.boolean(), reason: z.literal("runtime_upgrade_required").optional() }).optional(),
});
const discoveryMatchingSchema = z.object({ method: z.literal("capability_rewrite"), query: z.string() });

/** Compact discovery labels include a transport location. Agents pass the field name to call. */
export function discoveryInputNames(raw: unknown): { requiredInputs?: string[]; inspectForInputs?: true } {
  if (!Array.isArray(raw) || !raw.length) return {};
  const names = new Set<string>();
  for (const field of raw) {
    if (typeof field !== "string" || field.startsWith("headers.")) return { inspectForInputs: true };
    const name = field.replace(/^(?:body|queryParams|pathParams)\./, "");
    // A shared name in two locations cannot be expressed as a single flat field.
    if (!name || names.has(name)) return { inspectForInputs: true };
    names.add(name);
  }
  return { requiredInputs: [...names] };
}

/** Small structured constraints on required fields. Optional fields and full schemas stay in inspect. */
const discoveryInputHintsSchema = z.record(z.string(), z.union([
  z.object({ type: z.literal("array"), minItems: z.int().nonnegative().optional(), maxItems: z.int().nonnegative().optional() }),
  z.object({ type: z.literal("object"), enum: z.array(z.record(z.string(), z.boolean())).max(6).optional() }),
]));
export type DiscoveryInputHints = z.infer<typeof discoveryInputHintsSchema>;

const discoveryRoutesSchema = z.array(z.object({ endpoint_id: z.string(), name: z.string(), summary: z.string(), auto_route: z.boolean() })).optional();
/** The judge tool, when the query asks to judge, score or label rows: a pointer beside the results, not one of them. */
const discoverySuggestedSchema = z.array(z.object({ endpoint_id: z.string(), name: z.string(), summary: z.string() })).optional();
export const compactDiscoverySchema = z.object({
  query: z.string(),
  count: z.number().int().nonnegative(),
  total_matches: z.number().int().nonnegative(),
  matching: discoveryMatchingSchema.optional(),
  /** Only a wallet from before routes were deprecated sends this; kept so its answers still parse. */
  routes: discoveryRoutesSchema,
  suggested: discoverySuggestedSchema,
  results: z.array(z.object({
    endpoint_id: z.string(), name: z.string(), provider: z.string(), bulk: z.literal(true).optional(),
    recent: z.object({
      p50Ms: z.number().int().nonnegative().optional(), timedCalls: z.number().int().positive().optional(),
      medianPaidMicros: z.string().regex(/^\d+$/).optional(), paidCalls: z.number().int().positive().optional(),
      sampledRows: z.number().int().positive().optional(), rowsWithText: z.number().int().nonnegative().optional(),
      rating: z.number().min(0).max(1).optional(), ratings: z.number().int().positive().optional(),
    }).optional(),
    usd_per_call: z.number().nonnegative().nullable(), price_text: z.string().nullable().optional(), chargeMaxMicros: z.string().regex(/^\d+$/).optional(), no_key_needed: z.boolean(),
    score: z.number().nonnegative().nullable(), works: z.number().min(0).max(1).nullable(),
    samples: z.number().int().nonnegative().nullable(),
    usable_rate: z.number().min(0).max(1).nullable().optional(),
    usable_samples: z.number().int().nonnegative().nullable().optional(),
    inputHints: discoveryInputHintsSchema.optional(), inspectForInputs: z.literal(true).optional(),
    // Older SDKs strip unknown row fields but reject new variants inside inputHints.
    fixedInputs: z.record(z.string(), z.number()).optional(),
    outputFields: z.array(z.string().max(100)).max(6).optional(),
    requiredInputs: z.array(z.string()).max(6).optional(), write: z.boolean().optional(), recurring: z.boolean().optional(),
  })),
  cursor: z.string().optional(),
  access: z.object({ availableToolCount: z.number().int().nonnegative(), unavailableToolIds: z.array(z.string()) }).optional(),
  next: z.string(),
});
export const discoverySchema = z.object({
  // Optional: wallets before these fields still parse.
  routes: discoveryRoutesSchema,
  suggested: discoverySuggestedSchema,
  query: z.string().optional(),
  total_matches: z.number().int().nonnegative().optional(),
  fallback: z.literal("discover").optional(),
  notices: z.array(z.string()).optional(),
  matching: discoveryMatchingSchema.optional(),
  access: z.object({ availableToolCount: z.number().int().nonnegative(), unavailableToolIds: z.array(z.string()) }).optional(),
  items: z.array(
    z.object({
      id: z.string(),
      endpoint: z.string().optional(),
      name: z.string(),
      provider: z.string(),
      score: z.number().nullable().optional(),
      bulk: z.literal(true).optional(),
      description: z.string().optional(),
      availability: z.enum(["configured", "requires_adapter"]).optional(),
      unavailableReason: z.string().optional(),
      inputContract: publishedInputSchema.optional(),
      requiresCustomerCredentials: z.boolean().optional(),
      platformAccountAvailable: z.boolean().optional(),
      platformAccountHealth: platformAccountHealthSchema.optional(),
      health: toolHealthSummarySchema.optional(),
      platformAccountInstalled: z.boolean().optional(),
      effect: z.enum(["read", "write"]).optional(),
      price: z.object({
        micros: moneySchema.nullable(),
        basis: z.enum(["free", "call", "variable"]),
        evidence: z.string(),
        requiresSupplierRate: z.boolean().optional(),
        supplierQuoteAtExecution: z.boolean().optional(),
        supplierReference: supplierPriceReferenceSchema.optional(),
      modelTokenPricing: z.object({ directoryToolId: z.string().min(1), sourceUrl: z.url(), formula: z.string().min(1) }).optional(),
        tariff: publishedTariffSchema.optional(),
        pricingBasis: z.enum(["supplier_at_cost", "published_tariff"]).optional(),
        unavailableReason: z.string().optional(),
        unit: z.string().optional(),
        rates: z.array(tariffRateSchema).optional(),
        ...priceRangeShape,
      }),
    }),
  ),
  cursor: z.string().optional(),
});

/** Classify historical receipts from servers that predate resultOutcome. */
export function parseReceipt(value: unknown): InvocationReceipt {
  const receipt = receiptSchema.parse(value);
  if (receipt.shortId && receipt.shortId.toLowerCase() !== invocationShortId(receipt.id))
    throw new Error("Receipt shortId does not match its invocation id");
  const resultOutcome = receipt.resultOutcome ?? providerResultOutcome(receipt.toolId, receipt.result);
  return resultOutcome ? { ...receipt, resultOutcome } : receipt;
}
