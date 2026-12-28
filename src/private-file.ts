import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

/**
 * Small files that wait for a later command. An agent's sandbox may only allow writing to the temporary folder, so each
 * file has a second place there, named for this user and the first place. Others can write to that folder too, so a file
 * is only read when it is this user's own, closed to everyone else and no larger than expected, and a link is never followed.
 */
export const temporaryCopy = (file: string) =>
  join(tmpdir(), `o11-${process.getuid?.() ?? 0}-${createHash('sha256').update(file).digest('hex').slice(0, 16)}-${basename(file)}`);

const noFollow = constants.O_NOFOLLOW ?? 0;
function mine(handle: number, maxBytes: number) {
  const stat = fstatSync(handle), user = process.getuid?.();
  return stat.isFile() && stat.size <= maxBytes && (user === undefined || stat.uid === user && (stat.mode & 0o077) === 0);
}

export function readPrivate(file: string, maxBytes: number) {
  let handle: number | undefined;
  try {
    handle = openSync(file, constants.O_RDONLY | noFollow);
    return mine(handle, maxBytes) ? readFileSync(handle, 'utf8') : undefined;
  } catch { return undefined; }
  finally { if (handle !== undefined) closeSync(handle); }
}

/** Replaces the file in one step, so a reader never sees half of it. Says whether it could. */
export function writePrivate(file: string, text: string) {
  const next = `${file}.${crypto.randomUUID()}`;
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(next, text, { mode: 0o600, flag: 'wx' });
    renameSync(next, file);
    return true;
  } catch {
    // On a read-only disk, as in Codex's sandbox, removing a file that was never written fails too.
    try { rmSync(next, { force: true }); } catch { /* Nothing was written. */ }
    return false;
  }
}

export function appendPrivate(file: string, text: string, maxBytes: number) {
  let handle: number | undefined;
  try {
    handle = openSync(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | noFollow, 0o600);
    if (!mine(handle, maxBytes - text.length)) return false;
    writeSync(handle, text);
    return true;
  } catch { return false; }
  finally { if (handle !== undefined) closeSync(handle); }
}
