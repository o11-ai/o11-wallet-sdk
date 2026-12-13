import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { credentialDirectory } from './config.js';
import { aiLoginFromFile } from './contracts/sandboxes.js';
import { record } from './sandbox-login-agent.js';

/**
 * The sign-in behind `o11 login claude|codex`. A detached helper (this CLI with --serve) runs the agent's own login in
 * a pseudo-terminal with its own config folder (CLAUDE_CONFIG_DIR, CODEX_HOME), so the person's sign-in on this
 * computer is never read or changed. Claude runs `claude setup-token`: it opens the person's browser on Claude's page
 * with a localhost callback, so one Authorize click finishes it (or the page's code is pasted back), and prints a
 * one-year token, read here from its output. Codex runs `codex login --device-auth` and leaves auth.json in its folder.
 * The login is sent to o11 (ai-login-save) and the folder deleted. Tokens never reach stdout or a command line. The
 * helper writes its link (and Codex's code) to a 0600 file for the command that started it, which waits for the result
 * or hands it a pasted code.
 */
export type AiProvider = 'claude' | 'codex';
export type Credentials = { accessToken: string; refreshToken?: string; expiresAt: string; accountId?: string; scopes?: string[] };
export type Save = (provider: AiProvider, credentials: Credentials) => Promise<void>;
export type Sources = { profile?: string; env?: Record<string, string | undefined> };
export type State = { state: 'done' | 'failed' | 'expired' | 'waiting'; detail?: string };
export type Started = { url: string; localUrl?: string; code?: string; browserOpened: boolean };

