import { z } from 'zod';
import { aiLoginStatusSchema } from './contracts/sandboxes.js';
import type { AiLoginDeps } from './cli-ai-login.js';
import type { ProxyAgent } from './sandbox-login-proxy.js';

/**
 * A new sandbox comes up signed in, so `o11 sandbox create` checks the login o11 keeps before anything is paid for and,
 * when it is missing, starts `o11 login AGENT` itself: the reply is the link for the person, not an instruction to run
 * another command. The wallet refuses the same create on its own (agent-setup.ts), which covers MCP and older CLIs.
 */
export const signInFirstPrefix = 'Sign in before creating a sandbox';

type Wanted = { asked: ProxyAgent[]; host: ProxyAgent[]; enabled: ProxyAgent[] };
/**
 * The logins still to make before this create: every agent asked for by name; else the agent running this command
 * (Claude Code or Codex); else, from a plain terminal or another agent, the first enabled one unless o11 already keeps
 * a working login for either. Empty when o11 can't answer: the create goes ahead and the wallet decides.
 */
export async function loginsNeededFirst(client: AiLoginDeps['client'], { asked, host, enabled }: Wanted): Promise<ProxyAgent[]> {
  if (!enabled.length && !asked.length) return [];
  let logins: z.infer<typeof aiLoginStatusSchema>[];
  try { ({ logins } = z.object({ logins: z.array(aiLoginStatusSchema) }).parse((await client.sandbox({ action: 'ai-login-status', params: {} })).data)); }
  catch { return []; }
  const ready = (agent: ProxyAgent) => logins.some(login => login.provider === agent && login.connected && !login.needsSignIn);
  if (asked.length) return asked.filter(agent => !ready(agent));
  if (host.length) return host.filter(agent => !ready(agent));
  return enabled.some(ready) ? [] : enabled.slice(0, 1);
}

/**
 * Starts the sign-in for `agent`. In a terminal it waits for the person and returns undefined once o11 keeps the login,
 * so the create carries on. For an agent it returns what to print: the link, what to tell the person, and the two
 * commands to run after they approve.
 */
export async function signInFirst(agent: ProxyAgent, deps: AiLoginDeps, rerun: string): Promise<Record<string, unknown> | undefined> {
  const { aiLoginCommand, saveToO11 } = await import('./cli-ai-login.js');
  const outcome: Record<string, unknown> = await aiLoginCommand('login', agent, [], deps, saveToO11(deps.client)) ?? {};
  if (outcome.connected === true && outcome.needsSignIn !== true) return undefined;
  const wait = typeof outcome.then_run === 'string' ? outcome.then_run : `o11 login ${agent} --wait`;
  return { status: 'sign-in-first', created: false, charged: false,
    reason: `No sandbox was made yet. o11 signs new sandboxes in to ${agent === 'claude' ? 'Claude Code' : 'Codex'} with a login the person approves once; it then covers every sandbox.`,
    ...outcome, then_run: [wait, rerun] };
}
