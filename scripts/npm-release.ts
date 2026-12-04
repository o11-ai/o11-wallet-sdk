import { inspectArchive, integrity, packageName } from './artifacts';

// Used here and, copied as is, by the public repository's publish script.
const registry = 'https://registry.npmjs.org';
const maximumBytes = 16 * 1024 * 1024;
export type NpmRequest = (url: string, init: RequestInit) => Promise<Response>;
/** A package this repository publishes, and how to read its reviewed files out of an archive. */
export type NpmPackage = { name: string; inspect: (bytes: Uint8Array, version: string) => { digest: string } };
export const sdkPackage: NpmPackage = { name: packageName, inspect: inspectArchive };
/** Without a target, the release is @o11/sdk's. */
export type Release = { version: string; digest: string; target?: NpmPackage };

/** No usable answer yet: a network fault, an error status, or a file npm has not finished saving. Safe to try again. */
export class NpmUnavailable extends Error {}

/** Runs work again only after NpmUnavailable, until the time is up. Wrong files or a wrong identity fail at once. */
export async function retry<T>(work: () => Promise<T>, milliseconds: number, pause: (ms: number) => Promise<void> = Bun.sleep): Promise<T> {
  const deadline = Date.now() + milliseconds;
  for (;;) {
    try { return await work(); }
    catch (error) {
      if (!(error instanceof NpmUnavailable) || Date.now() >= deadline) throw error;
      console.log(`${error.message} Trying again.`);
    }
    await pause(Math.min(15_000, Math.max(1, deadline - Date.now())));
  }
}

async function download(url: string, label: string, request: NpmRequest): Promise<Buffer | null> {
  const parts: Uint8Array[] = []; let size = 0;
  try {
    const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(30_000), headers: { 'Cache-Control': 'no-cache' } });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) return null;
      throw new NpmUnavailable(`npm ${label} returned HTTP ${response.status}.`);
    }
    for await (const part of response.body ?? []) {
      size += part.length;
      if (size > maximumBytes) break;
      parts.push(part);
    }
  } catch (error) {
    throw error instanceof NpmUnavailable ? error : new NpmUnavailable(`npm ${label} could not be read.`, { cause: error });
  }
  if (size > maximumBytes) throw new Error(`npm ${label} exceeds the reviewed size limit.`);
  return Buffer.concat(parts);
}

/** False when npm does not have this version. Throws when npm has it with different files. */
export async function matchesNpm({ version, digest, target = sdkPackage }: Release, request: NpmRequest = fetch): Promise<boolean> {
  const metadata = await download(`${registry}/${encodeURIComponent(target.name)}/${version}`, 'lookup', request);
  if (!metadata) return false;
  const value = JSON.parse(metadata.toString()) as { name?: string; version?: string; dist?: { tarball?: string; integrity?: string } };
  if (value.name !== target.name || value.version !== version
    || value.dist?.tarball !== `${registry}/${target.name}/-/${target.name.split('/').pop()}-${version}.tgz`) throw new Error('Unexpected npm package identity.');
  const archive = await download(value.dist.tarball, 'package download', request);
  // npm can list a version shortly before its file can be downloaded.
  if (!archive) throw new NpmUnavailable('npm lists this version, but its file is not ready.');
  if (integrity(archive) !== value.dist.integrity || target.inspect(archive, version).digest !== digest)
    throw new Error(`This version contains different files on npm. Bump the ${target.name} version before publishing.`);
  return true;
}

/** False until anyone has published the package. A new package's first version is published by an npm owner. */
export async function npmHasPackage(name: string, request: NpmRequest = fetch): Promise<boolean> {
  return await download(`${registry}/${encodeURIComponent(name)}`, 'package lookup', request) !== null;
}

/** Waits until npm serves exactly these files. */
export function waitForNpm(release: Release, milliseconds: number, request: NpmRequest = fetch, pause?: (ms: number) => Promise<void>) {
  return retry(async () => {
    if (!await matchesNpm(release, request)) throw new NpmUnavailable(`npm does not have ${(release.target ?? sdkPackage).name}@${release.version} yet.`);
  }, milliseconds, pause);
}
