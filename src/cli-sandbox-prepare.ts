import type { SandboxInput, SandboxResult } from './contracts/sandboxes.js';

/**
 * `o11 sandbox create` and `get-or-create` prepare each sandbox (sandbox-prepare.ts) unless --no-prepare is given.
 * A prepared E2B sandbox starts from E2B's desktop template when no template or source is named, so it has a
 * desktop and Chrome like a Boat sandbox; --template base (or --no-prepare) keeps the bare image.
 */
type SandboxClient = { sandbox(input: SandboxInput): Promise<SandboxResult> };
const notRunning = new Set(['stopped', 'failed', 'deleted', 'paused', 'archived']);

/** The calling agent runs commands from here. No credential probes, login transfer or guest bootstrap. */
export function shellOnlyArguments(args: string[]) {
  const end = args.includes('--') ? args.indexOf('--') : args.length;
  const own = args.slice(0, end);
  const switches = own.filter(word => word === '--shell-only' || word.startsWith('--shell-only='));
  if (!switches.length) return;
  if (switches.length !== 1 || switches[0] !== '--shell-only' || !['create', 'get-or-create'].includes(own[0] ?? ''))
    throw new Error('Use --shell-only once, without a value, with create or get-or-create');
  if (own.some(word => /^--(?:prepare|sign-in-later|login|agents?|claude-version|codex-version|[a-z-]+-(?:key|token)-file|approve|renew|code)(?:=|$)/.test(word)))
    throw new Error('Use --shell-only without preparation, agent or login options');
  return own.filter(word => word !== '--shell-only' && word !== '--no-prepare').concat(args.slice(end));
}

export function prepareArguments(args: string[]) {
  const end = args.includes('--') ? args.indexOf('--') : args.length;
  const own = args.slice(0, end);
  return {
    prepare: !own.includes('--no-prepare'),
    args: [...own.filter(word => word !== '--no-prepare' && word !== '--prepare'), ...args.slice(end)],
    defaults(input: SandboxInput) {
      // A connection without --provider may be another provider's account; only an explicit or default E2B create changes.
      const e2b = input.provider === 'e2b' || !input.provider && !input.connectionId;
      if (e2b && input.params.template === undefined && input.params.from === undefined) input.params.template = 'desktop';
    },
  };
}

/** Prepares the sandbox a create just returned, when it is up and the caller waited for it. */
export async function prepareCreated(client: SandboxClient, input: SandboxInput, output: SandboxResult, origin: string) {
  const sandbox = output.sandbox;
  if (!sandbox || output.status === 'failed' || input.params.detached === true || input.params.allowInternetAccess === false || notRunning.has(sandbox.state)) return undefined;
  return (await import('./sandbox-prepare.js')).prepareSandbox(client, sandbox.id, origin);
}
