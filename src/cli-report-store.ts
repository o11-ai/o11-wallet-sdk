import { z } from 'zod';
import { mkdir, lstat, chmod, readFile, readdir, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createReportSchema, reportClientSchema, type ReportDetail } from './contracts/reports.js';
import { credentialDirectory } from './config.js';

// Match server report redaction before writing any local request or diagnostic text.
export function redact(value: string) {
  return value.replace(/\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key)\s*:\s*[^\r\n]*/gi, '$1: [redacted]')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/https?:\/\/[^\s<>"']+/gi, raw => { try { return new URL(raw).origin + '/[url redacted]'; } catch { return '[url redacted]'; } })
    .replace(/\b(?:(?:bearer|basic)\s+[^\s,;]+|(?:o11_|sk-)[a-z0-9_-]+|[a-z]{3,10}_[a-z0-9]{16,}|(?:api[ _-]?key|access[_-]?token|refresh[_-]?token|session[_-]?(?:token|id)|password|secret|token)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+))/gi, '[redacted]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email redacted]');
}
export const contextSchema = z.object({ cliVersion: z.string(), walletOrigin: z.url().max(2000).optional(), cardId: z.uuid().optional(), runId: z.uuid().optional() });
const safeReportSchema = z.object({ id: z.uuid(), status: z.string(), revision: z.number(), metadata: z.record(z.string(), z.unknown()) });
const diagnosticSchema = z.object({ version: z.literal(1), request: createReportSchema, context: contextSchema,
  // waiting_for_sign_in: saved while signed out or after a 401; sent once a key works (cli-report-pending.ts).
  state: z.enum(['pending', 'submitted', 'not_confirmed', 'waiting_for_sign_in']), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  rootCause: z.literal('unknown'), report: safeReportSchema.optional(), failure: z.object({ code: z.string(), status: z.number().optional() }).optional(),
  // What the CLI found when it checked itself, kept beside the request so a retry sends the same snapshot.
  client: reportClientSchema.optional(),
  // Set when this wallet refused the client field: retries then send the same request without it.
  clientOmitted: z.boolean().optional() });
