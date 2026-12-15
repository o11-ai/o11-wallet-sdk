import { z } from "zod";

export const sandboxProviderSchema = z.enum(["boat", "vercel", "e2b"]);
/** Used when a create, help or pricing request names no provider. */
export const defaultSandboxProvider = "e2b" as const;
/** Providers o11 starts and runs sandboxes on. Boat and Vercel are off for now; add one back here to turn it on. */
export const enabledSandboxProviders: readonly z.infer<typeof sandboxProviderSchema>[] = ["e2b"];
export const sandboxProviderEnabled = (provider: string) => enabledSandboxProviders.some(enabled => enabled === provider);
const offNames: Record<string, string> = { boat: "Boat", vercel: "Vercel" };
/** The refusal for a provider that is turned off. Its sandboxes can still be listed, stopped and deleted. */
export const sandboxProviderOffMessage = (provider: string) =>
  `${offNames[provider] ?? provider} sandboxes are turned off on o11 for now. Use E2B: leave out --provider. You can still list, stop and delete existing ${offNames[provider] ?? provider} sandboxes.`;
export const sandboxCommandActions = ["exec", "files-list", "files-stat", "files-lstat", "files-unlink", "files-rm", "files-rmdir",
  "files-rename", "files-copy", "files-access", "files-exists", "files-chmod", "files-chown", "files-symlink", "files-readlink",
  "files-realpath", "files-truncate", "files-mkdtemp", "files-append", "user-default", "user-create", "user-exec", "group-create", "group-add-user", "group-remove-user",
  "user-files-read", "user-files-write", "user-files-mkdir"] as const;
