import { z } from "zod";
import { setupKeyGrantType } from "./contracts/cli-sign-in.js";
import { LoginFailedError } from "./login-errors.js";

const exchangedSchema = z.object({ access_token: z.string().regex(/^o11_[A-Za-z0-9_-]{32,}$/) });

/**
 * `login --key-stdin` trades a copied setup key for this CLI's own secret (flow in @o11/tool-contracts/cli-sign-in),
 * so the key in the prompt stops working once the CLI has signed in. Any other key, or a wallet without the exchange,
 * is refused unchanged and the key is used as given; the cards check that follows decides whether it works.
 */
export async function exchangeSetupKey(origin: string, key: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${origin}/oauth/token`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: setupKeyGrantType, client_id: "o11-wallet-cli", setup_key: key }) });
  } catch {
    throw new LoginFailedError("network", "Could not reach the wallet to sign in. Nothing was saved; run the same command again.");
  }
  if (response.status === 429) throw new LoginFailedError("rate_limited", "Sign-in is rate limited. Wait a minute, then run the same command again.", { status: 429 });
  if (response.status >= 500) throw new LoginFailedError("network", "The wallet could not confirm the sign-in. Run the same command again.", { status: response.status });
  if (!response.ok) return key;
  const parsed = exchangedSchema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) throw new LoginFailedError("network", "The wallet's answer could not be read. Run the same command again.", { status: response.status });
  return parsed.data.access_token;
}
