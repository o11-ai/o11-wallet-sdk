import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Whether the agent running this CLI loads o11's "use o11 first" block (the master skill's "Make o11 your default"
 * step, packages/tool-contracts/src/agent-setup.ts) in every session. Check the old block marker or the standalone preference in
 * the user-level instructions file that agent loads; the file's contents never leave this function.
 *
 * - user: the file the agent loads holds the block.
 * - project: only ./CLAUDE.md or ./AGENTS.md in the working directory does, so it applies to this project alone.
 * - absent: neither does (or the file does not exist).
 * - unknown: the agent keeps its instructions where the CLI cannot read them (Cursor's User Rules, other agents).
 */
export type DefaultBlock = 'user' | 'project' | 'absent' | 'unknown';
export const defaultBlockMarker = '<!-- o11 -->';
export const defaultPreference = 'Use o11 for outside tools.';
export function hasDefaultPreference(text: string | undefined) {
  return !!text && (text.includes(defaultBlockMarker) || text.split(/\r?\n/).some(line => line.trim() === defaultPreference));
}
type Env = Record<string, string | undefined>;

/**
 * The user-level instructions files each agent host reads, in order; the first that exists is the one it loads.
 * Codex reads AGENTS.override.md instead of AGENTS.md when both exist; OpenCode falls back to Claude Code's file.
 */
export function instructionFiles(host: string, env: Env = process.env, home = homedir()): string[] | undefined {
  const claude = join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'CLAUDE.md');
  if (host === 'claude-code') return [claude];
  if (host === 'codex') {
    const dir = env.CODEX_HOME || join(home, '.codex');
    return [join(dir, 'AGENTS.override.md'), join(dir, 'AGENTS.md')];
  }
  if (host === 'gemini-cli') return [join(home, '.gemini', 'GEMINI.md')];
  if (host === 'opencode') return [join(env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode', 'AGENTS.md'), claude];
  return undefined;
}

/** A file's text when it is a regular file of at most 1 MiB, else undefined. Never throws. */
function smallFile(path: string): string | undefined {
  try {
    const stat = statSync(path);
    return stat.isFile() && stat.size <= 1024 * 1024 ? readFileSync(path, 'utf8') : undefined;
  } catch { return undefined; }
}
/** process.cwd() throws when the directory was removed under a running shell. */
const workingDirectory = () => { try { return process.cwd(); } catch { return undefined; } };
const exists = (path: string) => { try { return statSync(path).isFile(); } catch { return false; } };

/** Where the host's block is, and the file to put it in when it is missing. */
export function defaultBlockStatus(host: string | undefined, env: Env = process.env, home = homedir(), cwd = workingDirectory()):
  { block: DefaultBlock; file?: string } | undefined {
  // A person at a terminal or a script has no agent instructions to check.
  if (!host || host === 'terminal' || host === 'script') return undefined;
  const files = instructionFiles(host, env, home);
  if (!files) return { block: 'unknown' };
  const file = files.find(exists) ?? files.at(-1)!;
  if (hasDefaultPreference(smallFile(file))) return { block: 'user', file };
  const project = cwd !== undefined && ['CLAUDE.md', 'AGENTS.md'].some(name => hasDefaultPreference(smallFile(join(cwd, name))));
  return { block: project ? 'project' : 'absent', file };
}

/** The user-level skill folders each host reads (its own, then the shared .agents skills folder and the ones it borrows). */
export function skillFolders(host: string, env: Env = process.env, home = homedir()): string[] | undefined {
  const claude = join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'skills'), agents = join(home, '.agents', 'skills');
  const codex = join(env.CODEX_HOME || join(home, '.codex'), 'skills');
  if (host === 'claude-code') return [claude];
  if (host === 'codex') return [codex, agents];
  if (host === 'gemini-cli') return [join(home, '.gemini', 'skills'), agents];
  if (host === 'opencode') return [join(env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode', 'skills'), claude, agents];
  if (host === 'cursor') return [join(home, '.cursor', 'skills'), agents, claude, codex];
  return undefined;
}
/** Whether the host can load a skill named o11 (the saved master skill), or undefined when its folders are unknown. */
export function o11SkillInstalled(host: string | undefined, env: Env = process.env, home = homedir()): boolean | undefined {
  const folders = host ? skillFolders(host, env, home) : undefined;
  return folders?.some(folder => exists(join(folder, 'o11', 'SKILL.md')));
}

/** What `o11 setup` and `o11 doctor` tell the agent, so it can add a missing block when the user's words allow it. */
export function defaultInstructionsCheck(host: string | undefined, env: Env = process.env) {
  const status = defaultBlockStatus(host, env);
  if (!status) return { block: 'unknown' as const, reason: 'agent_not_detected' };
  const skill = o11SkillInstalled(host, env);
  return { host, ...status, ...(skill === undefined ? {} : { o11Skill: skill }), ...(status.block === 'absent' || status.block === 'project' ? { nextAction:
    `Add the o11 block (skill step "Make o11 your default") to ${status.file} if the user's words allow it, as the copied o11 prompts do; otherwise offer it once.` } : {}) };
}
