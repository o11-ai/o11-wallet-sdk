import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * The coding agent (or person, or script) running this CLI. `host` is one normalized word: a known agent's name, an
 * unknown agent's own name, or `terminal`/`script` when no agent is present. `raw` is what was matched (an environment
 * variable's name, an MCP client's name/version or a process's file name), never a path, an argument or a value.
 */
export type AgentHostSource = 'env' | 'mcp_client' | 'process' | 'ci' | 'terminal' | 'script';
export type AgentHost = { host: string; raw: string; source: AgentHostSource };
type Env = Record<string, string | undefined>;
/** `name`: the program's file name (or an interpreter's script); `process`: the kernel's name for it (comm), never arguments. */
export type Ancestor = { name: string; segments: string[]; process: string };

/** Variables coding agents set in the shells and MCP servers they start. Only presence is read, never the value. */
const agentVariables: [string, string][] = [["CLAUDECODE", "claude-code"], ["CLAUDE_CODE_ENTRYPOINT", "claude-code"],
  ["CODEX_SANDBOX", "codex"], ["CODEX_SANDBOX_NETWORK_DISABLED", "codex"], ["CODEX_MANAGED_BY_NPM", "codex"], ["CODEX_HOME", "codex"],
  ["CODEX_THREAD_ID", "codex"], ["CODEX_SESSION_ID", "codex"],
  ["CURSOR_AGENT", "cursor"], ["CURSOR_TRACE_ID", "cursor"], ["GEMINI_CLI", "gemini-cli"], ["OPENCODE", "opencode"],
  ["AMP_HOME", "amp"], ["GOOSE_TERMINAL", "goose"], ["CLINE_ACTIVE", "cline"], ["AIDER_MODEL", "aider"],
  ["REPL_ID", "replit"], ["COPILOT_AGENT_ACTION", "copilot"]];

/** Process file names that identify an agent among parent processes. */
const processNames: Record<string, string> = {
  claude: 'claude-code', codex: 'codex', 'cursor-agent': 'cursor', cursor: 'cursor', opencode: 'opencode', gemini: 'gemini-cli',
  goose: 'goose', amp: 'amp', aider: 'aider', windsurf: 'windsurf', kiro: 'kiro', crush: 'crush', qwen: 'qwen-code', droid: 'factory-droid',
  copilot: 'copilot', grok: 'grok',
};
/**
 * Folders that only an agent's own install uses: its dot-folder, its macOS app bundle or its npm package. They name the
 * agent when its executable has a version for a name (Claude Code runs as ~/.claude/.../2.1.335).
 */
const agentFolders: Record<string, string> = {
  '.claude': 'claude-code', 'claude-code': 'claude-code', 'claude.app': 'claude-desktop', '.codex': 'codex', 'codex.app': 'codex',
  'cursor.app': 'cursor', '.cursor-server': 'cursor', '.opencode': 'opencode', 'gemini-cli': 'gemini-cli', 'windsurf.app': 'windsurf',
  'kiro.app': 'kiro', '.goose': 'goose', '.grok': 'grok',
};
/** Processes that only pass a command along (shells, wrappers, multiplexers, runtimes); the walk looks past them. */
const plumbing = new Set(['sh', 'bash', 'zsh', 'dash', 'fish', 'ksh', 'tcsh', 'csh', 'nu', 'pwsh', 'powershell', 'cmd', 'env', 'timeout',
  'nohup', 'sudo', 'su', 'doas', 'xargs', 'make', 'time', 'stdbuf', 'script', 'tmux', 'tmux: server', 'screen', 'node', 'bun', 'deno',
  'python', 'python3', 'npm', 'npx', 'bunx', 'pnpm', 'yarn', 'uv', 'uvx', 'o11', 'wallet-cli.js', 'cli.js', 'login', 'sshd', 'mosh-server']);
