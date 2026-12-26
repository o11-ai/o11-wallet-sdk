import { z } from "zod";
import { moneySchema } from "./money.js";
import { maximumTopUpCents, minimumTopUpCents } from "./top-up-limits.js";
import { billingDetailsSchema } from "./billing-details.js";

/**
 * Wallets, funding, saved payment methods, auto-reload, allowances and card lifecycle for agents: everything a person can
 * do for money on the wallet's Billing and Wallet pages, with no browser. Reads need only the wallets the connection can
 * already use. Changes need the connection's Manage billing permission and the person's own wallet role; delegated keys
 * never change billing. Adding a payment method and asking for a higher allowance always answer with a link a person opens.
 */
// One description per shared field, so a grouped tool lists each field once.
const walletRef = z.uuid().describe("From list_wallets; optional when there is one.");
const walletId = walletRef.optional();
const requestId = z.uuid().describe("New UUID per change; reuse to retry, never applied twice.");
const usdCents = z.number().int().min(minimumTopUpCents).max(maximumTopUpCents).describe(`US cents, ${minimumTopUpCents} to ${maximumTopUpCents}.`);
const positiveMoney = moneySchema.refine(value => BigInt(value) > 0n, "Enter an amount above zero");
const cents = (min: number) => z.number().int().min(min).max(100000);
const paymentMethodId = z.string().regex(/^pm_\w+$/).describe("From payment_methods.");
const invoiceId = z.uuid().describe("From invoices.");

export const billingReadOperations = ["list_wallets", "wallet_members", "billing_activity", "payment_methods", "auto_reload", "allowances",
  "billing_details", "invoices", "invoice_link"] as const;
/** Changes that need Manage billing. pay_with_saved_card without it answers with a checkout link instead. */
export const billingWriteOperations = ["create_wallet", "update_wallet", "move_funds", "set_wallet_access", "set_auto_reload",
  "set_default_payment_method", "remove_payment_method", "pay_with_saved_card", "close_card", "issue_card", "resend_card_invitation",
  "decide_allowance_request", "lower_allowance", "set_billing_details", "resend_invoice"] as const;
/** Steps a person finishes from a link; they need no extra permission. */
export const billingLinkOperations = ["add_payment_method", "request_allowance_increase"] as const;
export type BillingOperation = typeof billingReadOperations[number] | typeof billingWriteOperations[number] | typeof billingLinkOperations[number];

export const billingOperationSchemas = {
  list_wallets: z.strictObject({}),
  wallet_members: z.strictObject({ walletId }),
  billing_activity: z.strictObject({ walletId, cursor: z.string().max(200).optional().describe("From the previous page.") }),
  payment_methods: z.strictObject({ walletId }),
  auto_reload: z.strictObject({ walletId }),
  allowances: z.strictObject({ walletId }),
  create_wallet: z.strictObject({ requestId, name: z.string().trim().min(1).max(100),
    assignedMemberId: z.string().min(1).max(100).optional().describe("Member who manages it, from wallet_members.") }),
  update_wallet: z.strictObject({ walletId: walletRef, name: z.string().trim().min(1).max(100).optional(),
    status: z.enum(["active", "suspended", "archived"]).optional().describe("suspended stops spending; archived hides the wallet."),
    assignedMemberId: z.string().min(1).max(100).nullable().optional() })
    .refine(value => value.name !== undefined || value.status !== undefined || value.assignedMemberId !== undefined, "Choose a change"),
  move_funds: z.strictObject({ requestId, fromWalletId: z.uuid(), toWalletId: z.uuid(), amountMicros: positiveMoney })
    .refine(value => value.fromWalletId !== value.toWalletId, "Choose a different wallet"),
  set_wallet_access: z.strictObject({ walletId: walletRef, memberId: z.string().min(1).max(100).describe("From wallet_members."),
    role: z.enum(["viewer", "spender", "manager"]).nullable().describe("null removes access and pauses their cards here.") }),
  set_auto_reload: z.strictObject({ walletId, enabled: z.boolean(),
    thresholdCents: cents(0).describe("Reload below this, in US cents."),
    amountCents: usdCents }),
  set_default_payment_method: z.strictObject({ walletId, paymentMethodId }),
  remove_payment_method: z.strictObject({ walletId, paymentMethodId }),
  pay_with_saved_card: z.strictObject({ walletId, requestId, amountCents: usdCents }),
  close_card: z.strictObject({ id: z.uuid().describe("The card to close, from cards."),
    confirm: z.literal(true).describe("Must be true: closing is permanent.") }),
  issue_card: z.strictObject({ requestId, walletId, name: z.string().trim().min(1).max(100),
    email: z.email().describe("Card holder; they accept from the email."),
    limitMicros: positiveMoney.describe("Spending limit per period, in USD micros."),
    cadence: z.enum(["once", "daily", "weekly", "monthly"]).default("monthly"),
    toolIds: z.array(z.string().min(1).max(250)).min(1).max(1000).default(["*"]).describe("Tools the card may use; [\"*\"] is every tool."),
    expiresAt: z.iso.datetime().optional() }),
  resend_card_invitation: z.strictObject({ id: z.uuid().describe("A card awaiting acceptance.") }),
  decide_allowance_request: z.strictObject({ id: z.uuid().describe("From allowances.pendingRequests."), approve: z.boolean() }),
  lower_allowance: z.strictObject({ id: z.uuid().describe("From allowances.items."),
    limitMicros: moneySchema.optional().describe("New limit, USD micros. Never above the current one."),
    status: z.enum(["paused", "closed"]).optional().describe("paused stops spending until a person resumes it; closed ends it.") })
    .refine(value => value.limitMicros !== undefined || value.status !== undefined, "Choose a lower limit or a status"),
  add_payment_method: z.strictObject({ walletId }),
  request_allowance_increase: z.strictObject({ amountMicros: positiveMoney.describe("New limit for this card, USD micros.") }),
  billing_details: z.strictObject({ walletId }),
  set_billing_details: billingDetailsSchema.extend({ walletId }),
  invoices: z.strictObject({ walletId, cursor: z.string().max(200).optional().describe("From the previous page.") }),
  invoice_link: z.strictObject({ id: invoiceId }),
  resend_invoice: z.strictObject({ id: invoiceId }),
};

