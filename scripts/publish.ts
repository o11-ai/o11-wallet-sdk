import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { inspectArchive, packageName, reviewedFiles } from './artifacts';
import { matchesNpm, npmHasPackage, NpmUnavailable, retry, waitForNpm, type NpmPackage, type Release } from './npm-release';
import { assertPublicText } from './public-artifacts';
import { inspectSellerArchive, sellerDirectory, sellerExecutables, sellerPackageName, sellerReviewedFiles } from './seller-artifacts';

const root = resolve(import.meta.dir, '..');
const registry = 'https://registry.npmjs.org';
const repository = 'o11-ai/o11-wallet-sdk';
const workflow = `${repository}/.github/workflows/publish.yml@refs/heads/main`;
const mode = process.argv[2];
if (!['--check', '--publish'].includes(mode ?? '')) throw new Error('Use --check or --publish.');
const started = Date.now();
/**
 * Both packages publish from this workflow. @o11/sdk is the root folder and goes first, exactly as before. @o11/seller is
 * in seller/. Its first version is published by an npm owner, who then adds this workflow as its trusted publisher.
 */
type Item = { target: NpmPackage; directory: string; files: readonly string[]; executables: readonly string[]; repositoryDirectory?: string; ownerPublishesFirst: boolean };
const items: Item[] = [
  { target: { name: packageName, inspect: inspectArchive }, directory: root, files: reviewedFiles, executables: ['cli.js', 'wallet-cli.js'], ownerPublishesFirst: false },
  { target: { name: sellerPackageName, inspect: inspectSellerArchive }, directory: join(root, sellerDirectory), files: sellerReviewedFiles,
    executables: sellerExecutables, repositoryDirectory: sellerDirectory, ownerPublishesFirst: true },
];
const versions = new Map<string, string>();
for (const item of items) {
  const manifest = await Bun.file(join(item.directory, 'package.json')).json() as {
    name: string; version: string; repository?: { url?: string; directory?: string };
  };
  if (manifest.name !== item.target.name || !/^\d+\.\d+\.\d+$/.test(manifest.version)
    || manifest.repository?.url !== `git+https://github.com/${repository}.git` || manifest.repository.directory !== item.repositoryDirectory)
    throw new Error(`Unexpected ${item.target.name} package identity.`);
  versions.set(item.target.name, manifest.version);
}