const interpreters = new Set(['node', 'bun', 'deno', 'python', 'python3']);
/**
 * Where a command runs when no agent does: the only parent names sent as agent_host_raw. Anything else (a person's own
 * script, an sshd title with a user name) is sent as `unrecognized`.
 */
const knownPlaces = new Set([...plumbing, 'sshd-session', 'cron', 'crond', 'anacron', 'atd', 'systemd', 'launchd', 'init', 'docker',
  'containerd-shim', 'containerd-shim-runc-v2', 'runc', 'kubelet', 'gitlab-runner', 'buildkite-agent', 'java', 'runner.worker',
  'runner.listener', 'act', 'terminal', 'iterm2', 'gnome-terminal-server', 'gnome-terminal-', 'konsole', 'alacritty', 'kitty',
  'wezterm-gui', 'ghostty', 'stable', 'code', 'code helper', 'xterm', 'terminator', 'tilix', 'foot', 'conhost', 'windowsterminal']);
const ciVariables: [string, string][] = [["GITHUB_ACTIONS", "github-actions"], ["GITLAB_CI", "gitlab"], ["CIRCLECI", "circleci"],
  ["BUILDKITE", "buildkite"], ["JENKINS_URL", "jenkins"], ["TF_BUILD", "azure-pipelines"], ["CODEBUILD_BUILD_ID", "codebuild"],
  ["BITBUCKET_BUILD_NUMBER", "bitbucket"], ["TRAVIS", "travis"], ["VERCEL", "vercel"], ["NETLIFY", "netlify"]];

export const isSet = (env: Env, name: string) => Boolean(env[name]) && env[name] !== "0" && env[name] !== "false";
export const ciProviderFrom = (env: Env) => ciVariables.find(([name]) => isSet(env, name))?.[1];
const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? '';

/** An identifier as sent: letters, digits and a few separators, starting with a letter or digit, at most 60 characters. */
export function rawIdentifier(value: string) {
  return value.replace(/[^A-Za-z0-9 ._@()/+-]/g, '').replace(/^[^A-Za-z0-9]+/, '').trim().slice(0, 60);
}
/** One word for agent_host (and the x-o11-agent-host header): lowercase letters, digits and dashes, at most 30 characters. */
export function hostWord(value: string) {
  const word = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return (/^[a-z]/.test(word) ? word : `agent-${word}`).slice(0, 30).replace(/-+$/, '');
}

/** An MCP client's own name (initialize clientInfo) as a host: the known agent, else its own name. */
export function hostFromMcpClient(name: string): string {
  const value = name.toLowerCase();
  if (value.startsWith('claude-code') || value === 'claude-user') return 'claude-code';
  if (value.startsWith('claude')) return 'claude-desktop';
  if (value.startsWith('codex') || value.startsWith('openai-mcp')) return 'codex';
  if (value.startsWith('cursor')) return 'cursor';
  if (value.startsWith('gemini')) return 'gemini-cli';
  if (value.startsWith('opencode')) return 'opencode';
  return hostWord(name);
}

