import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { inspectArchive, packageName, reviewedFiles } from './artifacts';
import { matchesNpm, NpmUnavailable, retry, waitForNpm } from './npm-release';
import { assertPublicText } from './public-artifacts';

const root = resolve(import.meta.dir, '..');
const registry = 'https://registry.npmjs.org';
const repository = 'o11-ai/o11-wallet-sdk';
const workflow = `${repository}/.github/workflows/publish.yml@refs/heads/main`;
const mode = process.argv[2];
if (!['--check', '--publish'].includes(mode ?? '')) throw new Error('Use --check or --publish.');
const manifest = await Bun.file(join(root, 'package.json')).json() as {
  name: string; version: string; repository?: { url?: string };
};
if (manifest.name !== packageName || !/^\d+\.\d+\.\d+$/.test(manifest.version)
  || manifest.repository?.url !== `git+https://github.com/${repository}.git`) throw new Error('Unexpected wallet package identity.');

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
async function credential() {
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
  const exchange = await authorize(`${registry}/-/npm/v1/oidc/token/exchange/package/${encodeURIComponent(packageName)}`, {
    method: 'POST', headers: { Authorization: `Bearer ${identity.value}` }, redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  if (exchange.status !== 201) throw new Error(`npm authorization returned HTTP ${exchange.status}. Configure the package trusted publisher.`);
  const result = await exchange.json() as { token_type?: string; token?: string };
  if (result.token_type !== 'oidc' || !result.token || /[\r\n]/.test(result.token)) throw new Error('Invalid npm publishing credential.');
  return result.token;
}

const temporary = await mkdtemp(join(tmpdir(), 'o11-sdk-release-'));
try {
  const staging = join(temporary, 'package');
  for (const path of reviewedFiles) {
    const bytes = await readFile(join(root, path));
    assertPublicText(bytes.toString(), path);
    await mkdir(dirname(join(staging, path)), { recursive: true });
    await writeFile(join(staging, path), bytes, { mode: ['cli.js', 'wallet-cli.js'].includes(path) ? 0o755 : 0o644 });
  }
  const archive = join(temporary, 'sdk.tgz');
  await command(['bun', 'pm', 'pack', '--ignore-scripts', '--filename', archive], staging);
  const reviewed = inspectArchive(await readFile(archive), manifest.version);
  const release = { version: manifest.version, digest: reviewed.digest };
  const published = await retry(() => matchesNpm(release), 60_000);
  console.log(`${packageName}@${manifest.version}: ${reviewedFiles.length} approved files; ${published ? 'matching npm release exists' : 'not yet published'}.`);
  if (mode === '--publish') {
    let processing = false;
    if (!published) {
      const token = await retry(credential, 60_000);
      await writeFile(join(temporary, 'package.json'), JSON.stringify({ name: packageName, version: manifest.version }));
      await writeFile(join(temporary, 'bunfig.toml'), `[install.scopes]\no11 = { url = "${registry}", token = "$NPM_CONFIG_TOKEN" }\n`);
      // npm never replaces a version, so repeating an upload or this workflow cannot publish it twice.
      let accepted = false;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const child = Bun.spawn(['bun', 'publish', '--ignore-scripts', '--access', 'public', '--tag', 'latest', archive], {
          cwd: temporary, env: { PATH: process.env.PATH, HOME: temporary, CI: 'true', NPM_CONFIG_TOKEN: token },
          stdout: 'pipe', stderr: 'pipe', stdin: 'ignore', timeout: 60_000,
        });
        const [code, , problem] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
        console.log(`Package upload ${attempt} exited ${code}.`);
        accepted = code === 0;
        if (accepted) break;
        console.error(problem.replaceAll(token, '[redacted]').slice(-2_000));
        if (attempt < 3) await Bun.sleep(10_000);
      }
      // npm scans an accepted upload before anyone can download it, usually for five minutes but sometimes for more than
      // fifteen. This ten-minute job cannot always wait that long. The private release that started this job waits longer and fails unless npm serves these
      // exact files. Without an accepted upload, or with different files on npm, this job fails.
      try { await waitForNpm(release, 5 * 60_000); }
      catch (error) {
        if (!accepted || !(error instanceof NpmUnavailable)) throw error;
        console.log(`::warning title=npm is still processing ${packageName}@${manifest.version}::npm accepted the upload. The release confirms it separately; rerun this workflow to check again.`);
        processing = true;
      }
    }
    if (!processing) console.log(`${packageName}@${manifest.version} is published and verified.`);
  }
} finally { await rm(temporary, { recursive: true, force: true }); }
