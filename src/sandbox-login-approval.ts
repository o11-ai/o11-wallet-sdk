import { ensureAgentCli, type LoginAgentWithCli } from './sandbox-login-agent-cli.js';
import { placeFunction, record, type LocalLogin, type LoginAgent, type LoginAgentDefinition } from './sandbox-login-agent.js';
import { detectOrchestratorAgents, loginAgent, readSandboxSignIns, runInSandbox, transferSandboxLogins, type KeyFiles, type LoginSources, type SandboxClient } from './sandbox-login-transfer.js';

/**
 * Signs a sandbox's coding agents in by copying from this machine. Claude Code and Codex normally get the login o11
 * keeps instead (`o11 login claude|codex`, written by o11: sandbox-login-proxy.ts deliverSandboxLogins); they come here
 * only with a key or token file, or with --approve / --code, the explicit opt-in for a caller that cannot run o11 login.
 * So that agents keep working after this machine's short-lived tokens expire:
 * 1. a long-lived login from here (one-year Claude token, API key) is copied;
 * 2. a long-lived login the sandbox already holds is kept (unless `renew`), never replaced by a short-lived copy;
 * 3. otherwise the current access token is copied so the agent works now, and with `approve` the sandbox starts its
 *    own login (`claude setup-token`, `codex login --device-auth`) for the person to approve once in their browser.
 * Each agent succeeds or fails on its own. Secrets are never printed or returned.
 */
export type SignInOptions = { agents?: LoginAgent[]; keyFiles?: KeyFiles; sources?: LoginSources; approve?: boolean; renew?: boolean; code?: string };
export type NeedsPerson = { url: string; code?: string; finish: 'paste-code' | 'rerun' };
export type AgentSignIn = { agent: LoginAgent; source?: string; longLived?: boolean; expiresAt?: string; needs_person?: NeedsPerson; error?: string; note?: string; cli?: string; verified?: boolean; cliError?: string;
  /** The login o11 keeps for this agent needs the person to sign in again (`o11 login <agent>`). */
  loginNeeded?: boolean };
type Approval = NonNullable<LoginAgentDefinition['approval']>;

