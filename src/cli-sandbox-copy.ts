import { open, readFile, stat, unlink } from 'node:fs/promises';
import { posix } from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { SandboxInput, SandboxResult } from './contracts/sandboxes.js';
import { executeSandboxCommand, sandboxCommandOutput } from './sandbox-execution.js';

type Client = { sandbox(input: SandboxInput): Promise<SandboxResult>; sandboxDownload(id: string, path: string): Promise<Response> };
const partBytes = 4 * 1024 * 1024;
export const transferLimit = 64 * 1024 * 1024;
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

export function transferVerb(args: string[]) {
  const verb = args[0] === 'files' ? args[1] : args[0];
  return verb === 'upload' || verb === 'download' ? verb : undefined;
}

export function transferArguments(args: string[]) {
  const upload = transferVerb(args) === 'upload';
  const usage = upload ? 'Use o11 sandbox files upload NAME LOCAL --path REMOTE'
    : 'Use o11 sandbox files download NAME --path REMOTE --out NEW_LOCAL [-r]';
  const [id, ...words] = args.slice(args[0] === 'files' ? 2 : 1).filter(word => word !== '--json' && word !== '-j');
  if (!id || id.startsWith('-')) throw new Error(usage);
  let path: string | undefined, out: string | undefined, recursive = false;
  const paths: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const arg = words[i]!;
    if (arg === '-r' || arg === '--recursive') { recursive = true; continue; }
    if (!arg.startsWith('-')) { paths.push(arg); continue; }
    const value = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : words[++i];
    if (!value || value.startsWith('-')) throw new Error(usage);
    if (arg.split('=')[0] === '--path' && !path) path = value;
    else if (!upload && arg.split('=')[0] === '--out' && !out) out = value;
    else throw new Error(usage);
  }
  const source = upload ? paths.shift() : path ?? paths.shift();
  const target = upload ? path ?? paths.shift() : out ?? paths.shift();
  if (!source || !target || paths.length || source.includes('\0') || target.includes('\0')) throw new Error(usage);
  return { upload, id, source, target, recursive };
}

export async function sandboxShell(client: Client, id: string, command: string) {
  const result = await executeSandboxCommand(client, { action: 'exec', id, params: { command } }, { timeoutMs: 300_000 });
  const data = result.data && typeof result.data === 'object' && !Array.isArray(result.data) ? result.data : {};
  const code = data.exitCode ?? (data.command && typeof data.command === 'object' && !Array.isArray(data.command) ? data.command.exitCode : undefined);
  if (code !== 0 || ['failed', 'unknown', 'pending', 'attention'].includes(result.status ?? ''))
    throw new Error(`The sandbox command failed (exit ${code ?? 'unknown'}). ${sandboxCommandOutput(result).stderr.trim().slice(0, 300)}${result.requestId ? ' Check o11 sandbox operation ' + result.requestId : ''}`);
  return sandboxCommandOutput(result).stdout;
}

/** Keep ordinary uploads to one call. Larger files use a private staging directory on the destination filesystem. */
export async function uploadSandboxBytes(client: Client, id: string, path: string, bytes: Uint8Array, requestId?: string): Promise<SandboxResult> {
  const write = (destination: string, part: Uint8Array) => client.sandbox({ action: 'files-write', id, requestId,
    params: { path: destination, content: Buffer.from(part.buffer, part.byteOffset, part.byteLength).toString('base64'), encoding: 'base64' } });
  if (bytes.byteLength <= partBytes) return write(path, bytes);
  if (bytes.byteLength > transferLimit) throw new Error('Uploads support up to 64 MiB. Use o11 sandbox ssh-config for larger transfers.');
  if (requestId) throw new Error('A multipart upload has separate requests. Omit --request-id for files over 4 MiB.');
  if (path.endsWith('/') || path.includes('\0') || path.split('/').includes('..')) throw new Error('Supply a file path without parent traversal.');
  const parent = posix.dirname(path);
  const stagingPath = posix.join(parent, '.o11-upload-' + crypto.randomUUID());
  const stage = quote(stagingPath);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const count = Math.ceil(bytes.byteLength / partBytes);
  await sandboxShell(client, id, `mkdir -p -- ${quote(parent)} && mkdir -m 700 -- ${stage}`);
  let completed = false;
  try {
    for (let start = 0; start < count; start += 3) {
      const batch = await Promise.allSettled(Array.from({ length: Math.min(3, count - start) }, async (_, i) => {
        const index = start + i, offset = index * partBytes;
        const part = bytes.subarray(offset, offset + partBytes);
        const result = await write(posix.join(stagingPath, String(index).padStart(2, '0')), part);
        if (result.status !== 'succeeded') throw new Error(`Upload part ${index + 1} was not confirmed.${result.requestId ? ' Check o11 sandbox operation ' + result.requestId : ''}`);
      }));
      for (const item of batch) if (item.status === 'rejected') throw item.reason;
    }
    await sandboxShell(client, id, `d=${stage}; trap 'rm -rf -- "$d"' EXIT; umask 077; cat -- "$d"/[0-9][0-9] > "$d/file" && (cd "$d" && printf '%s  file\\n' ${digest} | sha256sum -c -) && mv -fT -- "$d/file" ${quote(path)}`);
    completed = true;
    return { status: 'succeeded', data: { written: true, bytes: bytes.byteLength, path, sha256: digest, parts: count } };
  } finally {
    if (!completed) await sandboxShell(client, id, `rm -rf -- ${stage}`).catch(() => undefined);
  }
}

