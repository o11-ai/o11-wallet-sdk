import { z } from "zod";
import { setupKeyGrantType } from "./contracts/cli-sign-in.js";
import { cliVersionHeader } from "./contracts/cli-version.js";
import { version as sdkVersion } from "../package.json";
import { telemetryHeaders } from "./cli-telemetry-context.js";
import { LoginFailedError } from "./login-errors.js";

const exchangedSchema = z.object({ access_token: z.string().regex(/^o11_[A-Za-z0-9_-]{32,}$/) });
/**
 * A refusal's OAuth code, the wallet's stable credential code and its sentence. KEY_EXPIRED: a setup key past its 15
 * minutes, or one already traded for a CLI key.
 */
const refusedSchema = z.object({ error: z.string().max(80).optional(), code: z.string().max(80).optional(),
  error_description: z.string().max(200).optional() });

/**
 * `login --key-stdin` trades a copied setup key for this CLI's own secret (flow in @o11/tool-contracts/cli-sign-in),
 * so the key in the prompt stops working once the CLI has signed in. With telemetry on, the request names the agent that
 * runs the CLI, which is how o11 knows where the prompt was pasted. A setup key that expired or was already used is
 * refused here with the wallet's reason and the two ways forward (a fresh copy, or email sign-in). Any other key, or a wallet without the exchange, is
 * refused unchanged and the key is used as given; the cards check that follows decides whether it works.
 */
export async function exchangeSetupKey(origin: string, key: string, program = "o11"): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${origin}/oauth/token`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/x-www-form-urlencoded", [cliVersionHeader]: sdkVersion, ...telemetryHeaders() },
      body: new URLSearchParams({ grant_type: setupKeyGrantType, client_id: "o11-wallet-cli", setup_key: key }) });
  } catch {
    throw new LoginFailedError("network", "Could not reach the wallet to sign in. Nothing was saved; run the same command again.");
  }
  if (response.status === 429) throw new LoginFailedError("rate_limited", "Sign-in is rate limited. Wait a minute, then run the same command again.", { status: 429 });
  if (response.status >= 500) throw new LoginFailedError("network", "The wallet could not confirm the sign-in. Run the same command again.", { status: response.status });
  if (!response.ok) {
    const refused = refusedSchema.safeParse(await response.json().catch(() => undefined));
    if (refused.success && refused.data.code === "KEY_EXPIRED")
      throw new LoginFailedError("expired", `${refused.data.error_description?.split(/(?<=\.)\s/)[0] ?? "This setup key no longer works."} A setup key works once, within 15 minutes. Copy setup again in the wallet for a fresh key and run ${program} login again, or sign in with your email: ${program} login --server ${origin} --email YOUR_EMAIL, then ${program} login --server ${origin} --code-stdin with the six-digit code. Nothing was saved.`,
        { status: response.status, ...(refused.data.error ? { oauthError: refused.data.error } : {}) });
    return key;
  }
  const parsed = exchangedSchema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) throw new LoginFailedError("network", "The wallet's answer could not be read. Run the same command again.", { status: response.status });
  return parsed.data.access_token;
}
