import { z } from "zod";
import { KIT_OBJECT_LIMITS, kitObjectHashSchema } from "./kit-objects.js";
import { playbookIdSchema } from "./playbooks.js";
import { KIT_INSTALL_SCOPES, KIT_UPDATE_POLICIES, kitCreateInput, kitFileInput, kitLineInput, kitSettingsInput, kitSlugInput, kitWebsiteInput } from "./kits.js";

/** A kit by name ("acme-seo") or by any link to it: o11.ai/kits/acme-seo, its skill.md, or the wallet's kit page. */
export const kitRefSchema = z.string().trim().min(1).max(300);

/** The kit name a reference points at, or null when it names no kit (a seller page, another site's path). */
export function kitSlugFromRef(ref: string): string | null {
  const text = ref.trim();
  if (kitSlugInput.safeParse(text).success) return text;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const parts = url.pathname.split("/").filter(Boolean);
  const at = parts.indexOf("kits");
  const slug = at >= 0 ? parts[at + 1] : undefined;
  if (!slug || slug === "sellers") return null;
  return kitSlugInput.safeParse(slug).success ? slug : null;
}

const kit = z.object({ kit: kitRefSchema }).strict();
const none = z.object({}).strict();
/** add and remove: for the whole workspace (owners and admins) or just for me. Left out: the team when you may, else just you. */
const scoped = z.object({ kit: kitRefSchema, scope: z.enum(KIT_INSTALL_SCOPES).optional() }).strict();

/** A binary file to upload before `push`: its kit path, SHA-256 and size. */
export const kitUploadInput = z.object({
  path: z.string().min(1).max(240),
  sha256: kitObjectHashSchema,
  size_bytes: z.number().int().min(1).max(KIT_OBJECT_LIMITS.fileBytes),
}).strict();

/**
 * Everything people do with kits, by name: find and add kits, and make their own for themselves, their team or
 * everyone. The o11 CLI (`o11 kit <action>`), the MCP tool `kit_manage` and the HTTP API each map every action here,
 * and the wallet runs each one the same way for all, so they always do the same things. `write` actions change the
 * workspace.
 */
export const KIT_ACTIONS = {
  list: { write: false, input: none, summary: "Every kit you can add: the store, your team's and your own, marking the ones added." },
  add: { write: true, input: scoped, summary: "Add a kit by name or link, for the team (owners and admins) or just for you (scope me). Default: the team when you may." },
  remove: { write: true, input: scoped, summary: "Remove a kit, for the team or just for you. The team's files and settings for it stay." },
  policy: {
    write: true,
    input: z.object({ kit: kitRefSchema, policy: z.enum(KIT_UPDATE_POLICIES), release: z.string().min(1).max(80).optional() }).strict(),
    summary: "How an added kit takes new releases: auto, ask, or pinned to a release (default: the current one). Needs Manage settings.",
  },
  update: { write: true, input: kit, summary: "Move a kit set to ask to its new live release. Needs Manage settings." },
  options: { write: false, input: kit, summary: "The settings an added kit declares, with the team's values and yours." },
  configure: {
    write: true,
    input: z.object({ kit: kitRefSchema, scope: z.enum(KIT_INSTALL_SCOPES).optional(),
      options: kitSettingsInput.refine((value) => Object.keys(value).length > 0, "Name at least one setting") }).strict(),
    summary: "Save an added kit's settings, for the team (owners and admins) or just for you (scope me, the default). null clears one. Needs Manage settings.",
  },
  runs: {
    write: false,
    // Reads arrive as query text from the CLI and as JSON from MCP.
    input: z.object({ playbook: playbookIdSchema.optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict(),
    summary: "The team's past kit runs, newest first: who ran each, when, its summary and counts.",
  },
  results: { write: false, input: none, summary: "Sent, replied and meetings for each version of the team's message templates, from what runs reported." },
  seller: { write: false, input: none, summary: "The kits you can edit (your own and, for owners and admins, the team's) with where each stands, and the workspace's publisher profile." },
  profile: {
    write: true,
    input: z.object({
      slug: kitSlugInput.describe("The seller page's address, o11.ai/kits/sellers/<slug>."),
      name: kitLineInput(80),
      website: kitWebsiteInput.nullish(),
      about: z.string().trim().max(280).nullish(),
    }).strict(),
    summary: "Change the publisher name, website and line people see on this workspace's public kits. Made for you on the first kit. Owners and admins.",
  },
  create: { write: true, input: kitCreateInput.strict(), summary: "Start a kit just for you (visibility personal, the default) or for your team, with a starter draft that passes the checks." },
  draft: { write: false, input: kit, summary: "Your kit's draft: every file, its release and what the checks found." },
  upload: {
    write: true,
    input: z.object({ uploads: z.array(kitUploadInput).min(1).max(50) }).strict(),
    summary: "Links to upload binary files (images, PDFs, templates) that push then names by sha256.",
  },
  push: {
    write: true,
    input: z.object({ kit: kitRefSchema, files: z.array(kitFileInput).min(1).max(300) }).strict(),
    summary: "Replace your kit's draft with these files and run the checks. Errors block submit; warnings go to the reviewer.",
  },
  try: { write: true, input: kit, summary: "Use your kit's draft yourself before you release it." },
  release: { write: true, input: kit, summary: "Release the draft to the kit's people (just you, or your team) with no review. Public kits update through submit." },
  share: { write: true, input: kit, summary: "Share a kit you made just for you with your whole team. Owners and admins." },
  submit: { write: true, input: kit, summary: "Send the draft to o11 for review to list it publicly. It goes public once a person approves it. Owners and admins." },
  withdraw: { write: true, input: kit, summary: "Take a release out of review, back to draft." },
} as const;

export type KitActionName = keyof typeof KIT_ACTIONS;
export type KitActionInput<N extends KitActionName> = z.infer<(typeof KIT_ACTIONS)[N]["input"]>;
export const KIT_ACTION_NAMES = Object.keys(KIT_ACTIONS) as [KitActionName, ...KitActionName[]];
export const kitActionNameSchema = z.enum(KIT_ACTION_NAMES);
export const isWriteKitAction = (name: KitActionName) => KIT_ACTIONS[name].write;