/** A connection reference is the only proxy material allowed in sandbox requests. */
export const sandboxProxyReference = z.strictObject({ connectionId: z.uuid() });
const hostname = z.hostname();
export const sandboxDomain = z.string().max(253).refine(value => {
  const name = value.replace(/^\*\./, "");
  // Numeric hosts belong to the IP parser, including malformed and shortened IP literals.
  return hostname.safeParse(name).success && !/(?:^|\.)(?:\d+|0x[\da-f]+)$/i.test(name);
}, "Use a domain or *.domain");
export const sandboxCidr = z.union([z.cidrv4(), z.cidrv6()]);
export const sandboxIpRange = z.union([z.ipv4(), z.ipv6(), sandboxCidr]);
export const sandboxAllowOut = z.array(z.union([z.literal("*"), sandboxDomain, sandboxIpRange])).max(1000);
export const sandboxDenyOut = z.array(sandboxIpRange).max(1000);
export const sandboxDnsServers = z.array(z.ipv4()).max(10);
export const sandboxEgressLists = z.object({
  allowOut: sandboxAllowOut.optional(), denyOut: sandboxDenyOut.optional(), dnsServers: sandboxDnsServers.optional(),
});
export const sandboxForwardURL = z.url({ protocol: /^https$/ }).refine(value => {
  if (!/^https:\/\/[^/?#\\@\s]+(?:\/[^?#\\\s]*)?$/i.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash;
}, "Use an HTTPS forwarding URL without credentials, query or fragment");

/** Reject inline logins before CLI replay text, transport dispatch or receipts can include them. */
function safeProxyInput(params: Record<string, unknown>) {
  const network = params.network && typeof params.network === "object" ? params.network : {};
  for (const fields of [params, network]) {
    for (const [key, value] of Object.entries(fields)) {
      if (key === "egressProxy") {
        if (!sandboxProxyReference.safeParse(value).success) return false;
      } else if (/^(?:egress)?proxy(?:url|address|username|password|credentials|token|auth|authorization)?$/i.test(key.replace(/[-_]/g, ""))) return false;
    }
  }
  if ("clearEgressProxy" in network || params.clearEgressProxy !== undefined &&
    (params.clearEgressProxy !== true || "egressProxy" in network || params.egressProxy !== undefined)) return false;
  const policy = params.networkPolicy;
  const allow = policy && typeof policy === "object" && "allow" in policy ? policy.allow : undefined;
  if (allow && typeof allow === "object" && !Array.isArray(allow)) {
    for (const rules of Object.values(allow)) {
      if (Array.isArray(rules) && rules.some(rule => rule && typeof rule === "object" && "forwardURL" in rule
        && !sandboxForwardURL.safeParse(rule.forwardURL).success)) return false;
    }
  }
  for (const env of [params.env, params.envVars]) {
    if (env && typeof env === "object" && Object.entries(env).some(([name, value]) =>
      /^(?:(?:https?|all|socks5?|ftp)_)?proxy_(?:user(?:name)?|pass(?:word)?|auth|token|credentials)$/i.test(name)
      || /^(?:https?|all|socks5?|ftp)_proxy$/i.test(name) && typeof value === "string" && value.includes("@"))) return false;
  }
  return true;
}
export const sandboxRequestSchema = z.strictObject({
  action: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  id: z.string().trim().min(1).max(128).optional(),
  provider: sandboxProviderSchema.optional().describe("Leave out: o11 runs sandboxes on E2B. Boat and Vercel are off; name one only to list, stop or delete an existing sandbox there."),
  connectionId: z.uuid().optional(),
  requestId: z.uuid().optional().describe("Reuse this ID and the same input to recover a mutation; uncertain commands are never automatically repeated."),
  params: z.record(z.string().min(1).max(100), z.json()).default({})
    .refine(safeProxyInput, "Use a saved sandbox-proxy connection ID or a credential-free HTTPS forwarding URL. Clear separately with clearEgressProxy=true. Never send proxy credentials.")
    .refine(params => sandboxEgressLists.safeParse(params).success &&
      (params.network === undefined || sandboxEgressLists.safeParse(params.network).success),
      "Check outbound rules. Allow accepts domains, IPs and CIDRs. Deny accepts IPs and CIDRs. DNS servers must be IPv4.").describe(
    "E2B create: network.egressProxy = {connectionId} for a saved sandbox-proxy. network-policy: pass egressProxy at top level or clearEgressProxy=true. Omitted fields stay unchanged. Never send proxy credentials."),
});
export const sandboxSummarySchema = z.object({
  id: z.uuid(), name: z.string(), provider: sandboxProviderSchema, state: z.string(),
});
export const sandboxResultSchema = z.object({
  requestId: z.uuid().optional(), sandbox: sandboxSummarySchema.optional(),
  status: z.string().optional(), data: z.json(),
  /** Create with --size/--cpus/--memory-gb: the provider shape o11 chose and its price. */
  sizing: z.json().optional(),
});
/**
 * Agent sign-ins o11 keeps and refreshes for a person (`o11 login claude|codex`). Account-level actions take no id;
 * ai-login-deliver takes the sandbox id and writes the saved login onto it; ai-access (older sandboxes) takes the sandbox id and returns a placeholder the AI proxy swaps for the real token. Secrets go in on
 * ai-login-save only and never come back out.
 */
export const aiLoginProviderSchema = z.enum(["claude", "codex"]);
export const aiLoginActions = ["ai-login-save", "ai-login-status", "ai-login-delete", "ai-access", "ai-login-deliver"] as const;
/**
 * A login to keep. refreshToken is absent for a Claude login made with `claude setup-token`: a one-year key o11 uses
 * until it expires, then asks the person to sign in again.
 */
export const aiLoginTokenParamsSchema = z.strictObject({
  provider: aiLoginProviderSchema,
  accessToken: z.string().min(1).max(8192), refreshToken: z.string().min(1).max(8192).optional(),
  /** ISO time or Unix milliseconds. */
  expiresAt: z.union([z.iso.datetime({ offset: true }), z.number().int().positive()]),
  accountId: z.string().min(1).max(200).optional(),
  /** Claude only: the scopes its sign-in was granted (claudeAiOauth.scopes), which the refresh asks for again. */
  scopes: z.array(z.string().regex(/^[a-z0-9:_-]{1,100}$/)).max(50).optional(),
});
/**
 * The login the agent made on the person's own o11 sandbox (ostack sandbox_setup): o11 reads its file there, saves it
 * and deletes it. Only the person's own key may send it, for a sandbox they own.
 */
export const aiLoginFromSandboxParamsSchema = z.strictObject({ provider: aiLoginProviderSchema, fromSandbox: z.string().trim().min(1).max(128) });
export const aiLoginSaveParamsSchema = z.union([aiLoginTokenParamsSchema, aiLoginFromSandboxParamsSchema]);
export const aiLoginProviderParamsSchema = z.strictObject({ provider: aiLoginProviderSchema });
/** ai-login-deliver (takes the sandbox id): writes the caller's saved login(s) onto that sandbox now. Never returns a token. */
export const aiLoginDeliverParamsSchema = z.strictObject({ provider: aiLoginProviderSchema.optional() });
export const aiLoginDeliverStatusSchema = z.enum(["added", "missing", "needs-sign-in", "failed"]);
export const aiLoginDeliverResultSchema = z.object({
  agents: z.array(z.object({ provider: aiLoginProviderSchema, status: aiLoginDeliverStatusSchema, expiresAt: z.string().optional() })),
});
export type AiLoginTokens = { accessToken: string; refreshToken: string; expiresAt: string; accountId?: string; scopes?: string[] };
const loginRecord = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const loginText = (value: unknown) => typeof value === "string" ? value : "";
function jwtExpiresAt(token: string) {
  try {
    const exp = loginRecord(JSON.parse(atob((token.split(".")[1] ?? "").replaceAll("-", "+").replaceAll("_", "/")))).exp;
    return typeof exp === "number" ? loginTime(exp * 1000) : undefined;
  } catch { return undefined; }
}
/** An ISO time from Unix milliseconds, or undefined when they are not a valid time. */
function loginTime(milliseconds: number) {
  const time = new Date(milliseconds);
  return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}
/**
 * The refreshable login in an agent's own file: Claude Code's .credentials.json (claudeAiOauth) or Codex's auth.json
 * (tokens). Undefined when it holds none. Shared by `o11 login claude|codex` and ai-login-save fromSandbox.
 */
export function aiLoginFromFile(provider: AiLoginProvider, saved: unknown): AiLoginTokens | undefined {
  if (provider === "codex") {
    const tokens = loginRecord(loginRecord(saved).tokens);
    const accessToken = loginText(tokens.access_token), refreshToken = loginText(tokens.refresh_token), accountId = loginText(tokens.account_id);
    const expiresAt = accessToken && refreshToken ? jwtExpiresAt(accessToken) : undefined;
    return expiresAt ? { accessToken, refreshToken, expiresAt, ...(accountId ? { accountId } : {}) } : undefined;
  }
  const oauth = loginRecord(loginRecord(saved).claudeAiOauth);
  const accessToken = loginText(oauth.accessToken), refreshToken = loginText(oauth.refreshToken);
  const expiresAt = typeof oauth.expiresAt === "number" ? loginTime(oauth.expiresAt) : undefined;
  if (!accessToken || !refreshToken || !expiresAt) return undefined;
  // The refresh asks for the granted scopes again, so they go to o11 with the login.
  const scopes = Array.isArray(oauth.scopes) ? oauth.scopes.filter((scope): scope is string => typeof scope === "string") : [];
  return { accessToken, refreshToken, expiresAt, ...(scopes.length ? { scopes } : {}) };
}
export const aiLoginStatusSchema = z.object({ provider: aiLoginProviderSchema, connected: z.boolean(), expiresAt: z.string().nullable(), needsSignIn: z.boolean() });
export const aiAccessResultSchema = z.object({ provider: aiLoginProviderSchema, baseUrl: z.url(), placeholder: z.string().regex(/^o11ai_/) });
export type AiLoginProvider = z.infer<typeof aiLoginProviderSchema>;
export type SandboxRequest = z.input<typeof sandboxRequestSchema>;
export type SandboxInput = z.infer<typeof sandboxRequestSchema>;
export type SandboxResult = z.infer<typeof sandboxResultSchema>;
export type SandboxProvider = z.infer<typeof sandboxProviderSchema>;

export function sandboxCommandResult(action: string, params: SandboxInput["params"], result: {
  exitCode: number; stdout: string; stderr: string;
}): SandboxResult["data"] {
  if (action === "files-exists") return { exists: result.exitCode === 0 };
  if (action === "user-exec") return { exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr };
  if (result.exitCode !== 0) return { error: "COMMAND_FAILED", exitCode: result.exitCode, stderr: result.stderr };
  if (action === "user-files-read") return { path: params.path ?? null, content: result.stdout };
  if (action === "user-files-write" || action === "user-files-mkdir") return { path: params.path ?? null, username: params.username ?? null };
  const output = result.stdout.trim();
  if (action === "user-create" && typeof params.username === "string") return { username: params.username, homeDir: ["", "home", params.username].join("/") };
  if (action === "group-create" && typeof params.groupname === "string") return { groupname: params.groupname, sharedDir: `/shared/${params.groupname}` };
  if (["files-readlink", "files-realpath", "files-mkdtemp"].includes(action)) return { path: output };
  if (action === "user-default") {
    const [username, group] = output.split("\n");
    if (!username || !group) throw new Error("The sandbox returned an invalid user identity");
    return { username, group };
  }
  if (action === "files-list") {
    const lines = output.split("\n").filter(Boolean);
    if (!params.withFileTypes) return { entries: lines };
    return { entries: lines.map(line => {
      const divider = line.lastIndexOf("|"), name = line.slice(0, divider), type = line.slice(divider + 1);
      if (divider < 1 || !/^[fdlbcps]$/.test(type)) throw new Error("The sandbox returned an invalid directory entry");
      return { name, type, parentPath: params.path ?? "" };
    }) };
  }
  if (["files-stat", "files-lstat"].includes(action)) {
    const fields = output.split("|");
    if (fields.length !== 13 || fields.some((value, index) => !(index === 1 ? /^[0-9a-f]+$/i : /^-?\d+(?:\.\d+)?$/).test(value)))
      throw new Error("The sandbox returned invalid file metadata");
    const values = fields.map((value, index) => index === 1 ? Number.parseInt(value, 16) : Number(value));
    if (!values.every(Number.isFinite)) throw new Error("The sandbox returned invalid file metadata");
    const [size, mode, uid, gid, atime, mtime, ctime, birthtime, nlink, ino, dev, blksize, blocks] = values;
    return z.json().parse({ size, mode, uid, gid, atimeMs: atime! * 1000, mtimeMs: mtime! * 1000, ctimeMs: ctime! * 1000,
      birthtimeMs: birthtime! * 1000, nlink, ino, dev, rdev: 0, blksize, blocks });
  }
  return { completed: true };
}
