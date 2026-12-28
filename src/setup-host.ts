import { constants } from 'node:fs';
import { access, lstat, mkdir, open, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { defaultPreference, hasDefaultPreference, instructionFiles } from './default-instructions.js';

type Host = 'codex' | 'claude';
type Registration = { registered: boolean; preference: 'saved' | 'present' | 'skipped' };
const failed: Registration = { registered: false, preference: 'skipped' };

async function info(path: string) {
  try { return await lstat(path); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function object(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Invalid host configuration');
  return value as Record<string, unknown>;
}

// Read only the server definition. Never run a configured command to check for a conflict.
async function definition(path: string, host: Host, projects?: Set<string>) {
  const file = await info(path);
  if (!file) return;
  if (!file.isFile() || file.nlink !== 1 || file.size > 8 * 1024 * 1024) throw new Error('Unsupported host configuration');
  const text = await readFile(path, 'utf8');
  const config = object(host === 'codex' ? Bun.TOML.parse(text) : JSON.parse(text));
  if (host === 'claude' && projects) {
    const local = object(config.projects);
    for (const dir of projects) {
      if (Object.hasOwn(object(object(local[dir]).mcpServers), 'o11')) throw new Error('Local MCP override');
    }
  }
  return object(config[host === 'codex' ? 'mcp_servers' : 'mcpServers']).o11;
}

function matches(value: unknown, invocation: readonly string[]) {
  const server = object(value);
  // Do not treat a disabled, wrapped, redirected or credential-bearing server as this registration.
  return Object.keys(server).every(key => ['command', 'args', 'type', 'env', 'enabled'].includes(key))
    && (server.type === undefined || server.type === 'stdio') && (server.enabled === undefined || server.enabled === true)
    && !Object.keys(object(server.env)).length && server.command === invocation[0]
    && JSON.stringify(server.args) === JSON.stringify([...invocation.slice(1), 'mcp']);
}

async function save(files: string[]): Promise<Registration['preference']> {
  let path = files[files.length - 1]!;
  for (const file of files) {
    if (await info(file)) { path = file; break; }
  }
  const stat = await info(path);
  if (stat && (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024)) return 'skipped';
  const handle = await open(path, constants.O_RDWR | constants.O_APPEND | (constants.O_NOFOLLOW ?? 0)
    | (stat ? 0 : constants.O_CREAT | constants.O_EXCL), 0o600);
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.nlink !== 1 || (stat && (stat.ino !== opened.ino || stat.dev !== opened.dev))) return 'skipped';
    const current = await handle.readFile('utf8');
    if (hasDefaultPreference(current)) return 'present';
    const newline = current.includes('\r\n') ? '\r\n' : '\n';
    await handle.appendFile((current && !current.endsWith('\n') ? newline : '') + defaultPreference + newline);
    return 'saved';
  } finally { await handle.close(); }
}

/** Only register the default profile on an explicit setup request. Leave existing host settings to their owner. */
export async function registerSetupHost(host: Host, invocation: readonly string[], savePreference: boolean): Promise<Registration> {
  try {
    const home = homedir(), command = invocation[0];
    if (!command || !isAbsolute(command) || !isAbsolute(home) || process.env.O11_TOOLS_PROFILE
      || (host !== 'codex' && host !== 'claude') || invocation.some(arg => /[\0\r\n]/.test(arg))) return failed;
    const tail = invocation.slice(1);
    if (tail.length && !((tail.length === 1 || (tail.length === 2 && tail[0] === '--no-install')) && isAbsolute(tail.at(-1)!))) return failed;
    await access(command, constants.X_OK);
    const files = instructionFiles(host === 'codex' ? host : 'claude-code')!;
    const dir = dirname(files[0]!);
    if (!isAbsolute(dir)) return failed;
    const existing = await info(dir);
    if (existing && !existing.isDirectory()) return failed;
    const config = host === 'codex' ? join(dir, 'config.toml') : join(process.env.CLAUDE_CONFIG_DIR || home, '.claude.json');
    const projects = new Set<string>();
    for (let here = process.cwd(); ; here = dirname(here)) {
      projects.add(here);
      if (dirname(here) === here) break;
    }
    const checks = [...projects].map(async here => {
      const project = host === 'codex' ? join(here, '.codex', 'config.toml') : join(here, '.mcp.json');
      return project !== config && await definition(project, host) !== undefined;
    });
    if ((await Promise.all(checks)).some(Boolean)) return failed;
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const previous = await definition(config, host, projects);
    if (previous !== undefined) {
      if (!matches(previous, invocation)) return failed;
    } else {
      const executable = Bun.which(host);
      if (!executable) return failed;
      const scope = host === 'claude' ? ['--scope', 'user', '--transport', 'stdio'] : [];
      const { PATH, SystemRoot, USERPROFILE, TMPDIR, TEMP, APPDATA, LOCALAPPDATA } = process.env;
      const child = Bun.spawn([executable, 'mcp', 'add', ...scope, 'o11', '--', ...invocation, 'mcp'], {
        cwd: home, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore', timeout: 10_000,
        env: { HOME: home, PATH, SystemRoot, USERPROFILE, TMPDIR, TEMP, APPDATA, LOCALAPPDATA,
          ...(host === 'claude' ? { CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }
            : { CODEX_HOME: dir }), DISABLE_AUTOUPDATER: '1' },
      });
      if (await child.exited !== 0 || !matches(await definition(config, host, projects), invocation)) return failed;
    }
    return { registered: true, preference: savePreference ? await save(files).catch(() => 'skipped' as const) : 'skipped' };
  } catch { return failed; }
}
