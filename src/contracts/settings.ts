import { z } from "zod";
import { maxAvatarChoice } from "./avatars.js";
import { inputSchema } from "./index.js";
import { moneySchema } from "./money.js";
import { deliveryDetailsSchema } from "./purchases.js";

/**
 * Personal and workspace settings for agents, with no browser. Reads need only tool access. Changes need the
 * connection's Manage settings permission, act on the person behind the connection only, and keep the web's own role
 * rules (balance alerts and tool settings: owners and admins). Delegated keys never change settings. Password, email,
 * sign-in methods and account deletion are never changed by an agent: security_links returns the pages for a person.
 */
/** How a person says they heard about o11: one optional tap after sign-up, never required. Attribution only. */
export const heardFromOptions = ["linkedin", "x", "friend", "google", "ai_assistant", "event", "other"] as const;
export type HeardFrom = (typeof heardFromOptions)[number];

export const settingsOperationSchemas = {
  get_settings: z.strictObject({}),
  security_links: z.strictObject({}),
  oauth_apps: z.strictObject({ provider: z.string().min(1).max(100).optional().describe("Only this provider's apps.") }),
  update_profile: z.strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    username: z.string().trim().min(1).max(64).optional(),
    picture: z.number().int().min(1).max(maxAvatarChoice).optional().describe("One of o11's drawn avatars, numbered as in the wallet's picker; 1 is the default."),
    heardFrom: z.enum(heardFromOptions).optional(),
  }).refine(value => value.name !== undefined || value.username !== undefined || value.picture !== undefined || value.heardFrom !== undefined, "Choose a change"),
  update_notifications: z.strictObject({
    topics: z.record(z.string().min(1).max(60), z.boolean()).optional(),
    balanceAlert: z.strictObject({ walletId: z.uuid().optional(), enabled: z.boolean(), thresholdMicros: moneySchema.describe("USD micros") }).optional(),
  }).refine(value => Object.keys(value.topics ?? {}).length > 0 || value.balanceAlert !== undefined, "Choose a change"),
  update_tool_settings: z.strictObject({
    toolId: z.string().min(1).max(250),
    enabled: z.boolean().optional(),
    defaults: inputSchema.optional(),
  }).refine(value => value.enabled !== undefined || value.defaults !== undefined, "Choose a change"),
  save_delivery_profile: z.strictObject({
    id: z.uuid().optional(),
    walletId: z.uuid().optional(),
    name: z.string().trim().min(1).max(100),
    details: deliveryDetailsSchema,
  }),
  appeal_restriction: z.strictObject({
    id: z.uuid(),
    message: z.string().trim().min(10).max(2000),
  }),
  update_developer_mode: z.strictObject({
    enabled: z.boolean().optional().describe("The person's own developer mode in this workspace."),
    everyone: z.boolean().optional().describe("Developer mode for everyone in the workspace who has not chosen. Owners and admins."),
  }).refine(value => value.enabled !== undefined || value.everyone !== undefined, "Choose a change"),
};
export type SettingsOperation = keyof typeof settingsOperationSchemas;

export const settingsOperationDescriptions: Record<SettingsOperation, string> = {
  get_settings: "Read the person's profile, email topics, balance alerts, saved delivery details on this card's wallet, developer mode and any buying restriction, whether this connection may change them, and the page for each.",
  security_links: "Pages for password, email, sign-in methods and account deletion. Hand them to the person; agents never change these.",
  oauth_apps: "The workspace's own OAuth apps, without secrets, and the page to add one. Adding an app needs its client secret, so a person does it on that page. Owners and admins.",
  update_profile: "Change the person's display name or picture (one of o11's drawn avatars, by number), keep or replace their username once (afterwards only support changes it), or record how they heard about o11 (heardFrom, only if they said). Their own profile only. Needs Manage settings.",
  update_notifications: "Turn the person's email topics on or off ({topic id from get_settings: true or false}), or set a wallet's low-balance alert in USD micros, under $100,000 (owners and admins; default wallet: this card's). Needs Manage settings.",
  update_tool_settings: "Turn a tool on or off for the workspace, or save its default inputs. Owners and admins. Needs Manage settings.",
  save_delivery_profile: "Save delivery details (address, phone, instructions) for purchases from a wallet (default: this card's); send id to replace saved ones. Needs Manage settings.",
  appeal_restriction: "Ask o11 once to review a buying restriction from get_settings. Needs Manage settings.",
  update_developer_mode: "Turn developer mode on or off: it shows Developers (backend keys and per-customer spend) in the person's wallet. enabled is their own choice; everyone sets it for the workspace (owners and admins). Needs Manage settings.",
};

/** Settings changes: listed only for a connection with Manage settings, and refused without it. */
export const settingsWriteOperations: ReadonlySet<string> = new Set<SettingsOperation>(
  ["update_profile", "update_notifications", "update_tool_settings", "save_delivery_profile", "appeal_restriction", "update_developer_mode"]);