export type Diagnostic = z.infer<typeof diagnosticSchema>;
export async function reportDirectory(profile?: string, root?: string) {
  const parent = root ?? credentialDirectory(profile), directory = join(parent, 'reports');
  await mkdir(parent, { recursive: true, mode: 0o700 });
  if (!(await lstat(parent)).isDirectory() || (await lstat(parent)).isSymbolicLink()) throw new Error('The report configuration directory must be a real directory');
  await mkdir(directory, { mode: 0o700 }).catch((error: unknown) => { if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error; });
  const current = await lstat(directory);
  if (!current.isDirectory() || current.isSymbolicLink()) throw new Error('The report directory must be a real directory');
  if (process.platform !== 'win32') await chmod(directory, 0o700);
  return directory;
}
export async function load(path: string): Promise<Diagnostic | undefined> {
  const current = await lstat(path).catch((error: unknown) => { if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return; throw error; });
  if (!current) return;
  if (!current.isFile() || current.isSymbolicLink() || current.size > 128 * 1024 || process.platform !== 'win32' && (current.mode & 0o077) !== 0)
    throw new Error('Report diagnostics must be small owner-only regular files');
  return diagnosticSchema.parse(JSON.parse(await readFile(path, 'utf8')));
}
export async function save(path: string, diagnostic: Diagnostic, first = false) {
  const metadata = diagnostic.report?.metadata;
  let text = JSON.stringify(diagnostic, null, 2) + '\n';
  while (Buffer.byteLength(text) > 120 * 1024 && metadata) {
    const keys = (['currentInvocations', 'invocations', 'requests', 'runs'] as const).filter(key => Array.isArray(metadata[key]) && metadata[key].length > 0);
    keys.sort((a, b) => JSON.stringify(metadata[b]).length - JSON.stringify(metadata[a]).length);
    const key = keys[0]; if (!key) break;
    const items = metadata[key] as unknown[]; items.pop();
    const coverage = metadata.coverage as Record<string, unknown>;
    coverage[{ currentInvocations: 'currentInvocationCaptured', invocations: 'invocationCaptured', requests: 'requestCaptured', runs: 'runCaptured' }[key]!] = items.length;
    text = JSON.stringify(diagnostic, null, 2) + '\n';
  }
  if (Buffer.byteLength(text) > 128 * 1024) throw new Error('Report diagnostics exceed their private file limit');
  if (first) { await writeFile(path, text, { flag: 'wx', mode: 0o600 }); return; }
  await load(path);
  const temporary = path + '.' + crypto.randomUUID() + '.tmp';
  try { await writeFile(temporary, text, { flag: 'wx', mode: 0o600 }); await rename(temporary, path); }
  finally { await rm(temporary, { force: true }); }
}
function safeInvocation(value: ReportDetail['evidence']['invocations'][number]) {
  const { id, toolId, provider, state, reservedMicros, billedMicros, createdAt, role, resultAvailable, nextAction, canResume,
    runId, credentialMode, upstreamStatus, failure, holdState, heldMicros } = value;
  return { id, toolId: redact(toolId).slice(0, 250), provider: redact(provider).slice(0, 80), state: redact(state).slice(0, 40),
    reservedMicros: /^\d{1,30}$/.test(reservedMicros) ? reservedMicros : undefined,
    billedMicros: billedMicros === null || /^\d{1,30}$/.test(billedMicros) ? billedMicros : undefined, createdAt, role,
    resultAvailable, nextAction, canResume, runId, credentialMode, upstreamStatus,
    ...(holdState ? { holdState } : {}),
    ...(heldMicros !== undefined && /^\d{1,30}$/.test(heldMicros) ? { heldMicros } : {}),
    ...(value.error ? { error: redact(value.error).slice(0, 300) } : {}),
    ...(failure ? { failure: { stage: failure.stage, codes: failure.codes, occurredAt: failure.occurredAt } } : {}) };
}
export function safeReport(value: ReportDetail): z.infer<typeof safeReportSchema> {
  return { id: value.id, status: value.status, revision: value.revision, metadata: {
    cardId: value.cardId, createdAt: value.createdAt, updatedAt: value.updatedAt, outcome: value.outcome,
    runs: value.evidence.runs.slice(0, 20),
    coverage: { invocationTotal: value.evidence.invocations.length, invocationCaptured: Math.min(40, value.evidence.invocations.length),
      currentInvocationTotal: value.currentInvocations.length, currentInvocationCaptured: Math.min(40, value.currentInvocations.length),
      requestTotal: value.evidence.requests.length, requestCaptured: Math.min(40, value.evidence.requests.length),
      runTotal: value.evidence.runs.length, runCaptured: Math.min(20, value.evidence.runs.length) },
    invocations: value.evidence.invocations.slice(0, 40).map(safeInvocation),
    currentInvocations: value.currentInvocations.slice(0, 40).map(item => ({ ...safeInvocation(item), observedAt: item.observedAt })),
    requests: value.evidence.requests.slice(0, 40).map(item => ({ requestId: item.requestId, operation: redact(item.operation).slice(0, 100),
      outcome: item.outcome ? redact(item.outcome).slice(0, 100) : undefined,
      errorCode: item.errorCode && /^[A-Z0-9_]{1,80}$/.test(item.errorCode) ? item.errorCode : undefined,
      runId: item.runId, callId: item.callId })),
  } };
}

// An empty marker beside a waiting report, so finding them never reads every saved diagnostic.
const marker = (path: string) => path.replace(/\.json$/, '.waiting');
export async function markWaiting(path: string, waiting: boolean) {
  if (waiting) await writeFile(marker(path), '', { mode: 0o600 }).catch(() => undefined);
  else await rm(marker(path), { force: true }).catch(() => undefined);
}
/** Request IDs of reports waiting for sign-in in one reports directory, in a stable order; never creates it. */
export async function waitingReports(directory: string) {
  const names = await readdir(directory).catch(() => [] as string[]);
  return names.filter(name => /^[0-9a-f-]{36}\.waiting$/.test(name)).sort().map(name => name.slice(0, 36));
}