const codePattern = /^[A-Za-z0-9._~#-]{8,512}$/;
const approvalRoot = '.local/share/o11/login-approval';
const message = (error: unknown) => (error instanceof Error ? error.message : 'Sign-in failed').slice(0, 300);
const lastJson = (stdout: string) => {
  const line = stdout.trim().split('\n').reverse().find(entry => entry.startsWith('{'));
  try { return record(line ? JSON.parse(line) : {}); } catch { return {}; }
};

/** The agents to sign in: the ones named, else the orchestrator's own (Claude Code, Codex, ...), else `fallback`. */
export function defaultLoginAgents(agents: LoginAgent[] | undefined, fallback: LoginAgent[] = []) {
  if (agents) return agents;
  const detected = detectOrchestratorAgents();
  return detected.length ? detected : fallback;
}

/** What the sandbox already holds for an agent, from its sign-in record and the agent's own check. */
async function sandboxState(client: SandboxClient, id: string, agent: LoginAgent) {
  const check = loginAgent(agent).check;
  const result = await runInSandbox(client, id, [`mkdir -p -m 700 "$HOME/${approvalRoot}"`, `printf '%s\\n' "$HOME"`, `cat "$HOME/.local/share/o11/logins/${agent}.json" 2>/dev/null || echo '{}'`, 'echo', check ?? ''].join('\n'));
  const [home = '', marker = '{}', , ...rest] = result.stdout.split('\n');
  let saved: Record<string, unknown> = {};
  try { saved = record(JSON.parse(marker)); } catch { /* No record. */ }
  const expires = typeof saved.expiresAt === 'string' ? Date.parse(saved.expiresAt) : NaN;
  const recorded = saved.longLived === true && (Number.isNaN(expires) || expires > Date.now() + 86_400_000);
  return { home: home.trim(), longLived: rest.includes('long-lived') || recorded, source: typeof saved.source === 'string' ? saved.source : 'sandbox' };
}

/**
 * Collects an approval started on an earlier run. A pasted code travels as a file, never in command text; with no
 * code, "$1" names a file that does not exist. Returns the finish state, and a note to show with a new link.
 */
async function finishApproval(client: SandboxClient, id: string, agent: LoginAgent, flow: Approval, home: string, code: string | undefined) {
  if (code !== undefined && !codePattern.test(code.trim())) throw new Error('That code has an unexpected format. Copy the whole code the page shows.');
  const path = `${home}/${approvalRoot}/${agent}.code`;
  if (code !== undefined) await client.sandbox({ action: 'files-write', id, params: { path, content: Buffer.from(code.trim()).toString('base64'), encoding: 'base64' } });
  const done = lastJson((await runInSandbox(client, id, `umask 077\n${placeFunction}\nset -- ${JSON.stringify(path)}\n${flow.finish}`, [], 120_000)).stdout);
  const detail = String(done.detail ?? 'unknown error').slice(0, 160);
  // The person approved, but placing the login failed. The sandbox keeps it for the next try, so no new link replaces it.
  if (done.state === 'failed' && done.kept === true)
    throw new Error(`The ${agent} sign-in was approved but could not be installed in the sandbox (${detail}). Fix that, then run the same command again with --approve.`);
  // The sandbox cannot finish any sign-in (no python3, say); a new link would fail the same way.
  if (done.state === 'failed' && done.fatal === true) throw new Error(`The ${agent} sign-in cannot finish in the sandbox: ${detail}`);
  const state = typeof done.state === 'string' ? done.state : 'expired';
  if (state === 'done' || state === 'waiting') return { state };
  if (code !== undefined) return { state, note: state === 'failed' ? `That code did not work (${detail}). Here is a new link.` : 'That sign-in had expired. Here is a new link.' };
  return { state, ...(state === 'failed' ? { note: `The last ${agent} sign-in did not finish (${detail}). Here is a new link.` } : {}) };
}

async function startApproval(client: SandboxClient, id: string, agent: LoginAgent, flow: Approval): Promise<NeedsPerson> {
  const started = lastJson((await runInSandbox(client, id, `umask 077\n${flow.start}`, [], 90_000)).stdout);
  if (typeof started.url !== 'string') throw new Error(`Could not start the ${agent} sign-in in the sandbox: ${String(started.detail ?? 'no link')}`);
  return { url: started.url, ...(typeof started.code === 'string' ? { code: started.code } : {}), finish: flow.needsCode ? 'paste-code' : 'rerun' };
}

/** Copies logins into the sandbox, then installs and checks the CLI of each agent that brings its own (Copilot, Amp, Goose, Cursor, ...). */
export async function copySandboxLogins(client: SandboxClient, id: string, logins: LocalLogin[]): Promise<AgentSignIn[]> {
  const { installed } = await transferSandboxLogins(client, id, logins);
  const results: AgentSignIn[] = [];
  for (const [index, login] of logins.entries()) {
    const placed = installed[index]!, definition = loginAgent(login.agent) as LoginAgentWithCli;
    const cli = definition.cli
      ? await ensureAgentCli(client, id, definition, { login }).catch(error => ({ agent: login.agent, cli: 'failed' as const, verified: false, error: message(error) }))
      : undefined;
    results.push({ agent: login.agent, source: placed.source, longLived: placed.longLived, ...(placed.expiresAt ? { expiresAt: placed.expiresAt } : {}),
      ...(cli ? { cli: cli.cli, verified: cli.verified, ...('error' in cli ? { cliError: cli.error } : {}) } : {}) });
  }
  return results;
}

async function signInOnly(client: SandboxClient, id: string, agent: LoginAgent, options: SignInOptions): Promise<AgentSignIn> {
  let local: LocalLogin | undefined, localError: string | undefined;
  try { [local] = await readSandboxSignIns(options.keyFiles?.[`${agent}KeyFile`] ? undefined : [agent], options.keyFiles?.[`${agent}KeyFile`] ? { [`${agent}KeyFile`]: options.keyFiles[`${agent}KeyFile`] } : {}, options.sources); }
  catch (error) { localError = message(error); }
  const copy = async (login: LocalLogin) => (await copySandboxLogins(client, id, [login]))[0]!;
  if (local?.longLived) return copy(local);
  const flow = loginAgent(agent).approval;
  // A pasted code belongs to the agent whose approval asks for one.
  const code = flow?.needsCode ? options.code : undefined;
  const state = await sandboxState(client, id, agent);
  // --renew replaces a kept sign-in that stopped working (a revoked token, or one that was shorter-lived than recorded).
  if (state.longLived && code === undefined && !options.renew) return { agent, source: state.source, longLived: true, note: 'Already signed in on the sandbox; left as is.' };
  // An approval from an earlier run is collected before anything is copied, so a short-lived copy never replaces it.
  const earlier = flow && (options.approve || code !== undefined) ? await finishApproval(client, id, agent, flow, state.home, code) : undefined;
  if (earlier?.state === 'done') return { agent, source: 'sandbox-login', longLived: true };
  // A short-lived copy never replaces the sandbox's own long-lived login, nor lands while an approval is pending.
  const copyable = local && code === undefined && !state.longLived && earlier?.state !== 'waiting' ? local : undefined;
  const copied = copyable ? await copy(copyable) : undefined;
  const missing = state.longLived && local ? 'The sandbox holds a long-lived login of its own, which a short-lived copy would replace. Add --approve to sign it in again.' : localError ?? 'No login to copy';
  if (!flow || !options.approve && code === undefined) return copied ?? { agent, error: missing };
  const needs = await startApproval(client, id, agent, flow);
  return { ...(copied ?? { agent }), needs_person: needs, ...(earlier?.note ? { note: earlier.note } : {}) };
}

/** Sign in each agent on its own: one agent's failure never stops another. */
export async function signInSandboxAgents(client: SandboxClient, id: string, options: SignInOptions): Promise<AgentSignIn[]> {
  const agents = [...new Set([...(options.agents ?? []), ...Object.keys(options.keyFiles ?? {}).filter(key => options.keyFiles?.[key]).map(key => key.slice(0, -'KeyFile'.length))])];
  const results: AgentSignIn[] = [];
  for (const agent of agents) {
    try { results.push(await signInOnly(client, id, agent, options)); }
    catch (error) { results.push({ agent, error: message(error) }); }
  }
  return results;
}
