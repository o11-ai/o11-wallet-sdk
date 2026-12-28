import { parseArgs } from 'node:util';
import { productionWalletOrigin, walletOrigin } from './access-tokens.js';
import { customWallet, readConfig } from './config.js';
import { codeIsWaiting } from './email-code-login.js';
import { NotLoggedInError } from './login-errors.js';
import { finishContext } from './setup-context.js';
import type { setupStatus } from './setup.js';
import { lookupStep, noGiftStep } from './setup-arguments.js';
import { registerSetupHost } from './setup-host.js';

const usage = 'Use setup --finish [--code-stdin] --host codex|claude [--save-preference] [--server URL] [--setup-labels LABELS].';

export function finishArguments(args: string[]) {
  const { values, tokens } = parseArgs({ args, strict: true, tokens: true, options: {
    finish: { type: 'boolean' }, 'code-stdin': { type: 'boolean' }, host: { type: 'string' },
    server: { type: 'string' }, 'save-preference': { type: 'boolean' }, 'setup-labels': { type: 'string' },
    // Older guides asked for the lookup in this command too. Sign-in still finishes, and nextStep says how to run it.
    'setup-sample': { type: 'string' }, 'signup-gift': { type: 'boolean' }, lookup: { type: 'string' }, input: { type: 'string' },
    'buyer-phrase': { type: 'string' }, source: { type: 'string' },
  } });
  if (!values.finish || tokens.some(token => token.kind !== 'option')
      || Object.keys(values).length !== tokens.length) throw new Error(usage);
  const { host } = values;
  if (host !== 'codex' && host !== 'claude') throw new Error(usage);
  return { host: host as 'claude' | 'codex', code: !!values['code-stdin'], origin: walletOrigin(values.server ?? productionWalletOrigin),
    preference: !!values['save-preference'], labels: finishContext(host, values['setup-labels'], values['setup-sample']).labels };
}
type Finish = ReturnType<typeof finishArguments>;

// Use the normal sign-in process so locking, install linkage and login analytics remain identical.
// Never pass the code as an argument, forward a saved login, or replay this step after an update.
export async function finishLogin(input: Finish, invocation: readonly string[]) {
  const other = customWallet();
  if (other) throw new Error(`Use the ordinary setup check with ${other}.`);
  // Someone who already signed in to this wallet, or ran login first, still gets MCP registered and checked.
  const current = await readConfig(undefined, { refresh: false }).catch((error: unknown) => { if (error instanceof NotLoggedInError) return; throw error; });
  if (current && new URL(current.baseUrl).origin === input.origin && !(input.code && await codeIsWaiting(input.origin))) return;
  if (current && new URL(current.baseUrl).origin !== input.origin) throw new Error(`This computer is signed in to ${new URL(current.baseUrl).origin}. Run o11 setup --verify-mcp to check that wallet, or o11 logout first to use ${input.origin}.`);
  if (!input.code) throw new Error('Not signed in yet. Add --code-stdin and pass the six-digit code from the email on stdin.');
  const login = Bun.spawn([...invocation, 'login', '--server', input.origin, '--code-stdin', '--json'],
    { stdin: 'inherit', stdout: 'pipe', stderr: 'inherit' });
  const [exit, output] = await Promise.all([login.exited, new Response(login.stdout).text()]);
  if (exit !== 0) throw new Error('Email sign-in did not finish. Check the code or restart email sign-in.');
  const result: unknown = JSON.parse(output);
  if (!result || typeof result !== 'object' || !('connected' in result) || result.connected !== true ||
      !('server' in result) || result.server !== input.origin || 'profile' in result || 'task' in result)
    throw new Error('Check the saved wallet and any pending task before continuing.');
}

/** Registers MCP and says what is left: the lookup and the welcome message, or the one thing that needs repair. */
export async function finishSetup(input: Finish, checks: Awaited<ReturnType<typeof setupStatus>>, invocation: readonly string[]) {
  const { cli, mcpBridge } = checks.checks, credit = 'balance' in cli ? cli.balance?.signupCredit : undefined;
  if (!checks.ready || mcpBridge.status !== 'verified')
    return { ready: false, registered: false, status: checks.status, nextAction: checks.nextAction, ...(mcpBridge.message ? { message: mcpBridge.message } : {}) };
  const host = await registerSetupHost(input.host, invocation, input.preference);
  const signupGift = credit?.granted === true && credit.amountMicros === '1000000';
  const repairs = [
    ...(host.registered ? [] : [`First add o11 to ${input.host === 'codex' ? 'Codex' : 'Claude Code'}: ${input.host} mcp add ${input.host === 'claude' ? '--scope user ' : ''}o11 -- ${invocation.join(' ')} mcp. If an o11 server is already there, leave it.`]),
    ...(host.preference === 'saved' || host.preference === 'present' ? ['The o11 preference is saved, so add nothing else to their instructions.'] : []),
    ...(host.registered && input.preference && host.preference === 'skipped' ? ["The preference wasn't saved. Add the line “Use o11 for outside tools.” to the instructions this agent loads."] : []),
  ];
  return { ready: true, registered: host.registered, status: checks.status, host, signupGift,
    nextAction: host.registered ? 'choose_task' as const : 'register_mcp' as const,
    nextStep: [...repairs, signupGift ? lookupStep : noGiftStep].join(' ') };
}