async function command(args: string[], cwd = root) {
  const child = Bun.spawn(args, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const [output] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (await child.exited !== 0) throw new Error(`Release command failed: ${args[0]}.`);
  return output.trim();
}
async function authorize(url: URL | string, init: RequestInit) {
  let response: Response;
  try { response = await fetch(url, init); }
  catch (error) { throw new NpmUnavailable('The publishing authorization could not be reached.', { cause: error }); }
  if (response.status === 429 || response.status >= 500) {
    await response.body?.cancel();
    throw new NpmUnavailable(`The publishing authorization returned HTTP ${response.status}.`);
  }
  return response;
}
async function credential(name: string) {
  const env = process.env;
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REPOSITORY !== repository || env.GITHUB_REF !== 'refs/heads/main'
    || env.GITHUB_WORKFLOW_REF !== workflow || !['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME ?? '')
    || env.RUNNER_ENVIRONMENT !== 'github-hosted' || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '')
    || env.NPM_CONFIG_TOKEN || env.NODE_AUTH_TOKEN || env.BUN_CONFIG_TOKEN) throw new Error('Use the authorized SDK release workflow.');
  if ((await command(['git', 'ls-remote', 'origin', 'refs/heads/main'])).split(/\s/)[0] !== env.GITHUB_SHA)
    throw new Error('A newer SDK revision superseded this release.');
  const url = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL ?? 'https://invalid.invalid');
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.actions.githubusercontent.com') || url.username || url.password
    || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) throw new Error('Missing GitHub publishing identity.');
  url.searchParams.set('audience', 'npm:registry.npmjs.org');
  const identityResponse = await authorize(url, { headers: { Authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
    redirect: 'error', signal: AbortSignal.timeout(30_000) });
  if (!identityResponse.ok) throw new Error(`GitHub identity returned HTTP ${identityResponse.status}.`);
  const identity = await identityResponse.json() as { value?: string };
  if (!identity.value) throw new Error('GitHub publishing identity missing.');
  const claims = JSON.parse(Buffer.from(identity.value.split('.')[1] ?? '', 'base64url').toString()) as Record<string, unknown>;
  // The registry verifies the signature; reject scope mistakes before exchanging the identity.
  if (claims.iss !== 'https://token.actions.githubusercontent.com' || claims.aud !== 'npm:registry.npmjs.org'
    || claims.repository !== repository || claims.repository_id !== '1427937044' || claims.repository_owner_id !== '240864808'
    || claims.ref !== env.GITHUB_REF || claims.workflow_ref !== workflow || claims.sha !== env.GITHUB_SHA
    || claims.environment !== 'npm-production' || claims.runner_environment !== 'github-hosted'
    || typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now() + 30_000) throw new Error('SDK identity has the wrong scope.');
  const exchange = await authorize(`${registry}/-/npm/v1/oidc/token/exchange/package/${encodeURIComponent(name)}`, {
    method: 'POST', headers: { Authorization: `Bearer ${identity.value}` }, redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  if (exchange.status !== 201) throw new Error(`npm authorization for ${name} returned HTTP ${exchange.status}. Configure the package trusted publisher.`);
  const result = await exchange.json() as { token_type?: string; token?: string };
  if (result.token_type !== 'oidc' || !result.token || /[\r\n]/.test(result.token)) throw new Error('Invalid npm publishing credential.');
  return result.token;
}

/** Uploads one reviewed archive. Returns whether npm accepted it; npm never replaces a version, so repeating is safe. */
async function upload(name: string, version: string, archive: string, folder: string) {
  const token = await retry(() => credential(name), 60_000);
  await writeFile(join(folder, 'package.json'), JSON.stringify({ name, version }));
  await writeFile(join(folder, 'bunfig.toml'), `[install.scopes]\no11 = { url = "${registry}", token = "$NPM_CONFIG_TOKEN" }\n`);
  for (let attempt = 1; attempt <= 3; attempt++) {
    const child = Bun.spawn(['bun', 'publish', '--ignore-scripts', '--access', 'public', '--tag', 'latest', archive], {
      cwd: folder, env: { PATH: process.env.PATH, HOME: folder, CI: 'true', NPM_CONFIG_TOKEN: token },
      stdout: 'pipe', stderr: 'pipe', stdin: 'ignore', timeout: 60_000,
    });
    const [code, , problem] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    console.log(`${name} upload ${attempt} exited ${code}.`);
    if (code === 0) return true;
    console.error(problem.replaceAll(token, '[redacted]').slice(-2_000));
    if (attempt < 3) await Bun.sleep(10_000);
  }
  return false;
}

const temporary = await mkdtemp(join(tmpdir(), 'o11-sdk-release-'));
try {
  const releases: { item: Item; release: Release; published: boolean; archive: string; folder: string }[] = [];
  for (const item of items) {
    const name = item.target.name, version = versions.get(name)!, folder = join(temporary, name.split('/').pop()!), staging = join(folder, 'package');
    for (const path of item.files) {
      const bytes = await readFile(join(item.directory, path));
      assertPublicText(bytes.toString(), path);
      await mkdir(dirname(join(staging, path)), { recursive: true });
      await writeFile(join(staging, path), bytes, { mode: item.executables.includes(path) ? 0o755 : 0o644 });
    }
    const archive = join(folder, 'package.tgz');
    await command(['bun', 'pm', 'pack', '--ignore-scripts', '--filename', archive], staging);
    const release = { version, digest: item.target.inspect(await readFile(archive), version).digest, target: item.target };
    const published = await retry(() => matchesNpm(release), 60_000);
    console.log(`${name}@${version}: ${item.files.length} approved files; ${published ? 'matching npm release exists' : 'not yet published'}.`);
    releases.push({ item, release, published, archive, folder });
  }
  if (mode === '--publish') {
    const failures: unknown[] = [], uploads: { name: string; release: Release; accepted: boolean }[] = [];
    for (const { item, release, published, archive, folder } of releases) {
      const name = item.target.name;
      if (published) { console.log(`${name}@${release.version} is published and verified.`); continue; }
      if (item.ownerPublishesFirst && !await retry(() => npmHasPackage(name), 60_000)) {
        console.log(`::warning title=${name} is not on npm yet::An npm owner publishes its first version, then adds this workflow as its trusted publisher. See RELEASING.md.`);
        continue;
      }
      try { uploads.push({ name, release, accepted: await upload(name, release.version, archive, folder) }); }
      catch (error) { failures.push(error); console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`); }
    }
    // npm scans an accepted upload before anyone can download it, usually for five minutes but sometimes for more than
    // fifteen. This ten-minute job cannot always wait that long, so all packages share one wait that ends by minute eight.
    // The private release that started this job waits longer and fails unless npm serves these exact files. Without an
    // accepted upload, or with different files on npm, this job fails.
    const waits = await Promise.allSettled(uploads.map(async ({ name, release, accepted }) => {
      try {
        await waitForNpm(release, Math.max(60_000, Math.min(5 * 60_000, started + 8 * 60_000 - Date.now())));
        console.log(`${name}@${release.version} is published and verified.`);
      } catch (error) {
        if (!accepted || !(error instanceof NpmUnavailable)) throw error;
        console.log(`::warning title=npm is still processing ${name}@${release.version}::npm accepted the upload. The release confirms it separately; rerun this workflow to check again.`);
      }
    }));
    for (const wait of waits) if (wait.status === 'rejected') failures.push(wait.reason);
    if (failures.length) throw new AggregateError(failures, 'A package was not published.');
  }
} finally { await rm(temporary, { recursive: true, force: true }); }