export const billingOperationDescriptions: Record<keyof typeof billingOperationSchemas, string> = {
  list_wallets: "List the wallets this connection can see: balance, held funds, status, your role, and whether this connection may change its billing.",
  wallet_members: "List a wallet's workspace members and their wallet roles. Needs a wallet you manage.",
  billing_activity: "Read a wallet's billing activity, newest first: tool charges, refunds, transfers, top-ups and receipt links. Follow cursor for more.",
  payment_methods: "List the workspace's saved cards: brand, last 4, expiry and which is the default. Never returns card numbers.",
  auto_reload: "Read a wallet's auto-reload: on or off, threshold, amount, and why it paused.",
  allowances: "List the allowances you can see on a wallet, with spend this period, and pending limit requests you may decide.",
  create_wallet: "Create a wallet in this workspace. Owners and admins only. Reuse requestId to retry.",
  update_wallet: "Rename a wallet, suspend, archive or reactivate it, or change who manages it.",
  move_funds: "Move available funds between two wallets you manage in this workspace. Reuse requestId to retry; never moves twice.",
  set_wallet_access: "Give a workspace member viewer, spender or manager access to a wallet, or remove it (null).",
  set_auto_reload: "Turn a wallet's auto-reload on or off, or change its threshold and amount. Needs a saved card to turn on; saving clears a pause.",
  set_default_payment_method: "Make a saved card the default for payments and auto-reload.",
  remove_payment_method: "Remove a saved card from the workspace. Only when asked.",
  pay_with_saved_card: "Add funds to a wallet by charging the default saved card now (USD 5 to 1000). Reuse requestId to retry; it never charges twice. Without Manage billing, answers with a checkout link for the person instead. needs_authentication: send the person the returned url.",
  close_card: "Close a card for good: it and its keys stop working, invitations end and renewals stop. Send confirm true. Only when asked.",
  issue_card: "Issue a card on a wallet to a person by email. They accept it from the email link. Reuse requestId to retry.",
  resend_card_invitation: "Send a card's invitation email again and extend it by 48 hours.",
  decide_allowance_request: "Approve or deny a pending allowance limit request on a wallet you manage.",
  lower_allowance: "Lower an allowance's limit, pause it or close it, on a wallet you manage. Raising or resuming one answers with a link for the person.",
  add_payment_method: "Get a secure Stripe link where the person saves a card. Send them the url; card details never pass through you.",
  request_allowance_increase: "Ask for a higher limit on this card. Answers with a link for a person who can approve it.",
  billing_details: "Read the workspace's company billing details printed on invoices: legal name, address, tax ID and its check, invoice email.",
  set_billing_details: "Save the workspace's company billing details for invoices issued from now on. Past invoices stay as issued. EU VAT IDs are checked with VIES.",
  invoices: "List a wallet's top-up invoices and credit notes, newest first, with email status. Follow cursor for more.",
  invoice_link: "Get a one-hour link to an invoice or credit note PDF.",
  resend_invoice: "Email an invoice or credit note again, to the invoice email or else the workspace owner.",
};
