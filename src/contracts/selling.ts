import { z } from "zod";
import { sellerIdSchema } from "./purchases.js";
import { sellerDomainInputSchema } from "./seller-domain.js";

/**
 * Selling on o11 without a browser: the same listings, orders, buyers and payouts the seller pages show, for agents
 * whose connection has Manage selling and whose person is a workspace owner or admin. Each operation runs the seller
 * pages' own checks (wallet-backend modules/selling-agent). Steps that need the person stay links to a seller page:
 * Stripe payout setup and its dashboard (Stripe says its links go only to the signed-in account holder), and secrets.
 * Setup, offer, test order and order change bodies are the seller pages' own and are checked on the server.
 */
// Listed schemas stay short: each group line in the MCP list already says what a field is for.
// Checked as refinements, so the listed schema carries no pattern.
const id = z.string().refine(value => sellerIdSchema.safeParse(value).success, "Listing not found");
const cursor = z.string().max(500).optional();
const version = z.string().min(1).max(100);
const seen = version.optional();
const body = z.record(z.string(), z.unknown());
const website = z.url().max(200);
const profile = {
  name: z.string().trim().min(2).max(80).optional(),
  website: website.optional(),
  description: z.string().trim().max(500).optional(),
  logoUrl: z.url().max(500).nullable().optional(),
};
export const sellerLinkTargets = ["payout_setup", "payout_dashboard", "secrets", "listing"] as const;

export const sellingReadSchemas = {
  seller_listings: z.strictObject({}),
  seller_listing: z.strictObject({ id }),
  seller_orders: z.strictObject({ id, orderId: z.uuid().optional(), all: z.boolean().optional(), cursor }),
  seller_buyers: z.strictObject({ id, cursor }),
  seller_payouts: z.strictObject({ statementId: z.uuid().optional() }),
  seller_domain: sellerDomainInputSchema,
  seller_activity: z.strictObject({
    providerId: z.string().refine(value => /^[a-z0-9][a-z0-9._-]{0,99}$/.test(value), "Provider not found"),
    view: z.enum(["changes", "analytics", "failed_calls"]),
    days: z.number().int().refine(days => [7, 30, 90].includes(days), "Use 7, 30 or 90").optional(),
  }),
  seller_link: z.strictObject({ to: z.enum(sellerLinkTargets), listingId: id.optional() })
    .refine(value => value.listingId !== undefined || value.to.startsWith("payout_"), { path: ["listingId"], message: "Send the listing's ID" }),
};
export const sellingWriteSchemas = {
  create_listing: z.strictObject({ id, ...profile, name: profile.name.unwrap(), website }),
  update_listing: z.strictObject({
    id, ...profile,
    setup: body.optional().describe("Shaped like seller_listing's draft."),
    offer: body.optional().describe("Shaped like seller_listing's offers[].offer."),
    priceListUrl: z.url().max(500).nullable().optional().describe("null turns it off."),
    seen,
  }).refine(value => [[value.name, value.website, value.description, value.logoUrl].some(part => part !== undefined) || undefined,
    value.setup, value.offer, value.priceListUrl].filter(part => part !== undefined).length === 1,
  "Change one thing: profile fields, setup, offer or priceListUrl"),
  test_listing: z.strictObject({ id, order: body.optional(), delivery: body.optional() }),
  verify_listing: z.strictObject({ id }),
  submit_listing: z.strictObject({ id, hash: z.string().refine(value => /^[a-f0-9]{64}$/.test(value), "Send draftHash from seller_listing") }),
  sync_payouts: z.strictObject({}),
  check_domain: sellerDomainInputSchema,
};
export const sellingAdminSchemas = {
  pause_listing: z.strictObject({ id, paused: z.boolean() }),
  delete_listing: z.strictObject({ id, confirm: z.literal(true), offerId: z.string().min(1).max(100).optional(), draft: z.literal(true).optional(), seen })
    .refine(value => !(value.offerId && value.draft), "Send offerId or draft, not both"),
  change_order: z.strictObject({
    id, orderId: z.uuid(), requestId: z.uuid().describe("Reuse only to retry the same change."), seen: version,
    change: body.describe("{action: quote|accept|decline|deliver|cancel|refund|reply, ...} as the order allows."),
  }),
  block_buyer: z.strictObject({ id, buyerId: z.uuid(), blocked: z.boolean(), reason: z.string().trim().min(3).max(500).optional() }),
};
export const sellingOperationSchemas = { ...sellingReadSchemas, ...sellingWriteSchemas, ...sellingAdminSchemas };
export type SellingOperation = keyof typeof sellingOperationSchemas;

export const sellingOperationDescriptions: Record<SellingOperation, string> = {
  seller_listings: "This workspace's listings with their stage (setup, live, paused, stopped), review state and open orders, and API listings not selling yet.",
  seller_listing: "One listing in full: profile, live setup, draft and draftHash, offers with versions, what is missing before review, test results and website check.",
  seller_orders: "A listing's open orders (all: true for finished ones); with orderId, one order with its version and allowed actions.",
  seller_buyers: "A listing's buyers and whether each is blocked.",
  seller_payouts: "Payout account state, terms, statements (newest first) and unpaid sales; with statementId, that statement's lines.",
  seller_domain: "This workspace's verified domains, its code and the three places for it (one is enough). Optional: buyers then see a check mark with the domain. domain shows another the seller owns.",
  seller_activity: "An API listing's watched-file changes, or analytics and failed calls for 7, 30 or 90 days.",
  seller_link: "A seller page link for the person: payout setup or the Stripe dashboard, listing secrets, or a listing's page. Nothing changes.",
  create_listing: "Start a listing with its ID, name and https website. Then verify the website, save a setup and offers, test, and submit.",
  update_listing: "Change one thing on a listing: its profile, its setup (saved as a draft), one offer (new or changed), or its price list URL. Send seen to avoid overwriting another change.",
  test_listing: "Run the purchase test on the saved draft. It places a real test order with your system and ends it.",
  verify_listing: "Check the website file or tag that proves this workspace runs the listing's website.",
  submit_listing: "Send the draft for o11 review, with the draftHash you checked. Refused while steps are missing.",
  sync_payouts: "Read the payout account's state from Stripe now.",
  check_domain: "Look for the code on a domain now: website file, home page tag, DNS record. Says what was found, or why not. Without domain it checks the next one.",
  pause_listing: "Pause new sales on a listing, or resume them. Existing purchases continue.",
  delete_listing: "Delete a listing that was never approved, remove one offer (offerId), or drop the unsent draft (draft). Only when the person asked; needs confirm: true.",
  change_order: "Act on one order as the Orders page does: quote, accept, decline, deliver, cancel, refund or reply. Read it first for its version and actions; refunds return money to the buyer.",
  block_buyer: "Block a buyer from new purchases with a reason, or unblock them.",
};
