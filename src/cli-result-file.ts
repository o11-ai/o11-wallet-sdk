import { chmod, lstat, mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { ToolCallError, ToolClientError } from './client-errors.js';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { ownValueAt, validHitPath } from './contracts/call-first.js';
import { invocationReferenceSchema } from './contracts/invocation-lifecycle.js';
import { previewResult, record } from './contracts/result-delivery.js';

export type RecoveryContext = { profile?: string; cardId?: string; invocation?: readonly string[] };

export function cliRecoveryCommand(args: string[], invocation: readonly string[] = ['o11']) {
  const windows = process.platform === 'win32';
  const quote = (value: string) => /^[a-zA-Z0-9_-]+$/.test(value) ? value : `'${value.replaceAll("'", windows ? "''" : "'\\''")}'`;
  return (windows ? '& ' : '') + [...invocation, ...args].map(quote).join(' ');
}

/** Results larger than this go to a file instead of stdout, so one paid record cannot flood an agent's context. */
export const inlineResultBytes = 16_384;
export function resultPreview(value: unknown) {
  return previewResult(value).resultPreview;
}

// Use the first unseen row, or the first complete row when only its fields were shortened.
function rowPath(payload: unknown, preview: ReturnType<typeof previewResult>) {
  for (const { path, count } of preview.resultLists) {
    // A provider controls the field names. Never put arbitrary text into a shell example.
    if (!count || path.startsWith('-') || /[^a-zA-Z0-9_.\[\]-]/.test(path)) continue;
    const shown = path ? ownValueAt(preview.resultPreview, path) : preview.resultPreview;
    const index = Array.isArray(shown) && shown.length < count ? shown.length : 0;
    const candidate = `${path}[${index}]`;
    if (validHitPath(candidate) && ownValueAt(payload, candidate) !== undefined) return candidate;
  }
}

function readHint(value: unknown, payload: unknown, preview: ReturnType<typeof previewResult>, context: RecoveryContext) {
  if (!record(value)) return '';
  const hit = Array.isArray(value.steps) ? value.steps.find((step: unknown) => record(step) && step.step === value.hitStep) : undefined;
  const receipt = record(hit) && record(hit.receipt) ? hit.receipt : value;
  const parsed = invocationReferenceSchema.safeParse(receipt.id);
  if (!parsed.success) return '';
  const cardId = typeof receipt.cardId === 'string' ? receipt.cardId : context.cardId;
  const status = (flag: string, arg: string) => cliRecoveryCommand([
    ...(context.profile ? ['--profile', context.profile] : []), 'status', parsed.data, flag, arg,
    ...(cardId ? ['--card', cardId] : []),
  ], context.invocation);
  const path = rowPath(payload, preview);
  return ` Read without another purchase with ${status('--result-offset', '0')}` +
    (path ? ` or read a row with ${status('--result-path', path)}. Repeat --result-path for up to four rows.` : '.') +
    ' Search the saved result with --result-find TEXT. Repeat the flag for up to four terms.';
}

type SavedResult = { path: string; bytes: number };
type Spillable = { result?: unknown; outputFile?: { path: string; saved: boolean; error?: string } };

/** Drops a spilled payload from the receipt so one 64 KB read of stdout is valid JSON. */
export function spilledResult<T extends object>(value: T, file: SavedResult, payload: unknown, context: RecoveryContext = {}) {
  const { result: _omitted, outputFile, ...rest } = value as T & Spillable;
  const preview = previewResult(payload);
  return {
    ...rest,
    outputFile: outputFile ?? { path: file.path, saved: true as const },
    resultBytes: file.bytes,
    ...preview, resultTruncated: true,
    note: `Saved the full result to ${file.path}.${readHint(value, payload, preview, context)}`,
  };
}

/** Same 16 KB spill as call/status/wait. A result that fits stays on the receipt. */
export async function presentLargeResult<T extends object>(value: T, name: string, context: RecoveryContext = {}) {
  const payload = 'result' in value ? value.result : undefined;
  const file = await saveLargeResult(payload, name);
  return file ? spilledResult(value, file, payload, context) : value;
}

function toolErrorFlag(value: unknown) {
  if (typeof value !== 'object' || value === null || !('isError' in value)) return undefined;
  return typeof value.isError === 'boolean' ? value.isError : undefined;
}

/**
 * MCP tools/call writes one JSON-RPC line. Above 16 KB that line no longer fits in one pipe read,
 * so the full result goes to a file and the line carries the receipt.
 */
export async function compactToolCallResult<T>(value: T, name: string): Promise<T | {
  content: [{ type: 'text'; text: string }];
  structuredContent: ReturnType<typeof spilledResult>;
  isError?: boolean;
}> {
  // Never the working directory: without a cache directory the result stays inline.
  const directory = await resultCacheDirectory();
  const file = directory ? await saveLargeResult(value, name, directory) : undefined;
  if (!file) return value;
  const receipt = spilledResult({}, file, value);
  const isError = toolErrorFlag(value);
  return {
    content: [{ type: 'text', text: JSON.stringify(receipt) }],
    structuredContent: receipt,
    ...(isError === undefined ? {} : { isError }),
  };
}

/**
 * Where the MCP bridge saves large results: a private per-user cache, never the agent's working directory (often a
 * git checkout). $XDG_CACHE_HOME/o11/results or ~/.cache/o11/results; %LOCALAPPDATA%\o11\results on Windows.
 * $HOME wins over os.homedir(), which Bun caches. Undefined when it cannot be created; the result then stays inline.
 */
export async function resultCacheDirectory() {
  const home = process.env.HOME || homedir();
  const root = process.platform === 'win32' && process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA
    : process.env.XDG_CACHE_HOME && isAbsolute(process.env.XDG_CACHE_HOME) ? process.env.XDG_CACHE_HOME : join(home, '.cache');
  const directory = join(root, 'o11', 'results');
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await chmod(directory, 0o700);
    return directory;
  } catch { return undefined; }
}

