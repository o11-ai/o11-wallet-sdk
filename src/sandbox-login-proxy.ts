import { createHash } from 'node:crypto';
import { z } from 'zod';
import { aiLoginDeliverResultSchema, aiLoginProviderSchema, aiLoginStatusSchema } from './contracts/sandboxes.js';
import type { LoginAgent } from './sandbox-login-agent.js';
import type { SandboxClient } from './sandbox-login-transfer.js';

/**
 * Claude Code and Codex logins o11 keeps for a person. `o11 login claude|codex` saves one on the person's computer;
 * o11 writes it onto each sandbox they create (and again with `o11 sandbox login NAME`, ai-login-deliver). Secrets go
 * in on ai-login-save only and never come back out. Older sandboxes went through o11's AI proxy with a stand-in key;
 * the agents' install scripts still take those settings out when a login is placed (ProxyAccess, proxyFingerprint).
 */
export const proxyAgents = aiLoginProviderSchema.options;
export type ProxyAgent = typeof proxyAgents[number];
export type ProxyAccess = { baseUrl: string; placeholder: string };
export type StoredStatus = { connected: boolean; expiresAt?: string; needsSignIn: boolean };
export const isProxyAgent = (agent: LoginAgent): agent is ProxyAgent => proxyAgents.some(name => name === agent);

/** The login o11 stores for an agent. Throws when o11 can't answer (an older server), so callers fall back. */
export async function storedLoginStatus(client: SandboxClient, provider: ProxyAgent): Promise<StoredStatus> {
  const status = aiLoginStatusSchema.parse((await client.sandbox({ action: 'ai-login-status', params: { provider } })).data);
  return { connected: status.connected, ...(status.expiresAt ? { expiresAt: status.expiresAt } : {}), needsSignIn: status.needsSignIn };
}

/** Recorded in an older sandbox's sign-in record for a proxy login. */
export const proxyFingerprint = (access: ProxyAccess) => createHash('sha256').update(`${access.baseUrl}\n${access.placeholder}`).digest('hex').slice(0, 16);

/**
 * Before a paid create that asks for Claude Code or Codex: the refusal to show when o11 keeps no working login for one
 * of them, or undefined when all are ready. One status call for both. When o11 can't answer (an older server), the
 * create goes ahead and the server decides.
 */
export async function missingLoginRefusal(client: SandboxClient, agents: ProxyAgent[]): Promise<string | undefined> {
  if (!agents.length) return undefined;
  let logins: z.infer<typeof aiLoginStatusSchema>[];
  try { ({ logins } = z.object({ logins: z.array(aiLoginStatusSchema) }).parse((await client.sandbox({ action: 'ai-login-status', params: {} })).data)); }
  catch { return undefined; }
  const missing = agents.filter(agent => !logins.some(login => login.provider === agent && login.connected));
  const again = agents.filter(agent => !missing.includes(agent) && logins.some(login => login.provider === agent && login.needsSignIn));
  if (!missing.length && !again.length) return undefined;
  const run = [...missing.map(agent => `o11 login ${agent}`), ...again.map(agent => `o11 login ${agent} again`)].join(' and ');
  return `Run ${run} on your computer first, then create the sandbox again. The sandbox will come up signed in.`;
}

export type DeliveredLogin = { agent: ProxyAgent; status: string; expiresAt?: string; error?: string; hint?: string };
const hints: Record<string, (agent: string, id: string) => string> = {
  missing: (agent, id) => `Run o11 login ${agent} on your computer, then o11 sandbox login ${id}.`,
  'needs-sign-in': (agent, id) => `Run o11 login ${agent} again on your computer, then o11 sandbox login ${id}.`,
};

/** Writes the logins o11 keeps (one agent, or every one) onto the sandbox now (ai-login-deliver). Never sees a token. */
export async function deliverSandboxLogins(client: SandboxClient, id: string, agents: ProxyAgent[]): Promise<DeliveredLogin[]> {
  const provider = agents.length === 1 ? agents[0] : undefined;
  const reply = aiLoginDeliverResultSchema.parse((await client.sandbox({ action: 'ai-login-deliver', id, params: provider ? { provider } : {} })).data);
  return reply.agents.filter(entry => agents.includes(entry.provider)).map(entry => ({ agent: entry.provider, status: entry.status,
    ...(entry.expiresAt ? { expiresAt: entry.expiresAt } : {}),
    ...(entry.status === 'failed' ? { error: `o11 could not write the ${entry.provider} login onto the sandbox. Try o11 sandbox login ${id} again.` } : {}),
    ...(hints[entry.status] ? { hint: hints[entry.status]!(entry.provider, id) } : {}) }));
}
