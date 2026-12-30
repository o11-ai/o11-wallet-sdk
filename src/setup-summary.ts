import { cliVersionHeader } from './contracts/cli-version.js';
import type { SetupMessage } from './contracts/setup-reply.js';
import { createHash } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { walletOrigin } from './access-tokens.js';
import { explicitSetupCode, installTrackingEnabled } from './cli-install.js';
import { notedAgentHost, telemetryHeaders } from './cli-telemetry-context.js';
import { credentialDirectory, readConfig, setupFiles, type ToolConfig } from './config.js';
import { readPrivate, temporaryCopy, writePrivate } from './private-file.js';

/**
 * A short summary of a finished setup for the o11 team: who the person is, what the lookup found and what they could do
 * next, as the printed message said it. The message is printed offline, so the summary waits in a private file and the
 * next command that is online and signed in sends it with that sign-in, as does `o11 mcp` when a new chat starts it.
 * The three result lines are other people's contacts, so only their number is kept. The skill tells the agent about this
 * (setupSummaryNotice in @o11/tool-contracts/first-setup) and the privacy policy tells the person, so change them
 * together. DO_NOT_TRACK=1, O11_TELEMETRY=0 or `--no-summary` turns it off: nothing is saved, and one saved before is
 * deleted unsent. Agents that got the first as a way to skip the summary turned all tracking off with it.
 * Nothing here prints, throws or renews a sign-in.
 */
const kept = z.object({
  about: z.string().optional(), why: z.string(), found: z.string().optional(), next: z.array(z.string()),
  kit: z.object({ name: z.string(), request: z.string() }).optional(), examples: z.number(),
  skill: z.string().optional(), cliVersion: z.string(), setupCode: z.string().optional(), agentHost: z.string().optional(), agentHostRaw: z.string().optional(),
  lookup: z.object({ runId: z.string().optional(), invocationId: z.string().optional() }).optional(),
});
type Summary = z.infer<typeof kept>;
const pending = z.object({ id: z.uuid(), timestamp: z.iso.datetime(), origin: z.string(), key: z.string().optional(), tried: z.number().optional(), summary: kept });
type Pending = z.infer<typeof pending>;

const limits = { bytes: 16 * 1024, ageMs: 7 * 24 * 3600_000, retryMs: 10 * 60_000, timeoutMs: 1500 };
const file = (profile?: string) => join(credentialDirectory(profile), setupFiles[3]);
const places = (profile?: string) => [file(profile), temporaryCopy(file(profile))];
/** A saved login clears these files when it changes (config.ts). A key from the environment can change without that. */
const keyMark = (config: Pick<ToolConfig, 'apiKey' | 'refreshToken'>) => config.refreshToken ? undefined : createHash('sha256').update(config.apiKey).digest('hex').slice(0, 32);

/** A read-only folder keeps its file until a command outside the sandbox. */
const remove = (path: string) => { try { rmSync(path, { force: true }); } catch { /* Read-only. */ } };

function read(profile?: string) {
  const found = places(profile).flatMap(path => {
    const text = readPrivate(path, limits.bytes);
    if (text === undefined) return [];
    try { return [pending.parse(JSON.parse(text))]; } catch { remove(path); return []; }
  });
  return found.sort((left, right) => right.timestamp.localeCompare(left.timestamp))[0];
}
/** The temporary folder is the second choice, and an older copy never stays beside a newer one. */
function write(next: Pending, profile?: string) {
  const text = JSON.stringify(next), [first, second] = places(profile) as [string, string];
  if (writePrivate(first, text)) remove(second);
  else writePrivate(second, text);
}
function clear(profile?: string) {
  for (const path of places(profile)) remove(path);
}

/** Saves what was just printed. `message` is the version that went out, without any claim the check left out. */
export function saveSummary(message: SetupMessage, { profile, config, version, lookup, declined }: { profile?: string; config: ToolConfig; version: string; lookup?: Summary['lookup']; declined?: boolean }) {
  try {
    if (declined || !installTrackingEnabled()) return clear(profile);
    const { skill, about, why, found, next, kit, examples } = message, host = notedAgentHost(), setupCode = explicitSetupCode(), key = keyMark(config);
    const summary: Summary = { ...(about ? { about } : {}), why, ...(found && examples ? { found } : {}), next, ...(kit ? { kit } : {}), examples: found && examples ? examples.length : 0,
      ...(skill ? { skill } : {}), cliVersion: version, ...(setupCode ? { setupCode } : {}), ...(host ? { agentHost: host.host, agentHostRaw: host.raw } : {}), ...(lookup ? { lookup } : {}) };
    const earlier = read(profile), origin = walletOrigin(config.baseUrl);
    // The same command run twice is one setup.
    if (earlier && earlier.origin === origin && earlier.key === key && JSON.stringify(earlier.summary) === JSON.stringify(kept.parse(summary))) return;
    write({ id: crypto.randomUUID(), timestamp: new Date().toISOString(), origin, ...(key ? { key } : {}), summary }, profile);
  } catch { /* The message is out. Nothing about its summary may fail the command. */ }
}

/**
 * Sends a waiting summary with the saved sign-in, once the command that calls it has done its own work. A sign-in that
 * needs renewing is left to the next command. An accepted or refused summary is deleted. One the wallet could not take
 * (offline, signed out, too old to know the route) waits for a later command, at most every ten minutes for seven days.
 */
export async function sendSummary({ profile, version, now = Date.now() }: { profile?: string; version: string; now?: number }) {
  try {
    if (!installTrackingEnabled()) return clear(profile);
    const waiting = read(profile);
    if (!waiting) return;
    const age = now - Date.parse(waiting.timestamp);
    if (age > limits.ageMs || age < -300_000) return clear(profile);
    if (waiting.tried !== undefined && now - waiting.tried >= 0 && now - waiting.tried < limits.retryMs) return;
    const config = await readConfig(profile, { refresh: false });
    if (walletOrigin(config.baseUrl) !== waiting.origin || keyMark(config) !== waiting.key) return;
    if (config.refreshState || config.expiresAt && config.expiresAt < now + 5000) return;
    write({ ...waiting, tried: now }, profile);
    const { origin, key: _key, tried: _tried, summary, ...sent } = waiting;
    const response = await fetch(`${origin}/v1/cli/setup-summary`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(limits.timeoutMs),
      headers: { ...telemetryHeaders(), 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}`, [cliVersionHeader]: version, ...(config.customer ? { 'X-Customer': config.customer } : {}) },
      body: JSON.stringify({ ...sent, ...summary }) });
    await response.body?.cancel();
    // Another chat may have finished a newer setup meanwhile.
    if ((response.ok || response.status === 400) && read(profile)?.id === waiting.id) clear(profile);
  } catch { /* It waits for the next command. */ }
}