const MINUTES = 30;
const codePattern = /^[A-Za-z0-9._~#-]{8,512}$/;
const tokenText = /sk-ant-[A-Za-z0-9_-]+/g;
const YEAR = 365 * 86_400_000;
const folder = (provider: AiProvider, sources: Sources) => join(credentialDirectory(sources.profile), 'ai-login', provider);
const message = (error: unknown) => (error instanceof Error ? error.message : 'failed').replace(tokenText, '[redacted]').slice(0, 200);

/** Terminal output as plain text: cursor moves become spaces, other escapes go. */
export function plainTerminalText(raw: string) {
  return raw.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[(\d*)C/g, (_m, count: string) => ' '.repeat(Number(count) || 1))
    // Claude Code draws the gap between words as a jump to a column.
    .replace(/\x1b\[\d*G/g, ' ')
    .replace(/\x1b\[[0-9;?<>]*[A-Za-z]/g, '');
}

/** The login's environment: never the sign-in of an app (Claude Code, Codex) that runs this command, and its own folder. */
export function loginEnvironment(provider: AiProvider, env: Record<string, string | undefined>, home: string, opener?: string) {
  const clean: Record<string, string> = {};
  const skip = provider === 'claude' ? (key: string) => key === 'CLAUDECODE' || key.startsWith('CLAUDE_CODE_') || key.startsWith('ANTHROPIC_') || key === 'CLAUDE_CONFIG_DIR'
    : (key: string) => key.startsWith('CODEX_') || key === 'OPENAI_API_KEY';
  for (const [key, value] of Object.entries(env)) if (value !== undefined && !skip(key)) clean[key] = value;
  return provider === 'claude' ? { ...clean, CLAUDE_CONFIG_DIR: home, BROWSER: opener ?? 'true' } : { ...clean, CODEX_HOME: home };
}

export function loginCommand(provider: AiProvider) {
  if (provider === 'codex') return ['codex', '-c', 'cli_auth_credentials_store=file', 'login', '--device-auth'];
  return ['claude', 'setup-token'];
}

/**
 * The token `claude setup-token` prints after a sign-in, as a login to save: no refresh token, one year (or the
 * lifetime it states), inference only. A token counts once the line after it shows, so a half-written one never does;
 * `ended` (the command exited) accepts it without that line.
 */
export function setupTokenLogin(output: string, ended = false, now = Date.now()): Credentials | undefined {
  const plain = plainTerminalText(output);
  const token = /(sk-ant-oat01-[A-Za-z0-9_-]{60,})\s+Store\s+this\s+token/.exec(plain)?.[1]
    ?? (ended ? /sk-ant-oat01-[A-Za-z0-9_-]{60,}(?![A-Za-z0-9_-])/.exec(plain)?.[0] : undefined);
  if (!token) return undefined;
  const valid = /valid\s+for\s+(\d+)\s*(years?|y\b|days?|d\b)/i.exec(plain);
  const lifetime = !valid ? YEAR : /^y/i.test(valid[2]!) ? Number(valid[1]) * YEAR : Number(valid[1]) * 86_400_000;
  return { accessToken: token, expiresAt: new Date(now + (lifetime > 0 ? lifetime : YEAR)).toISOString(), scopes: ['user:inference'] };
}

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
/** Opens the page with the person's own browser setting (or the system's) and records that it opened. */
export function openerScript(dir: string, browser: string | undefined) {
  const system = browser && browser !== 'true' ? browser : process.platform === 'darwin' ? 'open' : 'xdg-open';
  return `#!/bin/sh\n${system} "$1" >/dev/null 2>&1 && : >${quote(join(dir, 'browser-opened'))}\nexit 0\n`;
}

/** The link to show: Claude's paste-code page (any browser), or Codex's device page and its code. */
export function loginLink(provider: AiProvider, output: string): Omit<Started, 'browserOpened'> | undefined {
  const plain = plainTerminalText(output);
  if (provider === 'claude') { const url = /https:\/\/\S+\/oauth\/authorize\?\S+/.exec(plain)?.[0]; return url ? { url } : undefined; }
  const link = /https:\/\/auth\.openai\.com\/\S+/.exec(plain);
  // The code comes after the link; earlier lines can hold a path that looks like one.
  const code = link ? /\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/.exec(plain.slice(link.index + link[0].length))?.[0] : undefined;
  return link && code ? { url: link[0], code } : undefined;
}

async function json(path: string) {
  try { if ((await stat(path)).size < 1024 * 1024) return record(JSON.parse(await readFile(path, 'utf8'))); } catch { /* Not there yet. */ }
  return undefined;
}

/** The Codex login saved in its own folder, once it has one. */
export const readCodexCredentials = async (home: string): Promise<Credentials | undefined> => aiLoginFromFile('codex', await json(join(home, 'auth.json')));

async function alive(dir: string) {
  const pid = Number(await readFile(join(dir, 'pid'), 'utf8').catch(() => ''));
  if (!pid) return false;
  try { process.kill(pid, 0); } catch { return false; }
  return Date.now() - (await stat(join(dir, 'pid'))).mtimeMs < MINUTES * 60_000;
}
async function readState(dir: string): Promise<State | undefined> {
  try { return JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')) as State; } catch { return undefined; }
}
const writeState = (dir: string, state: State) => writeFile(join(dir, 'state.json'), JSON.stringify(state), { mode: 0o600 });
async function started(dir: string): Promise<Started | undefined> {
  const link = await json(join(dir, 'link.json'));
  return link && typeof link.url === 'string'
    ? { url: link.url, ...(typeof link.localUrl === 'string' ? { localUrl: link.localUrl } : {}), ...(typeof link.code === 'string' ? { code: link.code } : {}), browserOpened: existsSync(join(dir, 'browser-opened')) } : undefined;
}

/** Starts a sign-in, or reuses one still waiting so a link or code the person already has keeps working. */
export async function startLogin(provider: AiProvider, sources: Sources, options: { browser?: boolean; spawnHelper: () => void }): Promise<Started | State> {
  const dir = folder(provider, sources);
  if (await alive(dir)) { const running = await started(dir); if (running) return running; }
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') await chmod(dir, 0o700);
  const browser = provider === 'claude' && options.browser !== false;
  if (browser) await writeFile(join(dir, 'open-browser'), openerScript(dir, (sources.env ?? process.env).BROWSER), { mode: 0o700 });
  options.spawnHelper();
  for (let waited = 0; waited < 120; waited++) {
    const running = await started(dir);
    // The opener runs as the link appears; give it a moment so browserOpened is right.
    if (running) { for (let wait = 0; wait < 6 && browser && !running.browserOpened; wait++) { await Bun.sleep(500); running.browserOpened = existsSync(join(dir, 'browser-opened')); } return running; }
    const state = await readState(dir);
    // The helper can publish its link and waiting state between these reads. Only terminal states end the search.
    if (state && state.state !== 'waiting') return state;
    await Bun.sleep(500);
  }
  return { state: 'failed', detail: `${loginCommand(provider)[0]} did not show a link within a minute` };
}

/** Waits up to `seconds` for the sign-in to finish (Authorize clicked, the code entered, or a pasted code went through). */
export async function waitLogin(provider: AiProvider, sources: Sources, seconds = 300): Promise<State> {
  const dir = folder(provider, sources);
  for (let waited = 0; waited <= seconds; waited++) {
    const state = await readState(dir);
    if (state && state.state !== 'waiting') { await rm(dir, { recursive: true, force: true }); return state; }
    if (!await alive(dir)) { await rm(dir, { recursive: true, force: true }); return { state: 'expired', detail: `That sign-in had expired. Run o11 login ${provider} for a new link.` }; }
    if (waited < seconds) await Bun.sleep(1000);
  }
  return { state: 'waiting' };
}

/** Hands the code Claude's page showed to the waiting sign-in. The code travels as a 0600 file. */
export async function finishLogin(code: string, sources: Sources): Promise<State> {
  if (!codePattern.test(code.trim())) throw new Error('That code has an unexpected format. Copy the whole code the page shows.');
  const dir = folder('claude', sources);
  if (!await alive(dir) && !await readState(dir)) return { state: 'expired', detail: 'That sign-in had expired. Run o11 login claude for a new link.' };
  await writeFile(join(dir, 'code'), code.trim(), { mode: 0o600 });
  const result = await waitLogin('claude', sources, 90);
  return result.state === 'waiting' ? { state: 'failed', detail: 'Claude did not answer within 90 seconds' } : result;
}

export async function cancelLogin(provider: AiProvider, sources: Sources) {
  const dir = folder(provider, sources);
  const pid = Number(await readFile(join(dir, 'pid'), 'utf8').catch(() => ''));
  if (pid) try { process.kill(pid); } catch { /* Already gone. */ }
  await rm(dir, { recursive: true, force: true });
}

/** The helper itself (`o11 login claude|codex --serve`). Runs detached until done or MINUTES pass. */
export async function serveLogin(provider: AiProvider, sources: Sources, save: Save, options: { command?: string[]; localLink?: boolean } = {}) {
  const dir = folder(provider, sources), home = join(dir, 'home');
  if (!existsSync(dir)) return;
  await writeFile(join(dir, 'pid'), String(process.pid), { mode: 0o600 });
  await mkdir(home, { recursive: true, mode: 0o700 });
  let raw = '';
  const decoder = new TextDecoder();
  const opener = existsSync(join(dir, 'open-browser')) ? join(dir, 'open-browser') : undefined;
  if (!options.command && !Bun.which(loginCommand(provider)[0]!)) {
    await writeState(dir, { state: 'failed', detail: 'Install ' + provider + ' on this computer to connect it.' });
    await rm(join(dir, 'pid'), { force: true });
    await rm(home, { recursive: true, force: true });
    return;
  }
  const child = Bun.spawn(options.command ?? loginCommand(provider), { cwd: home, env: loginEnvironment(provider, sources.env ?? process.env, home, opener),
    terminal: { cols: 1000, rows: 50, data(_terminal, data) { raw += decoder.decode(data, { stream: true }); } } });
  let page: ReturnType<typeof import('./device-link.js').deviceLink> | undefined;
  const deadline = Date.now() + (options.localLink && provider === 'codex' ? 15 : MINUTES) * 60_000;
  const lastLine = (from = 0) => plainTerminalText(raw.slice(from)).split('\n').map(line => line.trim()).filter(line => line && !line.includes('sk-ant')).at(-1)?.slice(0, 200);
  const result = async (ended = false) => provider === 'claude' ? setupTokenLogin(raw, ended) : readCodexCredentials(home);
  let state: State = { state: 'expired', detail: `The sign-in was not approved in time. Run o11 login ${provider} for a new link.` };
  try {
    let link = loginLink(provider, raw);
    while (!link && Date.now() < deadline && child.exitCode === null) { await Bun.sleep(300); link = loginLink(provider, raw); }
    if (!link) { state = { state: 'failed', detail: lastLine() ?? `${loginCommand(provider)[0]} did not start` }; return; }
    if (options.localLink && provider === 'codex' && link.code && link.url === 'https://auth.openai.com/codex/device') {
      const original = link;
      page = (await import('./device-link.js')).deviceLink(link.code, async () => {
        // Once opened, retry through the still-running device flow instead of returning a spent URL.
        await writeFile(join(dir, 'link.json'), JSON.stringify({ url: original.url, code: original.code }), { mode: 0o600 });
      });
      link.localUrl = page.url;
    }
    await writeFile(join(dir, 'link.json'), JSON.stringify(link), { mode: 0o600 });
    await writeState(dir, { state: 'waiting' });
    let credentials: Credentials | undefined, pasted: { at: number; until: number } | undefined;
    const noLogin = ` It gave no login for o11 to keep. Run o11 login ${provider} to try again.`;
    while (!credentials && Date.now() < deadline) {
      credentials = await result();
      if (credentials) break;
      if (child.exitCode !== null) { await Bun.sleep(500); credentials = await result(true); if (!credentials) { state = { state: 'failed', detail: `${lastLine() ?? 'The sign-in ended'}.${noLogin}` }; return; } break; }
      // A wrong code leaves Claude asking again, so it fails here and the person starts over with a new link.
      if (pasted && (Date.now() > pasted.until || /error|invalid|failed/i.test(plainTerminalText(raw.slice(pasted.at))))) {
        await Bun.sleep(1000);
        if (!(credentials = await result(child.exitCode !== null))) { state = { state: 'failed', detail: `That code did not work (${lastLine(pasted.at) ?? 'no answer'}). Run o11 login claude for a new link.` }; return; }
        break;
      }
      const code = provider === 'claude' && !pasted ? await readFile(join(dir, 'code'), 'utf8').catch(() => '') : '';
      if (!code) { await Bun.sleep(500); continue; }
      await rm(join(dir, 'code'), { force: true });
      // Claude Code reads a burst of text as a paste, Enter included, so Enter goes on its own a moment later.
      child.terminal!.write(code.trim()); await Bun.sleep(1000); child.terminal!.write('\r');
      pasted = { at: raw.length, until: Date.now() + 60_000 };
    }
    if (!credentials) return;
    await save(provider, credentials);
    state = { state: 'done' };
  } catch (error) {
    state = { state: 'failed', detail: message(error) };
  } finally {
    page?.close();
    child.kill();
    // The agent's own folder holds the login (and, with Codex, a refresh token): it goes as soon as o11 has it.
    await rm(home, { recursive: true, force: true });
    await rm(join(dir, 'code'), { force: true });
    await writeState(dir, state);
    await rm(join(dir, 'pid'), { force: true });
  }
}
