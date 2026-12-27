import { createHash, randomBytes } from 'node:crypto';
import { chmod, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { cliSignInCode, cliSignInGrantType, cliSignInTool, cliSignInValue } from './contracts/cli-sign-in.js';
import { cardAccessUrl } from './contracts/card-access.js';
import { tokenRequest, walletServer } from './access-tokens.js';
import { reuseSavedLogin, type VerifiedLogin } from './browser-login.js';
import { ToolClient } from './client.js';
import { credentialDirectory, saveConfig, type ToolConfig } from './config.js';
import { LoginFailedError } from './login-errors.js';
import { withLoginLock } from './login-lock.js';

/**
 * Sign-in through an o11 MCP the agent already has, with no browser or email (@o11/tool-contracts/cli-sign-in):
 *   login --mcp               saves a random verifier and prints its challenge for the MCP tool connect_cli
 *   login --mcp --code CODE   trades the code that tool returned, with the verifier, for this CLI's own key
 * The verifier is never printed. It is a 0600 file in the profile's directory, read and removed under its login lock.
 * The code may be a command-line argument: it works once, for 60 seconds, and only with the verifier.
 */
const pendingSeconds = 10 * 60;
const pendingSchema = z.object({ origin: z.url(), verifier: cliSignInValue, expiresAt: z.number().int() });
const usage = 'Use login [--server URL] --mcp [--reauth], then login [--server URL] --mcp --code CODE';

export function mcpLoginOptions(args: string[]) {
  let server: string | undefined, code: string | undefined, reauth = false;
  for (let index = 0; index < args.length; index++) {
    const name = args[index]!;
    if (name === '--mcp') continue;
    if (name === '--reauth') { reauth = true; continue; }
    if (name === '--card') throw new Error(`--card is not used with --mcp: send cardId with ${cliSignInTool} instead. ${usage}`);
    const value = args[index + 1];
    if (name !== '--server' && name !== '--code' || (name === '--server' ? server : code) !== undefined || !value || value.startsWith('--'))
      throw new Error(`${name} is not used this way with --mcp. ${usage}`);
    if (name === '--server') server = value; else code = value;
    index++;
  }
  if (code !== undefined && reauth) throw new Error(`Use --reauth with the first command only. ${usage}`);
  if (code !== undefined && !cliSignInCode.safeParse(code).success) throw new Error(`Send the whole code ${cliSignInTool} returned. ${usage}`);
  return { origin: server === undefined ? undefined : walletServer(server), code, reauth };
}

const pendingPath = (home: string | undefined) => join(credentialDirectory(home), 'mcp-login.json');
const cli = (home: string | undefined) => `o11${home ? ` --profile ${home}` : ''}`;
const command = (origin: string, home: string | undefined) => `${cli(home)} login --server ${origin} --mcp`;

export async function mcpLogin(args: string[], profile?: string, verified?: VerifiedLogin) {
  const { origin, code, reauth } = mcpLoginOptions(args);
  const home = profile ?? process.env.O11_TOOLS_PROFILE;
  return code === undefined ? startMcpLogin(origin ?? walletServer(), home, reauth) : finishMcpLogin(origin, code, home, verified);
}

async function startMcpLogin(origin: string, home: string | undefined, reauth: boolean) {
  return withLoginLock(home, async () => {
    const reused = reauth ? undefined : await reuseSavedLogin(home, origin, cardAccessUrl(origin));
    if (reused) return reused;
    const verifier = randomBytes(32).toString('base64url');
    const path = pendingPath(home), temporary = `${path}.${crypto.randomUUID()}`;
    try {
      await writeFile(temporary, JSON.stringify({ origin, verifier, expiresAt: Date.now() + pendingSeconds * 1000 }), { mode: 0o600, flag: 'wx' });
      if (process.platform !== 'win32') await chmod(temporary, 0o600);
      await rename(temporary, path);
    } finally { await rm(temporary, { force: true }); }
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    return { mcp_sign_in: true as const, server: origin, expires_in: pendingSeconds, tool: cliSignInTool, arguments: { challenge },
      next: `${command(origin, home)} --code CODE`,
      help: `Call ${cliSignInTool} on your connected o11 MCP for this server with these arguments (add cardId if it has several cards), then run next here within 60 seconds with the code it returns. `
        + `If the MCP has no ${cliSignInTool}, ask the user to turn on "Sign in the o11 CLI" for that connection in o11 under Connect, or sign in by email.` };
  });
}

async function readPending(home: string | undefined) {
  const text = await readFile(pendingPath(home), 'utf8').catch(() => undefined);
  if (text === undefined) return undefined;
  try { return pendingSchema.safeParse(JSON.parse(text)).data; } catch { return undefined; }
}

async function finishMcpLogin(server: string | undefined, code: string, home: string | undefined, verified?: VerifiedLogin) {
  return withLoginLock(home, async signal => {
    const pending = await readPending(home);
    if (!pending) throw new LoginFailedError('expired', `No MCP sign-in is waiting for a code. Run ${command(server ?? walletServer(), home)} first.`);
    // The code and verifier go only to the server the first command chose.
    if (server && server !== pending.origin)
      throw new LoginFailedError('expired', `The waiting MCP sign-in is for ${pending.origin}. Run ${command(server, home)} to start one for ${server}.`);
    const forget = () => rm(pendingPath(home), { force: true });
    const restart = command(pending.origin, home);
    if (pending.expiresAt <= Date.now()) { await forget(); throw new LoginFailedError('expired', `This sign-in expired. Run ${restart} to start again.`); }
    const resource = cardAccessUrl(pending.origin);
    const result = await tokenRequest(pending.origin, { grant_type: cliSignInGrantType, client_id: 'o11-wallet-cli',
      code, code_verifier: pending.verifier }, resource, signal);
    // The reply was lost, or the wallet was busy. An unused code still works; a used one is refused and starts over.
    const answered = result.tokens ? {} : { oauthError: result.error, ...("status" in result ? { status: result.status } : {}) };
    if (result.ambiguous) throw new LoginFailedError('network', `Could not confirm the sign-in. Run the same command again now; if the code is refused, run ${restart}.`, answered);
    if (result.error === 'slow_down') throw new LoginFailedError('rate_limited', `Sign-in is rate limited. Wait a minute, then run ${restart}.`, answered);
    if (!result.tokens) {
      await forget();
      throw new LoginFailedError('expired', result.error === 'invalid_grant'
        ? `The wallet refused this code: it expired, was already used, or the connection changed. Run ${restart} to start again.`
        : `This wallet does not support MCP sign-in (${result.error}). Run ${cli(home)} login --server ${pending.origin} to sign in another way.`, answered);
    }
    const config: ToolConfig = { baseUrl: pending.origin, resource, apiKey: result.tokens.access_token,
      expiresAt: Date.now() + result.tokens.expires_in * 1000 };
    await saveConfig(config, home);
    await forget();
    try { await new ToolClient(config).cards(); }
    catch { throw new LoginFailedError('check_failed', `Access saved. The connection check failed; run ${cli(home)} doctor to retry without signing in again.`); }
    verified?.(config, home);
    return { connected: true as const, server: pending.origin, expires_in: result.tokens.expires_in,
      ...(home ? { profile: home, usage: `${cli(home)} <command>` } : {}) };
  });
}
