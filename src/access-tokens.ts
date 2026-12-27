import { z } from "zod";
import { ToolClient } from "./client.js";
import { parseCardAccessUrl } from "./contracts/card-access.js";
import { cliVersionHeader } from "./contracts/cli-version.js";
import { version as sdkVersion } from "../package.json";
import { telemetryHeaders } from "./cli-telemetry-context.js";

export const tokensSchema = z.object({ access_token: z.string().startsWith("o11_"),
  refresh_token: z.string().min(40).optional(), expires_in: z.number().int().positive(), task: z.string().optional() });
export const productionWalletOrigin = "https://go.o11.ai";
export function walletOrigin(value: string) {
  new ToolClient({ baseUrl: value, apiKey: "o11_validation" });
  const url = new URL(value);
  if (url.pathname !== "/") throw new Error("Use the wallet origin without a path");
  return url.origin;
}
export function walletServer(explicit?: string) {
  return walletOrigin(explicit ?? productionWalletOrigin);
}
export async function tokenRequest(baseUrl: string, input: Record<string, string>, resource?: string, signal?: AbortSignal) {
  const origin = walletOrigin(baseUrl);
  const body = new URLSearchParams({ ...input, resource: parseCardAccessUrl(resource ?? `${origin}/mcp`, origin).resource });
  let response: Response;
  try { response = await fetch(`${origin}/oauth/token`, { method: "POST", redirect: "error",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000), headers: { "Content-Type": "application/x-www-form-urlencoded", [cliVersionHeader]: sdkVersion, ...telemetryHeaders() },
    body,
  }); } catch { return { error: "temporarily_unavailable", ambiguous: true } as const; }
  let value: unknown;
  try { value = await response.json(); } catch { return { error: "invalid_response", ambiguous: true } as const; }
  if (!response.ok) {
    const error = z.object({ error: z.string() }).safeParse(value);
    return { error: error.success ? error.data.error : "unavailable", ambiguous: response.status >= 500 || !error.success, status: response.status } as const;
  }
  const parsed = tokensSchema.safeParse(value);
  return parsed.success ? { tokens: parsed.data } as const : { error: "invalid_response", ambiguous: true } as const;
}
