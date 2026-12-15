import { z } from "zod";
import type { ToolDefinition } from "./index.js";

export function supportsCustomerAccount(tool: Pick<ToolDefinition, "lifecycle" | "workflowOperation" | "customerAuth">) {
  return tool.lifecycle !== "workspace" && tool.workflowOperation !== "mind.send-email"
    && (tool.lifecycle !== "payment" || Boolean(tool.customerAuth?.length));
}

/**
 * Provider accounts a person or agent connects to a workspace: a sign-in (OAuth) or an API key. Every step works
 * without the wallet UI. Only a provider's own consent page needs a person in a browser, reached through one link.
 *
 * - personal: usable only by cards held by the person who owns the account.
 * - team: usable by any card it is shared with.
 */
export const accountScopes = ["personal", "team"] as const;
export type AccountScope = typeof accountScopes[number];

/** A connect request lasts this long; a provider sign-in started from it lasts 10 minutes. */
export const accountRequestMinutes = 15;
export const accountRequestMaxWaitSeconds = 30;
/** What a connect request reports. `signing_in` means the person is on the provider's page. */
export const accountRequestStatuses = ["waiting", "signing_in", "connected", "choose_account", "cancelled", "provider_rejected", "expired"] as const;
export type AccountRequestStatus = typeof accountRequestStatuses[number];

const connectionId = z.uuid().describe("A connected account, from connections or an earlier connect_account result.");
// Shared with reconnect_account, so a grouped tool lists each field once.
const permission = z.string().min(1).max(40).optional().describe("Sign-in access to ask for: read (default) or manage.");
const task = z.string().trim().max(300).optional().describe("One sentence the person sees: what you need the account for.");
const credentials = z.record(z.string().min(1).max(60), z.string().min(1).max(8000)).optional()
  .describe("For API-key providers: the key fields, only when the person gave them to you. Prefer the link so the key never passes through you. For sandbox-proxy always use the link.");
export const accountOperationSchemas = {
  connect_account: z.strictObject({
    provider: z.string().min(1).max(100).optional().describe("Provider to connect, such as google-search-console or apollo. Starts a new request."),
    permission,
    scope: z.enum(accountScopes).optional().describe("personal (default): only cards held by you. team: cards it is shared with."),
    task,
    credentials,
    requestId: z.uuid().optional().describe("Check an earlier request."),
    connectionId: connectionId.optional().describe("Check an account: its status and, when it needs a choice, the sites or channels to pick from."),
    waitSeconds: z.number().int().min(0).max(accountRequestMaxWaitSeconds).optional()
      .describe(`With requestId: wait up to ${accountRequestMaxWaitSeconds} seconds for the person to finish instead of polling.`),
  }).refine(value => [value.provider, value.requestId, value.connectionId].filter(Boolean).length === 1,
    "Send provider to connect, or requestId or connectionId to check")
    .refine(value => value.provider !== "sandbox-proxy" || !value.credentials,
      "Connect sandbox-proxy using the wallet link. Never send proxy credentials."),
  update_account: z.strictObject({
    connectionId,
    resourceId: z.string().min(1).max(500).optional().describe("The site, channel or account to use, from connect_account's choices."),
    scope: z.enum(accountScopes).optional(),
    addCardIds: z.array(z.uuid()).max(50).optional().describe("Cards that may use this account."),
    removeCardIds: z.array(z.uuid()).max(50).optional().describe("Cards that may no longer use this account."),
  }).refine(value => value.resourceId !== undefined || value.scope !== undefined || !!value.addCardIds?.length || !!value.removeCardIds?.length,
    "Choose a change"),
  remove_account: z.strictObject({ connectionId }),
  reconnect_account: z.strictObject({ connectionId, permission, task, credentials }),
  restore_account: z.strictObject({ connectionId }),
  check_account: z.strictObject({ connectionId }),
};

export const accountOperationDescriptions: Record<keyof typeof accountOperationSchemas, string> = {
  connect_account: `Connect the person's own provider account when a call needs it (CUSTOMER_ACCOUNT_REQUIRED). Send provider (and task): sign-in services return a link to the provider's consent page; key services return a link to a page where the person pastes the key, or take credentials directly. If existingAccounts lists one with onCard true, use that connectionId now. One with onCard false is already connected but not on this card: the link lets the person add it without connecting again, or, with Manage accounts, add it yourself with update_account { connectionId, addCardIds: [cardId] }. One in reconnectAccounts needs a new sign-in: fix it with reconnect_account. Show or open the link and say what it is for. Then call with requestId and waitSeconds until status is connected, and call the tool with credentialMode customer and that connectionId. choose_account: pick a site or channel with update_account. Links last ${accountRequestMinutes} minutes; asking again for the same provider returns the open request.`,
  update_account: "Choose an account's site or channel, change it between personal and team, or add and remove the cards that may use it. With Manage accounts, addCardIds with this card adds an account from connect_account's existingAccounts.",
  remove_account: "Disconnect an account from the workspace. Every card loses access. Only when asked.",
  reconnect_account: "Fix an account that needs a new sign-in or key (reconnect_required, or listed in connect_account's reconnectAccounts) without making a new one. Returns a link like connect_account: the person signs in to o11 and then the provider, or pastes the new key; wait with requestId and waitSeconds. permission defaults to the access the account has now. With Manage accounts, credentials replaces a key directly.",
  restore_account: "Turn a disconnected account back on, with its saved sign-in or key. Needs Manage accounts.",
  check_account: "Check an account with its provider now: whether it still works and what it needs.",
};

/** What connect_account answers. */
export type AccountRequestResult = {
  requestId?: string;
  provider: string;
  method: "oauth" | "api_key";
  status: AccountRequestStatus;
  scope?: AccountScope;
  /** The sign-in access asked for (read, manage). */
  permission?: string;
  /** The page the person opens. Present while the request can still be completed. */
  url?: string;
  expiresAt?: string;
  connectionId?: string;
  /** For choose_account: what to pick from with update_account. */
  choices?: { id: string; name: string }[];
  /** This card, for update_account's addCardIds. */
  cardId?: string;
  /** Accounts for this provider the person already connected. onCard: use it now; otherwise the link lets them add it. */
  existingAccounts?: { connectionId: string; name: string; scope: AccountScope; onCard: boolean }[];
  /** Accounts for this provider on this card that need a new sign-in or key: fix one with reconnect_account. */
  reconnectAccounts?: { connectionId: string; name: string }[];
};
