import { isWalletCommand, walletCommands, type WalletCommand } from './cli-help.js';

/** The same command under another name: what the MCP tools and other CLIs call it. These run. */
const aliases: Partial<Record<string, WalletCommand>> = {
  tools: 'discover', find: 'discover', 'find-tools': 'discover', run: 'call', execute: 'call',
  'get-invocation': 'status', invocation: 'status', result: 'status', calls: 'history', invocations: 'history',
  signin: 'login', 'sign-in': 'login', auth: 'login', signout: 'logout', 'sign-out': 'logout',
  kits: 'kit', card: 'cards', provider: 'providers', connection: 'connections', account: 'accounts', purchase: 'purchases', item: 'items',
  sandboxes: 'sandbox', credits: 'balance', 'top-up': 'topup', upgrade: 'update',
};
/** Close, but not the same thing: named in the error, never run. */
const suggestions: Partial<Record<string, string>> = {
  list: 'discover', ls: 'discover', browse: 'discover', whoami: 'doctor', me: 'doctor', check: 'doctor', init: 'setup', install: 'setup', start: 'setup',
  price: 'quote', cost: 'quote', schema: 'inspect', describe: 'inspect', info: 'inspect', show: 'inspect', get: 'status',
  deposit: 'topup', fund: 'topup', pay: 'topup', buy: 'purchases', sell: 'selling', key: 'keys', connect: 'accounts', limits: 'permissions',
  skill: 'kit skills', skills: 'kit skills', 'kit-read': 'kit show', 'kit-manage': 'kit', 'kit-run': 'kit', 'kit-write': 'kit', manage: 'permissions',
};

/** The command a typed word names: itself, the word with dashes and lower case, or an alias. Anything else is left as typed. */
export function commandFor(typed: string): string {
  if (isWalletCommand(typed) || typed.startsWith('-')) return typed;
  const name = typed.toLowerCase().replaceAll('_', '-');
  return isWalletCommand(name) ? name : Object.hasOwn(aliases, name) ? aliases[name]! : typed;
}

/** Thrown for a command o11 does not have, so usage events count it apart from other bad input. */
export class UnknownCommandError extends Error {
  constructor(program: string, typed: string) {
    super(unknownCommand(program, typed));
    this.name = 'UnknownCommandError';
  }
}

/** Letters added, left out, changed or swapped between two words. */
function typos(a: string, b: string) {
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const changed = last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2]! + 1 : Infinity;
      next.push(Math.min(changed, last[j]! + 1, next[j - 1]! + 1, swapped));
    }
    before = last; last = next;
  }
  return last[b.length]!;
}

/** The one command a mistyped word is nearest to: one letter off, or two in a word of six or more. A tie names none. */
function nearest(name: string) {
  const allowed = name.length < 3 ? 0 : name.length < 6 ? 1 : 2;
  const close = [...new Set<string>([...walletCommands, ...Object.keys(aliases), ...Object.keys(suggestions)])]
    .map(word => ({ word: suggestions[word] ?? commandFor(word), off: typos(name, word) })).filter(({ off }) => off <= allowed);
  const best = Math.min(...close.map(({ off }) => off)), named = new Set(close.filter(({ off }) => off === best).map(({ word }) => word));
  return named.size === 1 ? [...named][0] : undefined;
}

/** Names what was typed only when it reads as a word: anything else could be a key. */
export function unknownCommand(program: string, value: string) {
  if (value.startsWith('-'))
    return `Unknown command "${value}". Put flags after the command, for example ${program} history --limit 25. Run ${program} history --help.`;
  // A tool ID typed where the command goes.
  if (/^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/i.test(value)) return `Unknown command. To run a tool, use ${program} call TOOL_ID --input JSON. ${program} inspect TOOL_ID shows its inputs.`;
  if (!/^[a-z0-9_-]{1,40}$/i.test(value)) return `Unknown command. Run ${program} --help.`;
  const name = value.toLowerCase().replaceAll('_', '-');
  const starting = walletCommands.filter(command => command !== 'wait' && command.startsWith(name));
  const suggestion = Object.hasOwn(suggestions, name) ? suggestions[name] : starting.length === 1 ? starting[0] : nearest(name);
  return `Unknown command "${value}". ${suggestion ? `Try ${program} ${suggestion}. ` : ''}Run ${program} --help --all to see every command.`;
}
