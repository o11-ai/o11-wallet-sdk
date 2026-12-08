import { lstat, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { reportClientSchema, type ReportClient, type ReportDiagnosis } from './contracts/reports.js';
import { productionWalletOrigin } from './access-tokens.js';
import type { CliUpdateCheck } from './cli-update.js';

export type ClientCheck = ReportClient['checks'][number];
/** How this command is signed in. The key itself never enters a check. */
export type SignIn = { state: 'signed_in'; origin: string; profile?: string; source: 'saved login' | 'environment key' }
  | { state: 'signed_out' | 'access_ended' | 'unreadable'; origin?: string; profile?: string };
/** What one cards read said: it answers both "is the key accepted" and "is one card selected". */
export type CardsProbe = { key: 'accepted' | 'rejected' | 'unknown'; cards?: 'chosen' | 'one' | 'none' | 'many' | 'left_to_o11' };

const agents = [
  { id: 'claude', file: '.claude.json', kind: 'json', fix: 'Run: claude mcp add o11 -- o11 mcp' },
  { id: 'cursor', file: '.cursor/mcp.json', kind: 'json', fix: 'Add to ~/.cursor/mcp.json under mcpServers: "o11": {"command": "o11", "args": ["mcp"]}' },
  { id: 'codex', file: '.codex/config.toml', kind: 'toml', fix: 'Run: codex mcp add o11 -- o11 mcp' },
  { id: 'gemini', file: '.gemini/settings.json', kind: 'json', fix: 'Run: gemini mcp add o11 o11 mcp' },
] as const;
const serversSchema = z.object({ mcpServers: z.record(z.string(), z.unknown()).optional(), mcp_servers: z.record(z.string(), z.unknown()).optional() });

/**
 * Whether each agent on this computer lists an o11 MCP server. Read-only, and only present, absent or unreadable
 * leaves this function: never the entry, the file's contents or a path beyond its well-known name. An agent whose
 * file does not exist is not on this computer and gets no check.
 */
export async function agentMcpChecks(home = homedir()): Promise<ClientCheck[]> {
  const checks = await Promise.all(agents.map(async (agent): Promise<ClientCheck | undefined> => {
    const id = `agent_mcp_${agent.id}`, name = `~/${agent.file}`, unreadable = { id, ok: false, detail: `${name} is unreadable` };
    try {
      const path = join(home, agent.file), info = await lstat(path).catch(() => undefined);
      if (!info) return undefined;
      // Claude Code keeps its whole state in this file, so it can be large; past this size it is not worth the wait.
      if (!info.isFile() || info.size > 32 * 1024 * 1024) return unreadable;
      const text = await readFile(path, 'utf8');
      const parsed = serversSchema.safeParse(agent.kind === 'toml' ? Bun.TOML.parse(text) : JSON.parse(text));
      if (!parsed.success) return unreadable;
      const servers = agent.kind === 'toml' ? parsed.data.mcp_servers : parsed.data.mcpServers;
      return servers && Object.hasOwn(servers, 'o11') ? { id, ok: true, detail: `o11 MCP server present in ${name}` }
        : { id, ok: false, detail: `o11 MCP server absent from ${name}`, fix: agent.fix };
    } catch { return unreadable; }
  }));
  return checks.filter(check => check !== undefined);
}

const loginStep = (signIn: Pick<SignIn, 'origin' | 'profile'>) =>
  `o11${signIn.profile ? ` --profile ${signIn.profile}` : ''} login --server ${signIn.origin ?? productionWalletOrigin}`;
function signInCheck(signIn: SignIn): ClientCheck {
  const login = loginStep(signIn);
  if (signIn.state === 'signed_in') return { id: 'signed_in', ok: true, detail: `profile ${signIn.profile ?? 'default'}, ${signIn.origin}, ${signIn.source}` };
  if (signIn.state === 'access_ended') return { id: 'signed_in', ok: false, detail: 'Saved access ended', fix: `${login} --reauth` };
  if (signIn.state === 'unreadable') return { id: 'signed_in', ok: false, detail: 'Saved access could not be read', fix: 'o11 doctor' };
  return { id: 'signed_in', ok: false, detail: 'Not signed in', fix: login };
}
function cardChecks(probe: CardsProbe, signIn: SignIn): ClientCheck[] {
  const login = loginStep(signIn);
  return [
    ...(probe.key === 'accepted' ? [{ id: 'key_accepted', ok: true }]
      : probe.key === 'rejected' ? [{ id: 'key_accepted', ok: false, detail: 'o11 did not accept this key', fix: login }] : []),
    ...(probe.cards === 'chosen' ? [{ id: 'card_selected', ok: true, detail: 'card chosen with --card' }]
      : probe.cards === 'one' ? [{ id: 'card_selected', ok: true, detail: 'this key has one card' }]
      : probe.cards === 'none' ? [{ id: 'card_selected', ok: false, detail: 'This key has no cards', fix: 'Create or approve a card in your wallet, then run o11 cards' }]
      : probe.cards === 'many' ? [{ id: 'card_selected', ok: false, detail: 'This key has several cards', fix: 'Add --card UUID; o11 cards lists them' }]
      // A report needs no card choice: o11 files it under one of the key's cards.
      : probe.cards === 'left_to_o11' ? [{ id: 'card_selected', ok: true, detail: 'this key has several cards; o11 chose one for the report' }] : []),
  ];
}
export function updateCheck(update: CliUpdateCheck | undefined): ClientCheck[] {
  if (!update || update.status === 'unknown' || !update.latestVersion) return [];
  return [update.status === 'update_available'
    ? { id: 'cli_current', ok: false, detail: `${update.installedVersion} installed, ${update.latestVersion} available`, fix: 'o11 update' }
    : { id: 'cli_current', ok: true, detail: `${update.installedVersion} installed` }];
}

type Parts = { version: string; source?: ReportClient['source']; cliUpdate?: CliUpdateCheck; signIn: SignIn; cards: CardsProbe; agentChecks: ClientCheck[]; extra?: ClientCheck[] };
/** The client object a report carries. Built from fixed text and typed values, so nothing here needs redaction. */
export function reportClient(parts: Parts): ReportClient | undefined {
  const built = [signInCheck(parts.signIn), ...cardChecks(parts.cards, parts.signIn), ...updateCheck(parts.cliUpdate), ...(parts.extra ?? []), ...parts.agentChecks];
  // A later check with the same id replaces the earlier one (a repair's result replaces what it repaired).
  const checks = [...new Map(built.map(check => [check.id, check])).values()].slice(0, 30).map(check => ({ id: check.id, ok: check.ok,
    ...(check.detail ? { detail: check.detail.slice(0, 300) } : {}), ...(check.fix ? { fix: check.fix.slice(0, 300) } : {}) }));
  const parsed = reportClientSchema.safeParse({ source: parts.source ?? 'cli', version: parts.version,
    ...(parts.cliUpdate?.latestVersion ? { latestVersion: parts.cliUpdate.latestVersion } : {}), platform: `${process.platform}-${process.arch}`, checks });
  // A snapshot that does not fit the contract is left out; it never stops the report.
  return parsed.success ? parsed.data : undefined;
}

type Repairs = { update: () => Promise<{ updated: boolean; version?: string }>; verifyBridge: () => Promise<{ status: 'verified' | 'failed' | 'skipped' }> };
/**
 * --fix: the two repairs the CLI already has and that are safe to repeat. It updates an outdated CLI and checks that the
 * MCP bridge starts. It never edits an agent's config, changes permissions, adds funds or runs a paid call.
 */
export async function repairClient(cliUpdate: CliUpdateCheck | undefined, repairs: Repairs) {
  const fixed: string[] = [], checks: ClientCheck[] = [];
  const [updated, bridge] = await Promise.all([
    cliUpdate?.status === 'update_available' ? repairs.update().catch(() => undefined) : undefined,
    repairs.verifyBridge().catch(() => ({ status: 'failed' as const })),
  ]);
  if (updated?.updated) {
    fixed.push('cli_current');
    checks.push({ id: 'cli_current', ok: true, detail: `Updated to ${updated.version ?? cliUpdate?.latestVersion ?? 'the latest version'}. Restart the MCP server to load it` });
  }
  if (bridge.status === 'verified') checks.push({ id: 'mcp_bridge', ok: true, detail: 'o11 mcp starts and reads the card' });
  else if (bridge.status === 'failed') checks.push({ id: 'mcp_bridge', ok: false, detail: 'o11 mcp did not start or could not read the card', fix: 'Run o11 doctor, then o11 setup --verify-mcp' });
  return { fixed, checks };
}

/** The CLI's own update and MCP bridge check, loaded only when --fix asks for them. */
export const cliRepairs = (baseUrl: string, profile: string | undefined, cardId: () => string | undefined): Repairs => ({
  update: async () => { const result = await (await import('./cli-update.js')).updateCli(baseUrl);
    return { updated: result.updated, ...('version' in result ? { version: result.version } : {}) }; },
  verifyBridge: async () => (await import('./mcp.js')).verifyMcpBridge(profile, cardId(), 10_000),
});

type DoctorInput = { version: string; cliUpdate?: CliUpdateCheck; baseUrl: string; profile?: string; environmentKey: boolean;
  /** How many cards doctor's own read listed, and the one it settled on. */
  cards: number; cardId?: string };
/** doctor --fix: the same repairs and checks a report runs, added to doctor's answer. */
export async function doctorFix(input: DoctorInput) {
  const origin = new URL(input.baseUrl).origin;
  const [{ fixed, checks }, agentChecks] = await Promise.all([
    repairClient(input.cliUpdate, cliRepairs(input.baseUrl, input.profile, () => input.cardId)), agentMcpChecks().catch((): ClientCheck[] => [])]);
  const client = reportClient({ version: input.version, cliUpdate: input.cliUpdate, agentChecks, extra: checks,
    signIn: { state: 'signed_in', origin, ...(input.profile ? { profile: input.profile } : {}), source: input.environmentKey ? 'environment key' : 'saved login' },
    cards: { key: 'accepted', cards: input.cardId ? (input.cards === 1 ? 'one' : 'chosen') : input.cards ? 'many' : 'none' } });
  return { client, fixed, nextSteps: nextSteps(client, []) };
}

/** Summary of failed checks for a wallet that cannot store the client object, at most 500 characters. */
export function failedCheckSummary(client: ReportClient) {
  const failed = client.checks.filter(check => !check.ok).map(check => `${check.id}${check.detail ? ` (${check.detail})` : ''}`);
  return `CLI ${client.version ?? 'unknown'} on ${client.platform ?? 'unknown'}. ${failed.length ? `Failed checks: ${failed.join('; ')}` : 'All client checks passed'}`.slice(0, 500);
}

/**
 * What to do next, shortest first: the client's own failed checks, then what o11 worked out from the report. Whether an
 * agent lists the o11 MCP server stays in client.checks: the CLI works without it, so it is not a step for every report.
 */
export function nextSteps(client: ReportClient | undefined, diagnosis: readonly ReportDiagnosis[]) {
  const local = (client?.checks ?? []).filter(check => !check.ok && check.fix && !check.id.startsWith('agent_mcp_')).map(check => check.fix!);
  return [...new Set([...local, ...diagnosis.flatMap(item => item.fix ? [item.fix] : [])])].slice(0, 8);
}