/**
 * Saves a large settled result to a new private file and returns its path, or undefined when it is small enough to
 * print or cannot be saved (the caller then prints it in full). The CLI saves to the working directory, as
 * ./o11-result-ID.json; with a directory, the name also carries a unique suffix and the path is absolute.
 */
export async function saveLargeResult(result: unknown, name: string, directory?: string) {
  if (Buffer.byteLength(JSON.stringify(result) ?? '') <= inlineResultBytes) return undefined;
  const text = JSON.stringify(result, null, 2) + '\n';
  const label = `o11-result-${name.replace(/[^A-Za-z0-9-]/g, '').slice(0, 36) || 'call'}`;
  const base = directory ? join(directory, `${label}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`) : label;
  for (let attempt = 1; attempt <= 20; attempt++) {
    const path = attempt === 1 ? `${base}.json` : `${base}-${attempt}.json`;
    let handle;
    try { handle = await open(path, 'wx', 0o600); }
    catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue;
      return undefined;
    }
    try {
      await handle.writeFile(text);
      await handle.close();
      return { path, bytes: Buffer.byteLength(text) };
    } catch {
      await handle.close().catch(() => undefined);
      await rm(path).catch(() => undefined);
      return undefined;
    }
  }
  return undefined;
}

/**
 * Reserves -o FILE before anything is submitted, so a name clash costs nothing. With overwrite, the result goes to a
 * new sibling file that replaces FILE only once saved; the caller renames it.
 */
export async function reserveOutputFile(path: string, overwrite: boolean) {
  const shown = JSON.stringify(path);
  if (overwrite) {
    const current = await lstat(path).catch(() => undefined);
    if (current && !current.isFile()) throw new Error(`Output ${shown} is not a regular file. Nothing was sent or charged. Choose a new file name.`);
  }
  const reserved = overwrite ? join(dirname(path), `.${basename(path)}.${crypto.randomUUID().slice(0, 8)}.tmp`) : path;
  try { return { path: reserved, handle: await open(reserved, 'wx', 0o600) }; }
  catch (error) {
    if (!overwrite && error instanceof Error && 'code' in error && error.code === 'EEXIST')
      throw new Error(`Output file ${shown} already exists. Nothing was sent or charged. Choose a new file name, or add --overwrite to replace it.`);
    throw error;
  }
}

/**
 * Checks --receipt FILE before anything is submitted: its folder must exist and FILE, when present, be a regular file
 * (the receipt replaces it, so a scheduled rerun can reuse one path).
 */
export async function checkReceiptFile(path: string) {
  const shown = JSON.stringify(path);
  const [current, folder] = await Promise.all([lstat(path).catch(() => undefined), stat(dirname(path)).catch(() => undefined)]);
  if (!folder?.isDirectory()) throw new Error(`The folder for receipt ${shown} does not exist. Nothing was sent or charged.`);
  if (current && !current.isFile()) throw new Error(`Receipt ${shown} is not a regular file. Nothing was sent or charged. Choose another path.`);
}

/** Writes the printed receipt to FILE through a private sibling file renamed over it, so a reader never sees half a receipt. */
export async function writeReceiptFile(path: string, receipt: unknown) {
  const temporary = join(dirname(path), `.${basename(path)}.${crypto.randomUUID().slice(0, 8)}.tmp`);
  try {
    const handle = await open(temporary, 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify(receipt, null, 2) + '\n'); }
    finally { await handle.close(); }
    await rename(temporary, path);
    return undefined;
  } catch {
    await rm(temporary, { force: true }).catch(() => undefined);
    return 'The receipt could not be saved; it is printed here. Do not submit another call.';
  }
}

/**
 * The receipt file's contents when no receipt came back, so it never keeps an earlier run's receipt. A refusal by the
 * wallet, or a submission whose outcome is unknown, keeps the wallet's code and HTTP status and the idempotency key that
 * finds or retries the same call without paying twice. A command refused here, before anything was sent, says so.
 * `invocation`: the ID or short ID a `status` command was reading. The full message is printed on stderr.
 */
export function failedReceipt(error: unknown, invocationId?: string) {
  const reference = invocationId ? { invocation: invocationId } : {};
  if (!(error instanceof ToolCallError) && !(error instanceof ToolClientError))
    return { ...reference, error: 'NOT_SENT', message: 'Nothing was sent or charged. The error printed says what to fix.' };
  const cause = error instanceof ToolCallError ? error.cause : error;
  const response = cause instanceof ToolClientError && typeof cause.response === 'object' && cause.response !== null ? cause.response : {};
  const code = 'error' in response && typeof response.error === 'string' && /^[A-Z_]{1,80}$/.test(response.error) ? response.error : 'CALL_FAILED';
  return { ...reference, error: code, ...(cause instanceof ToolClientError ? { status: cause.status } : {}),
    ...(error instanceof ToolCallError ? { idempotencyKey: error.idempotencyKey } : {}),
    message: invocationId ? 'The call could not be read. The error printed says what to do; run the same command again.'
      : 'No receipt: the call failed or its outcome is unknown. The error printed says what to do; rerun with the same idempotency key.' };
}