function remote(value: string) {
  if (/^[A-Za-z]:[\\/]/.test(value)) return undefined;
  const split = value.indexOf(':');
  if (split < 1 || !value.slice(split + 1)) return undefined;
  return { id: value.slice(0, split), path: value.slice(split + 1) };
}
export function sandboxCopyArguments(args: string[]) {
  const values = args.filter(value => value !== '--json' && value !== '-j');
  if (!['copy', 'cp', 'scp'].includes(values[0] ?? '')) throw new Error('Use sandbox copy SOURCE TARGET');
  const source = values[1], target = values[2];
  if (!source || !target || source.startsWith('-') || target.startsWith('-')) throw new Error('Use sandbox copy LOCAL_FILE NAME:PATH or NAME:PATH NEW_LOCAL_FILE');
  let requestId: string | undefined;
  if (values.length !== 3) {
    if (values.length !== 5 || values[3] !== '--request-id') throw new Error('Use sandbox copy SOURCE TARGET [--request-id UUID]');
    requestId = z.uuid().parse(values[4]);
  }
  const from = remote(source), to = remote(target);
  if (Boolean(from) === Boolean(to)) throw new Error('Copy requires one local file and one NAME:PATH');
  return { source, target, from, to, requestId };
}
export async function sandboxCopy(client: Client, args: string[]) {
  const { source, target, from, to, requestId } = sandboxCopyArguments(args);
  if (to) {
    return sandboxUploadFile(client, to.id, source, to.path, requestId);
  }
  return sandboxDownloadFile(client, from!.id, from!.path, target);
}
export async function sandboxUploadFile(client: Client, id: string, source: string, path: string, requestId?: string) {
  const info = await stat(source);
  if (!info.isFile()) throw new Error('Use o11 sandbox files upload NAME LOCAL --path REMOTE for a folder.');
  if (info.size > transferLimit) throw new Error('Uploads support up to 64 MiB. Use o11 sandbox ssh-config for larger transfers.');
  return uploadSandboxBytes(client, id, path, await readFile(source), requestId);
}
export async function sandboxDownloadFile(client: Client, id: string, path: string, target: string) {
  const file = await open(target, 'wx', 0o600);
  let complete = false, bytes = 0;
  try {
    const response = await client.sandboxDownload(id, path);
    if (!response.body) throw new Error('The sandbox download has no body');
    const reader = response.body.getReader();
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > transferLimit) throw new Error('The sandbox download exceeds 64 MiB');
        let offset = 0;
        while (offset < part.value.byteLength) {
          const written = await file.write(part.value, offset, part.value.byteLength - offset);
          if (!written.bytesWritten) throw new Error('The local download could not be written');
          offset += written.bytesWritten;
        }
      }
    } finally { await reader.cancel().catch(() => undefined); }
    const length = response.headers.get('content-length');
    if (response.status === 206 || length !== null && !response.headers.has('content-encoding') && Number(length) !== bytes)
      throw new Error('Incomplete sandbox download. The local copy was removed.');
    complete = true;
    return { downloaded: true, bytes, path: target };
  } finally {
    await file.close();
    if (!complete) await unlink(target).catch(() => undefined);
  }
}