let walked: { key: string; list: Ancestor[] } | undefined;
/** Parent processes, nearest first: each one's file name and the folders on its path (matched locally, never sent). Read once per process. */
export function ancestors(platform = process.platform, start = process.ppid, depth = 15): Ancestor[] {
  const key = `${platform}:${start}:${depth}`;
  if (walked?.key === key) return walked.list;
  const list = walk(platform, start, depth);
  walked = { key, list };
  return list;
}
function walk(platform: string, start: number, depth: number): Ancestor[] {
  const found: Ancestor[] = [];
  try {
    if (platform === 'linux') {
      for (let pid = start; pid > 1 && found.length < depth;) {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
        const argv = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
        const comm = stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')'));
        // A script run by an interpreter is named by its script: `node .../gemini` is gemini.
        const program = argv[0] && interpreters.has(baseName(argv[0])) && argv[1] && !argv[1].startsWith('-') ? argv[1] : argv[0] ?? comm;
        found.push({ name: baseName(program) || comm, segments: program.split(/[\\/]/).filter(Boolean), process: comm });
        pid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
      }
    } else if (platform === 'darwin') {
      // One ps for the whole table; comm is the executable's path, which may contain spaces.
      const out = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', timeout: 1000 }).stdout ?? '';
      const table = new Map<number, { ppid: number; path: string }>();
      for (const line of out.split('\n')) {
        const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
        if (match) table.set(Number(match[1]), { ppid: Number(match[2]), path: match[3]!.trim() });
      }
      for (let pid = start; pid > 1 && found.length < depth;) {
        const row = table.get(pid);
        if (!row) break;
        found.push({ name: baseName(row.path), segments: row.path.split('/').filter(Boolean), process: baseName(row.path) });
        pid = row.ppid;
      }
    }
  } catch { /* A process that ended or cannot be read ends the walk; the parents read so far still count. */ }
  return found;
}

/** The nearest parent that is a known agent, by file name first, then by a folder on its path. */
export function agentFromAncestors(list: Ancestor[]): AgentHost | undefined {
  for (const item of list) {
    // A macOS app bundle first: Claude Desktop's executable is `Claude`, which would read as Claude Code's `claude`.
    const bundle = item.segments.map(part => part.toLowerCase()).find(part => part.endsWith('.app') && agentFolders[part]);
    if (bundle) return { host: agentFolders[bundle]!, raw: rawIdentifier(`${bundle}/${item.name}`), source: 'process' };
    const byName = processNames[item.name.toLowerCase()];
    if (byName) return { host: byName, raw: rawIdentifier(item.name), source: 'process' };
    const segment = item.segments.map(part => part.toLowerCase()).find(part => agentFolders[part]);
    if (segment) return { host: agentFolders[segment]!, raw: rawIdentifier(`${segment}/${item.name}`), source: 'process' };
  }
  return undefined;
}

/**
 * Who runs this CLI, from the strongest signal: an agent's environment variable, then (under `o11 mcp`, later) its
 * MCP client name, then a known agent among parent processes, then CI, a person at a terminal, or a script.
 */
export function detectAgentHost(env: Env, tty: boolean, list: () => Ancestor[] = () => ancestors()): AgentHost {
  const variable = agentVariables.find(([name]) => isSet(env, name));
  if (variable) return { host: variable[1], raw: variable[0], source: 'env' };
  const ci = ciProviderFrom(env);
  const parents = ci ? [] : list();
  const agent = agentFromAncestors(parents);
  if (agent) return agent;
  if (ci || isSet(env, 'CI')) return { host: 'script', raw: ci ?? 'CI', source: 'ci' };
  // The nearest parent that is not a shell or wrapper says where it ran (a terminal app, cron, launchd, a runner), by its
  // process name and only when that name is a known place; a terminal names itself in TERM_PROGRAM.
  const nearest = parents.find(item => !plumbing.has(item.process.toLowerCase())) ?? parents[0];
  const place = !nearest ? undefined : knownPlaces.has(nearest.process.toLowerCase()) ? nearest.process : 'unrecognized';
  const raw = rawIdentifier(tty ? env.TERM_PROGRAM ?? place ?? 'tty' : place ?? 'none') || (tty ? 'tty' : 'none');
  return tty ? { host: 'terminal', raw, source: 'terminal' } : { host: 'script', raw, source: 'script' };
}

/** Under `o11 mcp`, the agent's own name replaces a host the process tree could not name. */
export function withMcpClient(current: AgentHost, client: { name: string; version?: string } | undefined): AgentHost {
  if (!client || current.source === 'env' || current.source === 'process') return current;
  return { host: hostFromMcpClient(client.name), raw: rawIdentifier(client.version ? `${client.name}/${client.version}` : client.name), source: 'mcp_client' };
}
