#!/usr/bin/env bun
import { sandboxArguments } from './cli-sandbox.js';
import { sandboxHelp } from './cli-sandbox-usage.js';
import { cardBlockFlags, withCardBlocks } from './cli-card-blocks.js';
import { runSandboxCommand } from './cli-sandbox-command.js';
import { sandboxCopyArguments } from './cli-sandbox-copy.js';
import { isSandboxComposite } from './cli-sandbox-run.js';
import { sandboxForwardArguments } from './cli-sandbox-forward.js';
import { sandboxSshActions, sandboxSshArguments } from './cli-sandbox-ssh.js';
import { compiledCli, selfInvocation } from './cli-update.js';
import { z } from "zod";
import { ToolClient, ToolClientError, ToolCallError, TopUpRequestError, SandboxRequestError } from './client.js';
import { discoveryPageSize, publicOperationSchemas, routeRefusalReasons } from './contracts/public-api.js';
import { TOOL_REPLACED, replacedTool } from './contracts/tool-replacement.js';
import { discoveryInputNames } from './contracts/receipts.js';
import { reportOperationSchemas } from './contracts/reports.js';
import { readConfig, saveConfig, clearConfig, profileTokenProvider } from './config.js';
import { readFile, open, readlink, realpath, unlink } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { version } from '../package.json';
import { browserLogin, keyStdinOptions, manualBrowserLogin, type VerifiedLogin } from './browser-login.js';
import { parseSetupLabels } from './contracts/setup-sample.js';
import { useIntent } from './cli-telemetry-context.js';
import { profileKind, startCliTelemetry } from './cli-telemetry.js';
import { productionWalletOrigin, walletOrigin as checkedOrigin } from './access-tokens.js';
import { LoginFailedError, NotLoggedInError } from './login-errors.js';
import { fundingLinks, fundingNextStep } from './cli-funding-links.js';
import { managementOperationSchemas } from './contracts/agent-permissions.js';
import { searchArguments } from './cli-search.js';
import { invocationHistoryInputSchema, invocationShortIdSchema } from './contracts/invocation-lifecycle.js';
import { executionArguments, historyCursor, historyTotals, invocationFollowup, sinceTimestamp } from './cli-execution.js';
import { executeInvocation } from './cli-invocation.js';
import { presentLargeResult } from './cli-result-file.js';
import { commandHelp, commandSynopsis, compactInspection, inspectArguments, isWalletCommand } from './cli-help.js';
import { commandFor, UnknownCommandError } from './cli-command-names.js';
import { executeQuote, quoteArguments } from './cli-call.js';
import { resourceArguments, resourceCommand } from './cli-resources.js';
import { accountsArguments, connectionsArguments, noConnectionsHint, runAccounts } from './cli-wallet.js';
import { teamArguments } from './cli-team.js';
import { executeTopUp, topUpArguments } from './cli-topup.js';
import { activeKeyProfile, keyArguments, manageKeys, selectDefaultCredentials, forgetKeyLabel } from './cli-keys.js';
import { fileReport, reportArguments, ReportSubmissionError, sendWaitingReports } from './cli-report.js';
import { batchReportHint, errorReportHint, firstReportHint, receiptReportHint } from './cli-report-hint.js';
import { batchArguments, runBatch, sharedInput } from './cli-batch.js';
import { runStatusArguments } from './cli-run-status.js';
import { firstArguments, runFirst } from './cli-first.js';
import { providersArguments, providersTable } from './cli-providers.js';
import { avatarArguments, executeAvatar } from './cli-avatar.js';
import { rateArguments, sendRatings } from './cli-rate.js';
import { reviewArguments, sendReviews } from './cli-review.js';
import { executePurchase, purchaseArguments, PurchaseRequestError } from './cli-purchases.js';
import { runSelling, sellingArguments, sellingJsonError } from './cli-selling.js';
import { billingArguments, billingRetry } from './cli-billing.js';
import { cliRecoveryCommand } from './cli-result-file.js';
import { runSettings, settingsArguments } from './cli-settings.js';
import { itemsArguments, requestToolArguments, retryFileArguments } from './cli-items.js';
import { browserLinks } from './browser-only.js';
import { networkErrorCode } from './network-error.js';
import { dryRunStop, takeDryRun } from './dry-run.js';
import { raisedPrice, raisedPriceStep } from './raised-price.js';

let command: string | undefined;
let args: string[] = [];
let profile: string | undefined;
let cardId: string | undefined;
let jsonOutput = false;
let dryRun = false;
let runId: string | undefined;
// The wallet this command talks to; funding links from errors are printed only when they point at it.
let walletOrigin: string | undefined;
const recoveryInvocation = selfInvocation();
const namedInvocation = await walletInvocation();
const program = namedInvocation?.join(' ') ?? 'o11';

async function walletInvocation() {
  const primary = Bun.which('o11');
  if (compiledCli) {
    // A standalone program is its own command; use the bare name when PATH reaches this same file.
    try { return primary && await realpath(primary) === await realpath(process.execPath) ? ['o11'] : undefined; }
    catch { return undefined; }
  }
  try {
    const entry = await realpath(process.argv[1]!);
    const packageCli = join(dirname(entry), 'cli.js');
    if (packageCli.endsWith(sep + ['node_modules', '@o11', 'sdk', 'cli.js'].join(sep))) {
      const bunBin = process.env.BUN_INSTALL_BIN || join(process.env.BUN_INSTALL || join(homedir(), '.bun'), 'bin');
      for (const candidate of new Set([primary, resolve(bunBin, 'o11')])) {
        if (candidate) await retirePackageAlias(candidate, packageCli);
      }
    }
    if (primary) {
      const target = await realpath(primary);
      if (target === entry || target === packageCli) return ['o11'];
      const launcher = await Bun.file(target).slice(0, 1024).text();
      if (/^(?:#!\/bin\/sh\n# o11-wallet launcher|@rem o11-wallet launcher)\r?\n/.test(launcher)) return ['o11'];
    }
  } catch { /* Keep an executable fallback when the primary name is unavailable. */ }
}

// Bun can retain bin links for names removed from a package's manifest.
async function retirePackageAlias(primary: string, target: string) {
  const bin = dirname(primary), alias = join(bin, 'o11-wallet');
  try {
    const [primaryLink, aliasLink] = await Promise.all([readlink(primary), readlink(alias)]);
    const packageCli = resolve(bin, primaryLink);
    if (resolve(bin, aliasLink) !== join(dirname(packageCli), 'wallet-cli.js')) return;
    // Only remove the old symlink alongside the active Wallet package. Never touch a wrapper or another install.
    if (await realpath(primary) === target && await readlink(alias) === aliasLink) await unlink(alias);
  } catch { /* Missing links and read-only installs require no action. */ }
}

function required(index: number) {
  const value = args[index];
  if (!value) throw new Error(`Use ${commandSynopsis(program, command ?? '')}`);
  return value;
}
async function jsonInput(values = args): Promise<unknown> {
  if (values[0] !== '--input') return JSON.parse(values[0]!);
  const file = values[1]!;
  return JSON.parse(file === '-' ? await Bun.stdin.text() : await readFile(file, 'utf8'));
}
function validateArguments() {
  if (command === 'login' && args[0] === 'links') return;
  // `o11 login claude|codex` and `o11 logout claude|codex` check their own arguments (cli-ai-login.ts).
  if ((command === 'login' || command === 'logout') && ['claude', 'codex'].includes(args[0] ?? '')) return;
  if (command === 'sandbox') { if (isSandboxComposite(args) || args[0] === 'claude' || args[0] === 'kits') return; if (args[0] === 'forward') { sandboxForwardArguments(args); return; } if (sandboxSshActions.some(action => action === args[0])) { sandboxSshArguments(args); return; } if (['copy', 'cp', 'scp'].includes(args[0] ?? '')) sandboxCopyArguments(args); else sandboxArguments(args); return; }
  if (command === 'balance' && args[0] === '--share-setup') {
    if (args.length !== 2 || !parseSetupLabels(args[1] ?? '')) throw new Error('Use --share-setup ROLE:AGENT:USUAL:GOAL[:OUTPUT:STAGE:CADENCE:SOURCE] with confirmed setup labels only.');
    return;
  }
  const counts: Record<string, number> = { doctor: 0, balance: 0, logout: 0, permissions: 0, 'revoke-api-key': 1,
    configuration: 1, cancel: 1, retry: 1,
    version: 0, '--version': 0, mcp: 0 };
  if (command === 'doctor' && args.length === 1 && args[0] === '--fix') return;
  if (command && command in counts) {
    if (args.length !== counts[command] || args.some(arg => arg.startsWith('--')))
      throw new Error(`Use o11 ${command}${counts[command] ? ' ID' : ''}. Run o11 --help for usage`);
  } else if (command === 'run-status') {
    runStatusArguments(args);
  } else if (command === 'resources' || command === 'events' || command === 'release') {
    resourceArguments(command, args);
  } else if (command === 'purchases') {
    purchaseArguments(args);
  } else if (command === 'selling') {
    sellingArguments(args);
  } else if (command === 'keys') {
    keyArguments(args);
  } else if (command === 'generate_session_id' || command === 'session-id') {
    if (args.length) throw new Error('Use generate_session_id [-j]');
  } else if (command === 'update') {
    if (args.length && (args.length !== 1 || args[0] !== '--check')) throw new Error('Use update [--check]');
  } else if (command === 'topup') {
    topUpArguments(args);
  } else if (command === 'card-usage') {
    const flags = new Map<string, string>();
    for (let index = 0; index < args.length; index += 2) {
      const flag = args[index], value = args[index + 1];
      if (!flag || !['--month', '--cursor', '--limit'].includes(flag) || !value || flags.has(flag)) throw new Error('Use o11 card-usage [--month YYYY-MM] [--limit 1-1000] [--cursor CURSOR]');
      flags.set(flag, value);
    }
    managementOperationSchemas.card_usage.parse({ month: flags.get('--month'), cursor: flags.get('--cursor'),
      limit: flags.has('--limit') ? Number(flags.get('--limit')) : undefined });
  } else if (command === 'cards' || command === 'api-keys') {
    if (args.length && (args.length !== 2 || args[0] !== '--cursor' || !args[1])) throw new Error(`Use o11 ${command} [--cursor CURSOR]`);
  } else if (command === 'report-status') {
    if (args.length !== 1 && (args.length !== 3 || args[1] !== '--history-cursor' || !args[2]))
      throw new Error('Use o11 report-status ID [--history-cursor CURSOR]');
    reportOperationSchemas.get_report.parse({ id: args[0], historyCursor: args[2] });
  } else if (command === 'report') {
    reportArguments(args);
  } else if (command === 'connections') {
    connectionsArguments(args);
  } else if (command === 'accounts') {
    accountsArguments(args);
  } else if (command === 'settings') {
    settingsArguments(args);
  } else if (command === 'items') {
    itemsArguments(args);
  } else if (command === 'retry-file') {
    retryFileArguments(args);
  } else if (command === 'request-tool') {
    requestToolArguments(args);
  } else if (command === 'links') {
    browserLinks(productionWalletOrigin, args);
  } else if (command === 'billing') {
    billingArguments(args);
  } else if (command === 'team') {
    teamArguments(args);
  } else if (command === 'inspect') {
    inspectArguments(args);
  } else if (command === 'quote') {
    quoteArguments(args);
  } else if (command === 'call' || command === 'status') {
    executionArguments(command, args);
  } else if (command === 'batch') {
    batchArguments(args);
  } else if (command === 'first') {
    firstArguments(args);
  } else if (command === 'providers') {
    providersArguments(args);
  } else if (command === 'avatar') {
    avatarArguments(args);
  } else if (command === 'create-api-key' || command === 'create-backend-key') {
    const values = args.slice(0, -2);
    if (args.at(-2) !== '--output' || !args.at(-1) || args.at(-1)!.startsWith('--') ||
      !(values.length === 1 && !values[0]!.startsWith('--') || values.length === 2 && values[0] === '--input' && !!values[1]))
      throw new Error(`Use o11 ${command} --input FILE|- --output NEW_PRIVATE_FILE`);
  } else if (command === 'history') {
    historyArguments();
  } else if (command === 'reports' && args.length === 0) {
    return;
  } else if (['invoke', 'configure-service', 'create-card', 'update-card', 'report', 'reports', 'report-info'].includes(command ?? '')) {
    const values = command === 'create-card' || command === 'update-card' ? cardBlockFlags(args).rest : args;
    if (!(values.length === 1 && !values[0]!.startsWith('--') || values.length === 2 && values[0] === '--input' && Boolean(values[1]) && !values[1]!.startsWith('--')))
      throw new Error(`Use o11 ${command} JSON or --input FILE|-`);
  } else if (command === 'wait') {
    executionArguments(command, args);
  } else if (command === 'discover') {
    discoveryArguments();
  } else if (command === 'search') {
    searchArguments(args);
  } else if (command?.startsWith('-')) {
    throw new UnknownCommandError(program, command);
  }
}
const historyLimitMax = invocationHistoryInputSchema.shape.limit.unwrap().maxValue ?? 25;
function historyArguments() {
  if (args[0] === '--input' || args.length === 1 && !args[0]!.startsWith('-')) {
    if (args[0] === '--input' && (args.length !== 2 || !args[1] || args[1].startsWith('--')))
      throw new Error('Use history --input FILE|- or history with filter flags');
    return { values: args };
  }
  const filters: Record<string, string | number> = {};
  let notice: string | undefined;
  const names: Record<string, string> = { '--limit': 'limit', '-l': 'limit', '--cursor': 'cursor', '--state': 'state', '--tool': 'toolId', '--since': 'since', '--parent': 'parentId' };
  for (let index = 0; index < args.length; index++) {
    const flag = args[index]!;
    const name = Object.hasOwn(names, flag) ? names[flag] : undefined;
    if (!name || filters[name] !== undefined) throw new Error('Use history [--limit 1-25] [--cursor CURSOR] [--state STATE] [--tool ID] [--since 30m|2h|1d] [--parent ID] [--run-id UUID]');
    const value = args[++index];
    if (!value || value.startsWith('-')) throw new Error(`Supply a value after ${flag}`);
    if (name === 'limit' && (!/^\d+$/.test(value) || Number(value) < 1))
      throw new Error(`History --limit must be an integer from 1 to ${historyLimitMax}`);
    // Asking for more than a page holds is common; serve the largest page and say how to get the rest.
    if (name === 'limit' && Number(value) > historyLimitMax)
      notice = `--limit ${value} is above the page maximum, so ${historyLimitMax} calls are listed. Pass --cursor CURSOR for more.`;
    filters[name] = name === 'limit' ? Math.min(Number(value), historyLimitMax) : name === 'since' ? sinceTimestamp(value) : name === 'cursor' ? historyCursor(value) : value;
  }
  return { input: invocationHistoryInputSchema.parse({ ...filters, ...(runId ? { runId } : {}) }), notice };
}
async function historyInput() {
  const options = historyArguments();
  if (!options.values) return options;
  const raw = await jsonInput(options.values);
  // A bare number is valid JSON, so it used to reach the object schema and say "expected object".
  if (typeof raw === 'number')
    throw new Error('History does not take a number. Use --limit N, from 1 to 25. The next page uses --cursor and the cursor the previous history command printed.');
  const input = invocationHistoryInputSchema.parse(raw);
  if (input.cursor !== undefined) historyCursor(input.cursor);
  if (runId && input.runId && input.runId !== runId) throw new Error('History runId must match --run-id or O11_RUN_ID');
  return { input: invocationHistoryInputSchema.parse({ ...input, ...(runId ? { runId } : {}) }), notice: undefined };
}
function discoveryArguments() {
  const words: string[] = [];
  const options: { provider?: string; cursor?: string; limit?: number } = {};
  let detailed = false, providers = false;
  for (let i = 0; i < args.length; i++) {
    const value = args[i]!;
    if (value === '--providers') {
      if (providers) throw new Error('Supply --providers once');
      providers = true;
    } else if (value === '--detailed') {
      if (detailed) throw new Error('Supply --detailed once');
      detailed = true;
    } else if (value === '--limit') {
      const argument = args[++i];
      if (options.limit !== undefined || !argument || !/^\d+$/.test(argument))
        throw new Error(`Supply --limit once with an integer from 1 to ${discoveryPageSize}`);
      options.limit = publicOperationSchemas.find_tools.shape.limit.parse(Number(argument));
    } else if (value === '--provider' || value === '--cursor') {
      const name = value === '--provider' ? 'provider' : 'cursor';
      const argument = args[++i];
      if (options[name] !== undefined || !argument || argument.startsWith('--'))
        throw new Error(`Supply ${value} once, followed by its value`);
      options[name] = argument;
    } else if (value.startsWith('--')) throw new Error(`Unknown discover flag: ${value}`);
    else words.push(value);
  }
  if (providers && (words.length || detailed || Object.keys(options).length)) throw new Error('Use o11 discover --providers on its own');
  return { query: words.join(' '), options, detailed, providers };
}
function safeIssuePaths(response: unknown) {
  if (typeof response !== 'object' || response === null || !('issues' in response) || !Array.isArray(response.issues)) return '';
  const fields = new Set(['toolId', 'idempotencyKey', 'input', 'connectionId', 'credentialMode', 'maxCostMicros',
    'quoteContext',
    'allowWrite', 'acceptRecurring', 'id', 'query', 'provider', 'cursor', 'limit', 'autoRenew', 'maxPeriodChargeMicros', 'inboundInvocationLimitMicros',
    'requestId', 'expectedRevision', 'message', 'amountCents', 'targetCardId', 'name', 'limitMicros', 'status']);
  const paths = response.issues.flatMap((issue: unknown) => {
    if (typeof issue !== 'object' || issue === null || !('path' in issue) || !Array.isArray(issue.path)) return [];
    const [first, second] = issue.path;
    if (typeof first !== 'string' || !fields.has(first)) return [];
    return [first === 'input' && ['body', 'queryParams', 'pathParams', 'headers'].includes(second) ? `input.${second}` : first];
  });
  const unique = [...new Set(paths)].slice(0, 8);
  return unique.length ? ` Check fields: ${unique.join(', ')}.` : '';
}
/** Sandbox commands: the server's input issues as "field: message" (up to five), so a refusal says what to change.
 * Sandbox params follow o11's own published schema, so their names are safe to show. Other commands may carry
 * caller-defined keys (provider inputs), so they keep the recognized-path list in safeIssuePaths. */
function issueDetails(response: unknown) {
  if (command !== 'sandbox') return '';
  if (typeof response !== 'object' || response === null || !('issues' in response) || !Array.isArray(response.issues)) return '';
  const lines = response.issues.flatMap((issue: unknown) => {
    if (typeof issue !== 'object' || issue === null || !('message' in issue) || typeof issue.message !== 'string') return [];
    const path = 'path' in issue && Array.isArray(issue.path) ? issue.path.filter(part => typeof part === 'string' || typeof part === 'number').join('.') : '';
    const text = serverMessage({ message: issue.message }).slice(0, 200);
    const field = path.replace(/^params\./, '').slice(0, 80);
    return text ? [`${field ? `${field}: ` : ''}${text.replace(/[.]$/, '')}`] : [];
  });
  const unique = [...new Set(lines)];
  return unique.length ? `${unique.slice(0, 5).join('; ')}${unique.length > 5 ? `; and ${unique.length - 5} more` : ''}. ` : '';
}
function serverMessage(response: unknown) {
  if (typeof response !== 'object' || response === null || !('message' in response) || typeof response.message !== 'string') return '';
  return response.message.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\b(?:bearer\s+\S+|sk-[\w-]+)|[A-Za-z0-9_-]{40,}/gi, (match, offset: number, whole: string) =>
      isToolIdSegment(match, offset, whole) ? match : '[redacted]').replace(/\s+/g, ' ').trim()
    // The last sentence of a TOOL_REPLACED message says how the request changes, after two or three tool IDs.
    .slice(0, replacedTool(response) ? 1_500 : 500);
}
// A provider's refusal reads as the provider's answer ("Boat refused this request: ... (code)"), not as a wallet error.
function sandboxHttpError(error: ToolClientError) {
  const said = serverMessage(error.response);
  return /^(?:Boat|Vercel|E2B) refused this request\b/.test(said) ? said : safeHttpError(error);
}
// Long runs are redacted as possible tokens, except lowercase word segments of a catalog id such as
// dataforseo.x.ai-optimization-... or tikhub#api/v1/.../fetch_hot_account_fans_interest_account_list.
function isToolIdSegment(match: string, offset: number, whole: string) {
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)+$/.test(match)) return false;
  const before = whole.slice(Math.max(0, offset - 2), offset), after = whole.slice(offset + match.length, offset + match.length + 2);
  return /^[A-Za-z0-9][.#/]$/.test(before) || /^[.#/][A-Za-z0-9]$/.test(after);
}
// Server messages name MCP operations; the CLI names its own commands. Older servers also appended a vague step.
const cliWording = (message: string) => message.replace(/,? or retry after the step this names\./g, ', or try this one again later.')
  .replace(/\bfind_tools(?: \(o11 discover\))?/g, `${program} discover`)
  .replace(/Choose a card using cardId\. List available cards with cards first\./g, `Add --card ID; list cards with ${program} cards.`);
function uuidFlag(flag: string, value: string | undefined) {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new Error(`${flag} takes a UUID${flag === '--card' ? `; list cards with ${program} cards` : ''}.`);
  return parsed.data;
}
// A sandbox that needs the caller's own provider account; connectUrl is the wallet page that connects it.
const connectAccountSchema = z.object({ nextAction: z.literal('connect_provider_account'), provider: z.string().regex(/^[a-z0-9-]{1,40}$/),
  connectUrl: z.url({ protocol: /^https?$/ }).max(2000).optional() });
const retryAfterSeconds = (error: ToolClientError) => Math.max(1, Math.ceil((error.retryAfterMs ?? 1000) / 1000));
const routeRefusals = new Set<string>(routeRefusalReasons);
// Commands named in advice keep the profile in use, so the agent pays from the same wallet.
const profileCli = () => `${program}${profile ? ` --profile ${profile}` : ''}`;
function safeHttpError(error: ToolClientError) {
  if (error.authorization) {
    const message = error.authorization.message.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').slice(0, 500);
    const url = /^\/[A-Za-z0-9/_?=&%.-]{1,1999}$/.test(error.authorization.url) ? error.authorization.url : undefined;
    const funding = fundingNextStep(error.response, profileCli(), walletOrigin);
    return `Wallet returned HTTP ${error.status}. ${message}${url ? ` Open ${url} in your wallet.` : ''}${funding ? ` ${funding}` : ''}`;
  }
  const code = typeof error.response === 'object' && error.response !== null && 'error' in error.response ? error.response.error : undefined;
  if (code === 'CONFLICT' && typeof error.response === 'object' && error.response !== null &&
    'reason' in error.response && error.response.reason === 'IDEMPOTENCY_KEY_REUSED')
    return command === 'purchases' ? `This was already used for a different request. Repeat that one exactly, or leave it out to start a new one. ${program} purchases list shows what you bought.`
      : 'This key belongs to a different request. Recover that call from history. Use a fresh key for a separate lead or operation.';
  const reason = typeof error.response === 'object' && error.response !== null && 'reason' in error.response ? error.response.reason : undefined;
  const echoed = cliWording(serverMessage(error.response));
  const message = echoed && !/[.!?]$/.test(echoed) ? echoed + '.' : echoed;
  const head = `Wallet returned HTTP ${error.status}${typeof code === 'string' && /^[A-Za-z_]{1,80}$/.test(code) ? ` (${code})` : ''}.`;
  // A 401 comes before any work: nothing was submitted, and only new access helps. The wallet's own message already
  // says why the key failed; the generic cause is only for servers that send none. Reads submit nothing anyway.
  // With no profile chosen, an environment key wins over saved logins, so logging in again would not help.
  const environmentKey = !profile && !process.env.O11_TOOLS_PROFILE && Boolean(process.env.O11_TOOLS_URL && process.env.O11_API_KEY);
  if (error.status === 401) return `${head} ${message ? message + ' ' : ''}${command === 'login'
    ? `The wallet rejected this key. Copy a fresh setup prompt from the wallet and run ${program} login again, or sign in with your email: ${program} login --email YOUR_EMAIL.`
    : `${message ? '' : 'This key was revoked, expired or is invalid. '}${['call', 'invoke'].includes(command ?? '')
      ? 'Nothing was submitted. ' : ''}${environmentKey
        ? `This key comes from O11_API_KEY: set a current key there, or unset O11_TOOLS_URL and O11_API_KEY and run ${program} login.`
        : `Run ${program} login to connect again.`}`}`;
  // An older server sends no reason; its write refusal is recognized by its fixed text when the flag was left out.
  if (code === 'FORBIDDEN' && (reason === 'WRITE_NOT_ALLOWED' || !reason && !args.includes('--allow-write')
    && message === 'Allow this agent to perform actions before continuing.'))
    return `${head} This tool writes. ${command === 'invoke' ? 'Set allowWrite to true in the request' : 'Rerun with --allow-write'} if that is intended.`;
  // Nothing to check or recover: the wallet's message says what changed, that nothing was charged and what to send next.
  const raised = raisedPrice(error.response);
  if (raised && message) return `${head} ${message}${raisedPriceStep(raised, command)}`;
  if (reason === 'CUSTOMER_ACCOUNT_REQUIRED')
    return `${head} This tool needs your own provider account. Connect it with ${program} accounts connect PROVIDER --wait, then rerun with --credential-mode customer --connection ID.`;
  if (code === 'BUSY')
    return `${head} ${message || `Nothing was held. Retry the same command in ${retryAfterSeconds(error)} s.`}`;
  if (command === 'search' && error.status === 404 && code === 'NOT_FOUND')
    return 'Task search is unavailable for this server or connection. Use o11 discover with short capability keywords; add --provider for a named provider. Inspect and quote before spending.';
  // The message names the tool to call instead and what changes in the request; nothing else helps.
  if (code === TOOL_REPLACED && message) return `${head} ${message}`;
  const funding = fundingNextStep(error.response, profileCli(), walletOrigin);
  const advice: Record<string, string> = {
    INVALID_INPUT: command === 'configure-service'
      ? 'Check id and autoRenew. maxPeriodChargeMicros and inboundInvocationLimitMicros use integer USD micros.'
      : command === 'report-info' ? 'Check id, requestId, expectedRevision and message.'
      : ['call', 'quote', 'invoke'].includes(command ?? '') ? `Run ${program} inspect ${
        command !== 'invoke' && /^[\w.:#/{}@+-]{1,200}$/.test(args[0] ?? '') ? args[0] : 'TOOL_ID'} and check the request fields.${
        /maxCostMicros/.test(safeIssuePaths(error.response)) ? ' maxCostMicros is integer USD micros.' : ''}`
      : `Run ${program} ${command} --help to check the inputs.`,
    INSUFFICIENT_BALANCE: funding ?? `Add funds with ${profileCli()} topup AMOUNT (USD), or check balance and card allowances, then retry.`,
    FORBIDDEN: funding ?? 'Check card permissions, spending caps, and provider account access.',
    RUN_LIMIT_REACHED: 'The run reached its maximum. Raise --run-max on the next call with this run ID, or stop.',
    NOT_FOUND: ['resources', 'events', 'release', 'retry', 'configure-service'].includes(command ?? '')
      ? 'Check the service id and card with resources list.'
      : ['report-status', 'report-info', 'reports', 'report'].includes(command ?? '')
      ? 'Check the report id and card with reports.'
      : ['inspect', 'configuration', 'call', 'quote', 'invoke', 'discover', 'search'].includes(command ?? '')
      ? `Use ${program} discover to check the tool reference and card access.`
      : 'Check the requested ID and card.',
    NOT_CONFIGURED: `This tool or operation is not available now. Choose another tool with ${program} discover, or try again later.`,
    CONFLICT: command === 'report-info'
      ? 'Run report-status for the current revision. Keep the unsent message. Reuse requestId only for unchanged inputs.'
      : ['status', 'wait', 'cancel', 'rate'].includes(command ?? '') && invocationShortIdSchema.safeParse(args[0]).success
      ? 'Use the full invocation ID from its receipt or history.'
      : 'Check the current state. Reuse the request ID only for unchanged inputs.',
    UNAVAILABLE: 'Check the existing invocation before retrying with the same idempotency key.',
    UNAUTHORIZED: 'Run doctor and verify the card key and server.',
    ...(command === 'purchases' ? {
      NOT_FOUND: `Check the ID and card with ${program} purchases list, or find a seller with ${program} purchases search.`,
      CONFLICT: 'Check the current price or purchase, then try again.',
      UNAVAILABLE: 'Try again soon.',
      PROVIDER_ERROR: 'Try again soon.',
    } : {}),
  };
  // The wallet's own message names the field, the cause and its step; it beats generic advice.
  const terminal = typeof error.response === 'object' && error.response !== null && 'retryable' in error.response && error.response.retryable === false;
  // A step only the person can take (selling without Manage selling): the wallet names the seller page.
  const page = z.object({ pageUrl: z.url({ protocol: /^https$/ }).max(2000) }).safeParse(error.response);
  if (code === 'FORBIDDEN' && page.success) return `${head} ${message ? message + ' ' : ''}Open ${page.data.pageUrl}.`;
  const connect = connectAccountSchema.safeParse(error.response);
  if (code === 'NOT_CONFIGURED' && connect.success)
    return `${head} ${message ? message + ' ' : ''}Connect your account${connect.data.connectUrl ? ` at ${connect.data.connectUrl}` : ' in the o11 wallet'}, then rerun with --connection ID (${program} connections --provider ${connect.data.provider} lists IDs).`;
  // A sandbox refusal already names the provider's alternative ("Vercel doesn't have templates. Use --runtime ...").
  if (code === 'NOT_CONFIGURED' && message)
    return `${head} ${message}${reason === 'TOOL_UNAVAILABLE' ? ` ${program} discover lists other tools.`
      : /\bdiscover\b/.test(message) || command === 'sandbox' || command === 'purchases' ? '' : ` If it stays unavailable, choose another tool with ${program} discover.`}`;
  // Every code shows the server's message; the advice follows it.
  // A route refusal (worded by o11) also names its reason, such as "domain must be a company domain".
  const said = message ? `${message}${typeof reason === 'string' && routeRefusals.has(reason) ? ` (${reason})` : ''} ` : '';
  return typeof code === 'string' && Object.hasOwn(advice, code)
    ? `${head} ${said}${code === 'INVALID_INPUT' ? issueDetails(error.response) : ''}${advice[code]}${code === 'INVALID_INPUT' && !issueDetails(error.response) ? safeIssuePaths(error.response) : ''}${
      terminal && code === 'INVALID_INPUT' && message ? ' Change the request before trying again.' : ''}`.trimEnd()
    : `${head} ${said}Check access, request inputs, or the existing ${command === 'purchases' ? 'purchase' : 'invocation'}.`;
}
/** Whether this agent loads o11's default block, for setup and doctor (default-instructions.ts). */
async function defaultInstructions() {
  const [{ defaultInstructionsCheck }, { detectAgentHost }] = await Promise.all([import('./default-instructions.js'), import('./agent-host.js')]);
  const agent = detectAgentHost(process.env, Boolean(process.stdin.isTTY && process.stdout.isTTY));
  return defaultInstructionsCheck(agent.host === 'terminal' || agent.host === 'script' ? undefined : agent.host);
}
/** The welcome message is plain text: an agent that picks fields out of JSON loses the rule about sending it. Its summary is saved once it is out. */
async function printWelcome(check: import('./setup.js').PassedCheck, message: import('./contracts/setup-reply.js').SetupMessage, config: import('./config.js').ToolConfig, noSummary = false) {
  let save: (() => Promise<void>) | undefined;
  const welcome = await (await import('./setup.js')).welcomeReply(check, message, (printed, lookup) => {
    save = async () => (await import('./setup-summary.js')).saveSummary(printed, { profile, config, version, lookup, declined: noSummary });
  });
  if (!('setupReply' in welcome)) process.exitCode = 2;
  if (jsonOutput || !('setupReply' in welcome)) print(welcome);
  else {
    printLine(welcome.setupReply);
    process.stderr.write(`\n${welcome.replyRule}\n`);
  }
  await save?.();
}
// The wallet API applies publicFacing to every response and error it sends, so the CLI prints them as received.
// Bun can leave stdout nonblocking after an isTTY check. A single console.log then loses the
// tail of a large piped response. The stdout stream queues partial writes until the reader catches up.
function printLine(line: string) {
  const stream = process.stdout;
  if (process.platform === 'win32' || stream.isTTY) {
    stream.write(line + '\n');
    return;
  }
  // A downstream reader such as head can close early. Keep the Unix SIGPIPE status so
  // callers using pipefail can distinguish partial output from a complete document.
  function failed(error: NodeJS.ErrnoException) {
    if (error.code === 'EPIPE') process.exit(141);
    throw error;
  }
  stream.once('error', failed);
  try {
    stream.write(line + '\n', error => {
      // On failure the stream emits error after this callback, removing the once listener.
      if (!error) stream.off('error', failed);
    });
  } catch (error) {
    stream.off('error', failed);
    throw error;
  }
}
function print(value: unknown, detailed = false) {
  printLine(JSON.stringify(value, null, detailed ? 2 : undefined));
}

// Start the once-per-version count after the command's wallet is known.
let installReport: Promise<void> | undefined;
// A command that is online and signed in also sends the summary of a finished setup (setup-summary.ts), after its own work.
let signedIn = false;
// Usage events (cli-telemetry.ts): posted in the background after exit, off with DO_NOT_TRACK=1 or O11_TELEMETRY=0.
const telemetry = startCliTelemetry(version, process.argv.slice(2), isWalletCommand);
try {
  const values = process.argv.slice(2);
  const selected: string[] = [];
  let profileFlag = false;
  let hasIntent = false, leadingJson = false;
  for (let index = 0; index < values.length; index++) {
    if (values[index] === "--") { selected.push(...values.slice(index)); break; }
    // `o11 --json cards` means `o11 cards --json`.
    if ((values[index] === '--json' || values[index] === '-j') && selected.length === 0) { leadingJson = true; continue; }
    if (values[index] === '--card' && selected.length === 0) {
      if (cardId) throw new Error('Supply --card once with a UUID');
      cardId = uuidFlag('--card', values[++index]);
      continue;
    }
    // In a report the words are free text: `report the --run-id flag fails` is not a run.
    const chosen = selected[0] === 'wallet' ? selected[1] : selected[0];
    // After report or feedback, words including --intent belong to the report itself.
    const flag = values[index]!;
    if (chosen !== 'report' && chosen !== 'feedback' && (flag === '--intent' || flag.startsWith('--intent='))) {
      hasIntent = true;
      useIntent(flag === '--intent' ? values[++index] : flag.slice('--intent='.length));
      continue;
    }
    const reportText = (chosen === 'report' || chosen === 'feedback') && !z.uuid().safeParse(values[index + 1]).success;
    if (values[index] === '--run-id' && !reportText) {
      if (runId) throw new Error('Supply --run-id once with a UUID');
      runId = uuidFlag('--run-id', values[++index]);
      continue;
    }
    // `sandbox browser NAME --profile /path` is Boat's Chrome profile (an absolute path); o11 profile names never start with /.
    const browserProfile = selected[0] === 'sandbox' && selected[1] === 'browser' && values[index + 1]?.startsWith('/');
    if (values[index] !== '--profile' || browserProfile) { selected.push(values[index]!); continue; }
    if (profile || !values[index + 1] || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(values[index + 1]!)) throw new Error('Supply --profile once with a valid profile name');
    profile = values[++index]; profileFlag = true;
  }
  [command, ...args] = selected;
  const delimiterAt = args.indexOf('--');
  const beforeArgs = delimiterAt < 0 ? args : args.slice(0, delimiterAt);
  jsonOutput = leadingJson || beforeArgs.includes('-j') || beforeArgs.includes('--json');
  args = [...beforeArgs.filter(value => value !== '-j' && value !== '--json'), ...(delimiterAt < 0 ? [] : args.slice(delimiterAt))];
  if (command === 'wallet') [command, ...args] = args;
  if (command) command = commandFor(command);
  telemetry.command(command, args);
  ({ args, dryRun } = takeDryRun(command, args));
  // `o11 kit` is the same command as `o11 ostack`, which keeps working for saved prompts and schedules.
  if (command === 'kit') command = 'ostack';
  // `o11 feedback ...` files the same report.
  if (command === 'feedback') command = 'report';
  if (command === 'mcp' && hasIntent) throw new Error('--intent applies to a single command, not an MCP session.');
  if (command !== "mcp") runId ??= process.env.O11_RUN_ID;
  if (command !== 'login') {
    const own = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
    // `report the --card flag is broken --card UUID` keeps its words and still takes the card: in a report only a
    // --card followed by a UUID is the flag.
    const position = command === 'report' ? own.findIndex((value, index) => value === '--card' && z.uuid().safeParse(own[index + 1]).success) : own.indexOf('--card');
    if (position >= 0) {
      if (cardId || (command !== 'report' && own.lastIndexOf('--card') !== position)) throw new Error('Supply --card once with a UUID');
      cardId = uuidFlag('--card', args[position + 1]);
      args.splice(position, 2);
    }
  } else if (cardId) {
    if (args.includes('--card')) throw new Error('Supply --card once with a UUID');
    args.push('--card', cardId);
  }
  const rootHelp = !command || ['help', '--help', '-h'].includes(command);
  const helpTarget = command === 'help' ? args.filter(value => !value.startsWith('-')).map(commandFor)[0] : rootHelp ? undefined : command;
  if (helpTarget && !isWalletCommand(helpTarget)) throw new UnknownCommandError(program, helpTarget);
  // ostack prints its own help: `o11 ostack help`, `o11 ostack <command> --help`.
  const ownArgs = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
  const asksHelp = ownArgs.includes('--help') || ownArgs.includes('-h');
  // A report that starts with words is a report even when the words include -h; one that starts with a flag asks for help.
  const helpFlag = command === 'report' ? asksHelp && ownArgs[0]!.startsWith('-') : asksHelp;
  // Text help works before sign-in. JSON and provider help still use the server contract.
  const sandboxIndex = command === 'sandbox' && !jsonOutput && (args.length === 0 || args.length === 1 && args[0] === 'help');
  const help = command !== 'ostack' && (rootHelp || helpFlag || sandboxIndex);
  if (!help) validateArguments();
  const finish = !help && command === 'setup' && ownArgs.includes('--finish')
    ? (await import('./setup-finish.js')).finishArguments(args) : undefined;
  const setupDetails = !help && command === 'setup' ? (await import('./setup-arguments.js')).setupArguments(
    finish ? (finish.labels ? ['--setup-labels', finish.labels] : []) : args) : undefined;
  // Read before the checks, so a malformed message is reported at once.
  const setupMessage = setupDetails?.message ? (await import('./setup-arguments.js')).parseSetupMessage(
    setupDetails.message === '-' ? await Bun.stdin.text() : await readFile(setupDetails.message, 'utf8')) : undefined;
  telemetry.running();
  if (finish) {
    if (profile || cardId || runId || dryRun || hasIntent || await activeKeyProfile())
      throw new Error('Use setup --finish only for a fresh sign-in with the default wallet.');
    await (await import('./setup-finish.js')).finishLogin(finish, recoveryInvocation);
    runId = crypto.randomUUID();
  }
  let cliUpdate: import('./cli-update.js').CliUpdateCheck | undefined;
  const offline = Boolean(setupDetails?.offline);
  if (offline) telemetry.offline();
  if (!help && !offline && !['--version', 'version', 'keys', 'generate_session_id', 'session-id', 'update', 'login', 'logout'].includes(command!)) {
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY || process.env.O11_CLI_DEFAULT_PROFILE ? undefined : await activeKeyProfile());
    const config = await readConfig(profile, { refresh: false }).catch(() => undefined);
    if (config) { telemetry.profile(profileKind(profile, config)); telemetry.wallet(config.baseUrl); }
    installReport = telemetry.reportInstall();
    const { prepareCliUpdate } = await import('./cli-auto-update.js');
    const update = config ? await prepareCliUpdate(config.baseUrl, command === 'setup' || command === 'doctor') : undefined;
    cliUpdate = update?.check;
    if (update?.invocation) {
      if (finish) throw new Error('Sign-in completed and the CLI updated. Run o11 setup --verify-mcp. No lookup was submitted.');
      const original = process.argv.slice(2), selectedProfile = profile && !profileFlag ? ['--profile', profile] : [];
      const child = Bun.spawn([...update.invocation, ...selectedProfile, ...original], { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit',
        env: { ...process.env, O11_CLI_UPDATE_REEXEC: update.check.latestVersion ?? 'unknown', ...(!profile ? { O11_CLI_DEFAULT_PROFILE: '1' } : {}) } });
      const code = await child.exited;
      telemetry.autoUpdate();
      process.exit(code);
    }
  } else if (!offline) installReport = telemetry.reportInstall();
  if (help) {
    printLine(helpTarget === 'sandbox' ? sandboxHelp(command === 'help' ? ownArgs.slice(1) : ownArgs) : commandHelp(program, helpTarget, args));
    if (helpTarget === 'sandbox' && ownArgs.includes('--provider')) { const config = await readConfig(profile); const client = new ToolClient({ ...config, cardId, runId, tokenProvider: profileTokenProvider(profile, config) }); print(await client.sandbox({ action: 'help', provider: (await import('./contracts/sandboxes.js')).sandboxProviderSchema.parse(ownArgs[ownArgs.indexOf('--provider') + 1]) })); }
  } else if (offline && setupMessage) {
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY ? undefined : await activeKeyProfile());
    const config = await readConfig(profile, { refresh: false }), { recentCheck } = await import('./setup.js');
    telemetry.profile(profileKind(profile, config)); telemetry.wallet(config.baseUrl);
    const passed = await recentCheck(new URL(config.baseUrl).origin, profile, false);
    if (!passed) throw new Error('This message describes a finished setup check, and there is none from the last hour. Run o11 setup --verify-mcp, then this command again.');
    telemetry.setupChecked(passed.status);
    await printWelcome(passed, setupMessage, config, setupDetails?.noSummary);
  } else if (command === '--version' || command === 'version') {
    print({ product: 'wallet', package: '@o11/sdk', version });
  } else if (command === 'keys') {
    print(await manageKeys(args));
  } else if (command === 'generate_session_id' || command === 'session-id') {
    const sessionId = crypto.randomUUID();
    if (jsonOutput) print({ sessionId }); else console.log(sessionId);
  } else if (command === 'update') {
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY || process.env.O11_CLI_DEFAULT_PROFILE ? undefined : await activeKeyProfile());
    const config = await readConfig(profile, { refresh: false });
    const { checkCliUpdate, updateCli } = await import('./cli-update.js');
    print(await (args.includes('--check') ? checkCliUpdate(config.baseUrl) : updateCli(config.baseUrl)));
  } else if (command === 'login' && args[0] === 'links' ||
    (command === 'login' || command === 'logout') && (args[0] === 'claude' || args[0] === 'codex')) {
    // A Claude or ChatGPT login kept by o11 for every sandbox (cli-ai-login.ts).
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY || process.env.O11_CLI_DEFAULT_PROFILE ? undefined : await activeKeyProfile());
    const config = await readConfig(profile);
    const client = new ToolClient({ ...config, tokenProvider: profileTokenProvider(profile, config) });
    const { aiLoginCommand, saveToO11 } = await import('./cli-ai-login.js');
    const spawnHelper = (helperArgs: string[]) => Bun.spawn([...recoveryInvocation, ...(profile ? ['--profile', profile] : []), 'login', ...helperArgs],
      { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore', detached: true, env: { ...process.env, O11_CLI_UPDATE_REEXEC: process.env.O11_CLI_UPDATE_REEXEC ?? 'helper' } }).unref();
    if (args[0] === 'links') {
      const { loginLinks, linkProviders } = await import('./login-links.js');
      const local = args.at(-1) === '--local';
      print(await loginLinks(linkProviders(args.slice(1, local ? -1 : undefined)), { client, sources: { profile }, spawnHelper }, local));
    } else {
      const outcome = await aiLoginCommand(command, args[0], args.slice(1), { client, sources: { profile }, spawnHelper,
        interactive: Boolean(process.stdin.isTTY && process.stderr.isTTY) && !jsonOutput }, saveToO11(client));
      if (outcome !== undefined) print(outcome);
      if (outcome && 'connected' in outcome && outcome.connected === false && 'state' in outcome && outcome.state !== 'waiting') process.exitCode = 1;
    }
  } else if (command === 'logout') {
    const selected = profile ?? process.env.O11_TOOLS_PROFILE ?? await activeKeyProfile();
    await clearConfig(selected);
    if (selected) await forgetKeyLabel(selected);
    print({ signedOut: true, environmentCredentialsStillSet: Boolean(process.env.O11_API_KEY) });
  } else if (command === 'report') {
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY || process.env.O11_CLI_DEFAULT_PROFILE ? undefined : await activeKeyProfile());
    const parsed = reportArguments(args);
    print(await fileReport(args, { profile, cardId, runId, version, invocation: recoveryInvocation, cliUpdate,
      ...(parsed.mode === 'input' ? { input: await jsonInput() } : {}) }));
  } else if (command === 'ostack') {
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY || process.env.O11_CLI_DEFAULT_PROFILE ? undefined : await activeKeyProfile());
    if (cardId) throw new Error('Use ostack without --card. Runs use the card your login allows.');
    const { ostackCommand } = await import('./cli-ostack.js');
    signedIn = true;
    // ostack prints its own failure; its stable code is what telemetry keeps.
    process.exitCode = await ostackCommand(args, profile, code => telemetry.ostackFailed(code), dryRun);
  } else if (command === 'mcp') {
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY || process.env.O11_CLI_DEFAULT_PROFILE ? undefined : await activeKeyProfile());
    if (cardId || runId) throw new Error('Use mcp with --profile only; pass cardId and runId in tool arguments.');
    const { serveMcp } = await import('./mcp.js');
    // Setup ends offline, and every new chat starts this bridge: it sends what the last command left, in the background.
    telemetry.flushWaiting();
    // A bridge that fell back to feedback only keeps running (exit 0); its event still says why.
    const { degraded } = await serveMcp(profile);
    if (degraded !== undefined) telemetry.failed(degraded); else signedIn = true;
  } else if (command === 'login') {
    const emailCode = args.includes('--code-stdin') || args.includes('--email');
    const mcpCode = args.includes('--mcp');
    telemetry.loginStarted(args.includes('--key-stdin') ? 'key_stdin' : emailCode || mcpCode || manualBrowserLogin(args.includes('--no-browser')) ? 'no_browser' : 'browser',
      mcpCode ? args.includes('--code') ? 'mcp_verify' : 'mcp_request'
        : args.includes('--code-stdin') ? 'email_verify' : emailCode ? 'email_request' : 'single');
    if (emailCode) telemetry.loginAuth('email');
    if (mcpCode || !args.includes('--key-stdin')) {
      // Sign-in through a connected MCP also takes two commands (mcp-login.ts): --mcp, then --mcp --code.
      // Two-step email sign-in (email-code-login.ts): --email sends the code and exits; --code-stdin finishes it.
      // Keep the verified pair off the printable login result. Don't reselect a possibly different
      // credential from the environment or a profile replaced after releasing the login lock.
      let fresh: { baseUrl: string; apiKey: string; profile?: string } | undefined;
      const verified: VerifiedLogin = ({ baseUrl, apiKey }, selected) => {
        fresh = { baseUrl, apiKey, profile: selected || undefined };
      };
      const connected = mcpCode ? await (await import('./mcp-login.js')).mcpLogin(args, profile, verified)
        : args.includes('--code-stdin')
        ? await (await import('./email-code-login.js')).finishEmailCode(args, profile ?? process.env.O11_TOOLS_PROFILE, verified)
        : await browserLogin(args, profile, { verified, auth: auth => telemetry.loginAuth(auth) });
      if (!('code_sent' in connected) && !('mcp_sign_in' in connected)) {
        if (!connected.profile && !profile && !process.env.O11_TOOLS_PROFILE) await selectDefaultCredentials();
        const selected = connected.profile || profile || process.env.O11_TOOLS_PROFILE || undefined;
        const reused = 'reused' in connected;
        const saved = reused ? await readConfig(selected, { refresh: false }).catch(() => undefined)
          : fresh?.profile === selected ? fresh : undefined;
        // An installer may set only O11_TOOLS_URL. It may confirm the target, never supply it.
        try {
          const override = !selected && process.env.O11_TOOLS_URL;
          if (saved && checkedOrigin(saved.baseUrl) === connected.server &&
              (!override || checkedOrigin(override) === connected.server) &&
              (reused || selected || !process.env.O11_API_KEY)) {
            telemetry.wallet(saved.baseUrl);
            await (await import('./cli-install.js')).linkInstall(saved.baseUrl, saved.apiKey, { profile: selected, reused });
          }
        } catch { /* Invalid telemetry destinations never fail a verified login. */ }
        telemetry.loginCompleted(reused);
      }
      print('reused' in connected && emailCode ? { ...connected, ...(await import('./email-code-login.js')).setupAfterSignIn(connected.server, connected.profile) } : connected);
      // Reports saved while signed out go out now, after the login result is printed; they never fail the login.
      if (!('code_sent' in connected) && !('mcp_sign_in' in connected))
        try { for (const note of await sendWaitingReports({ profile: connected.profile ?? profile, version, invocation: recoveryInvocation })) console.error(note); } catch { /* The reports keep waiting. */ }
    } else {
      const { origin, cardId: selectedCard } = keyStdinOptions(args);
      const { exchangeSetupKey } = await import('./setup-key.js');
      const supplied = (await Bun.stdin.text()).trim();
      const config = { baseUrl: origin, apiKey: await exchangeSetupKey(origin, supplied, program) };
      telemetry.wallet(origin);
      // A traded setup key is spent, so its replacement is saved before the checks that could still fail.
      const exchanged = config.apiKey !== supplied;
      if (exchanged) await saveConfig(config, profile);
      const client = new ToolClient(config);
      let page = await client.cards();
      if (selectedCard) {
        while (!page.items.some(card => card.id === selectedCard)) {
          if (!page.cursor) throw new LoginFailedError('card_not_found', `This key cannot use card ${selectedCard}.${exchanged ? '' : ' Nothing was saved.'}`);
          page = await client.cards(page.cursor);
        }
      }
      if (!exchanged) await saveConfig(config, profile);
      if (!profile && !process.env.O11_TOOLS_PROFILE) await selectDefaultCredentials();
      await (await import('./cli-install.js')).linkInstall(config.baseUrl, config.apiKey, { profile });
      telemetry.loginCompleted(false);
      print({ connected: true, server: new URL(config.baseUrl).origin });
      try { for (const note of await sendWaitingReports({ profile, version, invocation: recoveryInvocation })) console.error(note); } catch { /* The reports keep waiting. */ }
    }
  } else {
    profile ??= process.env.O11_TOOLS_PROFILE ?? (process.env.O11_TOOLS_URL || process.env.O11_API_KEY || process.env.O11_CLI_DEFAULT_PROFILE ? undefined : await activeKeyProfile());
    const config = await readConfig(profile);
    const tokenProvider = profileTokenProvider(profile, config);
    const client = new ToolClient({ ...config, cardId, runId, tokenProvider, dryRun });
    signedIn = !dryRun;
    telemetry.profile(profileKind(profile, config)); telemetry.wallet(config.baseUrl); telemetry.run(client.runId);
    walletOrigin = new URL(config.baseUrl).origin;
    // Agents copy nextCommand verbatim; the plain command name works wherever o11 is this CLI.
    const executionContext = { profile, cardId, runId: client.runId, runIdSupplied: Boolean(runId), invocation: namedInvocation ?? recoveryInvocation };
    let result: unknown;
    let alreadyPrinted = false;
    switch (command) {
      case "sandbox": {
        const spawnLoginHelper = (helperArgs: string[]) => Bun.spawn([...recoveryInvocation, ...(profile ? ['--profile', profile] : []), 'login', ...helperArgs],
          { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore', detached: true, env: { ...process.env, O11_CLI_UPDATE_REEXEC: process.env.O11_CLI_UPDATE_REEXEC ?? 'helper' } }).unref();
        ({ result, printed: alreadyPrinted } = await runSandboxCommand({ client, config, cardId, tokenProvider, args, jsonOutput, profile, spawnLoginHelper }));
        break;
      }
      case 'setup': {
        const { recentCheck, rememberCheck, setupKits, setupStatus, unsentMessage } = await import('./setup.js');
        if (finish && (profile || client.origin !== finish.origin)) throw new Error('The selected wallet changed. Check the active profile.');
        const verifyMcp = Boolean(finish) || args.includes('--verify-mcp');
        // The check already passed, so the message is only written here. A slow wallet can't hold it up.
        const passed = setupMessage ? await recentCheck(client.origin, profile, verifyMcp) : undefined;
        if (setupMessage && passed) {
          telemetry.setupChecked(passed.status);
          await printWelcome(passed, setupMessage, config, setupDetails?.noSummary);
          alreadyPrinted = true;
          break;
        }
        const [checks, kits] = await Promise.all([setupStatus(client, verifyMcp ? async selectedCardId => {
          const { verifyMcpBridge } = await import('./mcp.js');
          return verifyMcpBridge(profile, selectedCardId);
        } : undefined, setupDetails?.observation), setupKits(profile)]);
        telemetry.setupChecked(checks.status);
        if (finish) {
          const completed = await (await import('./setup-finish.js')).finishSetup(finish, checks, recoveryInvocation);
          telemetry.setupFinished(completed.ready && completed.registered ? 'verified' : 'not_ready');
          // An agent that has to register MCP itself gets a fresh check with its welcome message.
          if (completed.registered) await rememberCheck(client.origin, profile, checks, kits, true);
          const { nextStep, ...rest } = completed;
          result = { ...rest, cliUpdate, ...(completed.ready ? { kits, nextStep } : {}) };
          if (!completed.ready) process.exitCode = 2;
          break;
        }
        const check = await rememberCheck(client.origin, profile, checks, kits);
        if (check && setupMessage) {
          await printWelcome(check, setupMessage, config, setupDetails?.noSummary);
          alreadyPrinted = true;
          break;
        }
        result = { ...checks, cliUpdate, server: new URL(config.baseUrl).origin, ...(profile ? { profile } : {}), defaultInstructions: await defaultInstructions(), ...(checks.ready ? { kits } : {}), ...(checks.ready ? await unsentMessage(check ?? { origin: client.origin, ...(profile ? { profile } : {}) }) : {}) };
        if (!checks.ready) process.exitCode = 2;
        break;
      }
      case 'doctor':
        { const checks = await client.doctor(); result = { ...checks, cliUpdate, server: new URL(config.baseUrl).origin, defaultInstructions: await defaultInstructions() };
        if (args[0] === '--fix') result = { ...result as object,
          ...await (await import('./cli-report-diagnosis.js')).doctorFix({ version, cliUpdate, baseUrl: config.baseUrl, profile,
            environmentKey: !profile && Boolean(process.env.O11_TOOLS_URL && process.env.O11_API_KEY), cards: checks.cards.items.length,
            cardId: 'cardId' in checks ? checks.cardId : undefined }) };
        if ('ready' in checks && checks.ready === false) process.exitCode = 2; }
        break;
      case 'cards': result = await client.cards(args[1]); break;
      case 'permissions': result = await client.connectionPermissions(); break;
      case 'create-card': { const { rest, blocked } = cardBlockFlags(args);
        result = await client.createCard(managementOperationSchemas.create_card.parse(withCardBlocks(await jsonInput(rest), blocked))); break; }
      case 'update-card': { const { rest, blocked } = cardBlockFlags(args);
        result = await client.updateCard(managementOperationSchemas.update_card.parse(withCardBlocks(await jsonInput(rest), blocked))); break; }
      case 'api-keys': result = await client.apiKeys(args[1]); break;
      case 'card-usage': { const flag = (name: string) => { const at = args.indexOf(name); return at < 0 ? undefined : args[at + 1]; };
        result = await client.cardUsage({ month: flag('--month'), cursor: flag('--cursor'),
          limit: args.includes('--limit') ? Number(flag('--limit')) : undefined }); break; }
      // A backend key is saved the same way: the secret goes to a new private file, never to the terminal.
      case 'create-api-key': case 'create-backend-key': {
        const raw = await jsonInput(args.slice(0, -2));
        const input = command === 'create-api-key' ? managementOperationSchemas.create_api_key.parse(raw) : managementOperationSchemas.create_backend_key.parse(raw);
        // Stops at the request, before the private file is made.
        if (dryRun) await ('targetCardId' in input ? client.createApiKey(input) : client.createBackendKey(input));
        const file = await open(args.at(-1)!, 'wx', 0o600);
        let recoveryState: 'unknown' | 'secret_unavailable' = 'unknown';
        try {
          const issued = 'targetCardId' in input ? await client.createApiKey(input) : await client.createBackendKey(input);
          if (!issued.token) {
            recoveryState = 'secret_unavailable';
            throw new Error("The key already exists, but its secret was not returned. Inspect or revoke it before creating a replacement.");
          }
          await file.writeFile(JSON.stringify(issued));
          result = { id: issued.id, created: issued.created, credentialFile: args.at(-1) };
        } catch (error) {
          // A 4xx refusal is definite: no key exists, so the reserved file is removed rather than marked unknown.
          if (error instanceof ToolClientError && error.status >= 400 && error.status < 500) {
            await file.close(); await unlink(args.at(-1)!).catch(() => undefined); throw error;
          }
          await file.writeFile(JSON.stringify({ id: input.requestId, state: recoveryState, recovery: 'Inspect or revoke this key before creating a replacement.' }));
          throw error;
        } finally { await file.close().catch(() => undefined); }
        break;
      }
      case 'revoke-api-key': result = await client.revokeApiKey(required(0)); break;
      case 'discover': {
        const { query, options, detailed, providers } = discoveryArguments();
        if (providers || detailed) result = providers ? await client.providers() : await client.findTools(query, options);
        else {
          // id matches --detailed items[].id; endpoint_id stays for existing parsers.
          const page = await client.findToolsCompact(query, options);
          const verify = page.results.some(row => !row.write && !row.recurring)
            ? ' Verify claims against the same record. Cite exact returned links and flag gaps. Search saved results before paying again.'
            : '';
          result = { ...page, next: page.next + verify, results: page.results.map(({ requiredInputs, ...row }) =>
            ({ id: row.endpoint_id, ...row, ...discoveryInputNames(requiredInputs) })) };
        }
        break;
      }
      case 'inspect': {
        const { id, detailed } = inspectArguments(args);
        const tool = await client.inspect(id);
        const invocation = namedInvocation ?? recoveryInvocation;
        result = detailed ? tool : { ...compactInspection(tool, { profile, cardId, invocation }), ...("route" in tool ? { route: tool.route } : {}), ...("seller" in tool ? { seller: tool.seller } : {}) };
        break;
      }
      case 'search': result = await client.searchTools(searchArguments(args)); break;
      case 'report-status': result = await client.report(required(0), { historyCursor: args[2] }); break;
      case 'reports': result = await client.reports(reportOperationSchemas.list_reports.parse(args.length ? await jsonInput() : {})); break;
      case 'report-info': result = await client.addReportInfo(reportOperationSchemas.add_report_info.parse(await jsonInput())); break;
      case 'connections': {
        const provider = connectionsArguments(args), connections = await client.connections(provider);
        if (!connections.length) console.error(noConnectionsHint(profileCli(), provider));
        result = connections; break;
      }
      case 'accounts': result = await runAccounts(client, args, line => console.error(line)); break;
      case 'billing': {
        const billing = billingArguments(args);
        result = await client.billingOperation(billing.operation, billing.input).catch((error: unknown) => {
          throw billingRetry(error, args, billing.input, retry => cliRecoveryCommand([...(profile ? ['--profile', profile] : []), ...(cardId ? ['--card', cardId] : []), 'billing', ...retry], recoveryInvocation));
        });
        break;
      }
      case 'team': { const team = teamArguments(args); result = await client.teamOperation(team.operation, team.input); break; }
      case 'settings': result = await runSettings(client, args); break;
      case 'items': { const item = itemsArguments(args); result = await client.itemOperation(item.operation, item.input); break; }
      case 'retry-file': result = await client.retryFile(retryFileArguments(args)); break;
      case 'request-tool': result = await client.requestTool(requestToolArguments(args)); break;
      case 'links': result = browserLinks(walletOrigin, args); break;
      case 'configuration': result = await client.configuration(required(0)); break;
      case 'quote': result = await executeQuote(client, args); break;
      case 'invoke': {
        const request = publicOperationSchemas.invoke.parse(await jsonInput());
        const receipt = await client.invoke(request);
        const printed = { ...receipt, ...invocationFollowup(receipt, { ...executionContext, runId: request.runId ?? client.runId }), ...receiptReportHint(profileCli(), receipt) };
        result = await presentLargeResult(printed, receipt.shortId ?? receipt.id, executionContext);
        break;
      }
      case 'call': case 'status': case 'wait': {
        const executed = await executeInvocation(client, command, args, executionContext);
        const withReport = (receipt: object) => ({ ...receipt, ...receiptReportHint(profileCli(), receipt) });
        result = 'results' in executed.result && executed.result.results
          ? { results: executed.result.results.map(withReport) } : withReport(executed.result);
        process.exitCode = executed.exitCode;
        break;
      }
      case 'batch': {
        const batch = batchArguments(args), { setupSample } = batch;
        if (setupSample) {
          const looked = await (await import('./setup-lookup.js')).giftBatch(client, { ...batch, setupSample }, await sharedInput(batch.input), profile);
          result = looked.result;
          process.exitCode = looked.exitCode;
          break;
        }
        const executed = await runBatch(client, { ...batch, ...(runId ? { runId } : {}), cwd: process.cwd(), walletOrigin });
        result = { ...executed.result, ...batchReportHint(profileCli(), executed.result) };
        process.exitCode = executed.exitCode;
        break;
      }
      case 'first': {
        const executed = await runFirst(client, args, { profile, cardId, runIdSupplied: Boolean(runId), invocation: namedInvocation ?? recoveryInvocation });
        result = { ...executed.result, ...firstReportHint(profileCli(), executed.result) };
        process.exitCode = executed.exitCode;
        break;
      }
      case 'providers': {
        const listed = await client.providersFor(providersArguments(args)).catch((error: unknown) => {
          if (error instanceof ToolClientError && error.status === 404) throw new Error(`This wallet does not support ${program} providers yet. Use ${program} discover to find tools.`);
          throw error;
        });
        // A terminal gets a table; a pipe, an agent or --json gets the JSON.
        if (process.stdout.isTTY && !jsonOutput) { console.log(providersTable(listed)); alreadyPrinted = true; }
        result = listed;
        // A capability that does not exist is an error for scripts too, though the answer lists ones that match.
        if (!listed.providers && /^No capability is named /.test(listed.note ?? "")) process.exitCode = 2;
        break;
      }
      case 'history': {
        const { input, notice } = await historyInput();
        const page = await client.invocationHistory(input).catch((error: unknown) => {
          // A server older than --since rejects the unknown filter; say so instead of a bare HTTP 400.
          if (input.since && error instanceof ToolClientError && error.status === 400
            && JSON.stringify(error.response).includes('unrecognized request fields'))
            throw new Error('This server does not support --since yet. Use --limit N or --run-id UUID.');
          throw error;
        });
        result = { ...(notice ? { notice } : {}), ...page, totals: historyTotals(page) };
        break;
      }
      case 'run-status': {
        const parsed = runStatusArguments(args), selected = parsed.runId ?? runId;
        if (!selected) throw new Error('Use run-status RUN_UUID, or pass --run-id or O11_RUN_ID');
        // --wait holds the read on the server until the run's calls finish (get_run waitSeconds), instead of polling.
        result = await client.runSummary(selected, parsed.waitSeconds === undefined ? {} : { waitSeconds: parsed.waitSeconds });
        break;
      }
      case 'cancel': result = await client.cancel(required(0)); break;
      case 'rate': {
        result = await sendRatings(client, await rateArguments(args, () => Bun.stdin.text()), args[0] === '--input');
        break;
      }
      case 'review': result = await sendReviews(client, await reviewArguments(args, () => Bun.stdin.text(), runId)); break;
      case 'balance': result = await client.balance(args[0] === '--share-setup' ? parseSetupLabels(args[1]!) : undefined); break;
      case 'topup': {
        const executed = await executeTopUp(client, args, { baseUrl: config.baseUrl, profile, cardId,
          invocation: namedInvocation ?? recoveryInvocation, emit: value => print(value),
          notice: value => printError(JSON.stringify(value)) });
        result = executed.result;
        process.exitCode = executed.exitCode;
        break;
      }
      case 'avatar': {
        // Progress sentences (the recording and consent links) go to stderr; the final object prints like every command.
        const executed = await executeAvatar(client, args, { profile, cardId, invocation: namedInvocation ?? recoveryInvocation,
          json: jsonOutput, notice: line => console.error(line) });
        result = executed.result;
        process.exitCode = executed.exitCode;
        break;
      }
      case 'selling': result = await runSelling(client, args, { stdin: () => Bun.stdin.text(), notice: line => console.error(line), json: jsonOutput }); break;
      case 'purchases': {
        const executed = await executePurchase(client, args, { stdin: () => Bun.stdin.text(), notice: line => console.error(line) });
        result = executed.result;
        process.exitCode = executed.exitCode;
        break;
      }
      case 'resources': case 'events': case 'release': result = await resourceCommand(client, command, args); break;
      case 'retry': result = await client.retryResource(required(0)); break;
      case 'configure-service': {
        const { serviceOperationSchemas } = await import('./contracts/public-api.js');
        const value = serviceOperationSchemas.configure_resource.parse(await jsonInput());
        result = await client.configureResource(value.id, value.autoRenew, value.maxPeriodChargeMicros, value.inboundInvocationLimitMicros);
        break;
      }
      default: throw new UnknownCommandError(program, command ?? '');
    }
    if (!alreadyPrinted) print(result, args.includes('--detailed'));
  }
} catch (error) {
  const stopped = dryRunStop(error);
  if (!stopped) { telemetry.failed(error); telemetry.loginFailed(error); }
  // Provider and transport errors may contain credentials. Never echo raw bodies.
  if (stopped) print(stopped.preview);
  else if (error instanceof NotLoggedInError && (command === 'setup' || command === 'doctor')) {
    const { signedOutSetup } = await import('./setup.js');
    const status = signedOutSetup(profileCli(), profile, cardId, args.includes('--verify-mcp'));
    if (jsonOutput) print(status);
    else console.error(status.message);
  } else if (error instanceof SandboxRequestError) { const cause = error.cause; printError(JSON.stringify({ error: "SANDBOX_REQUEST_FAILED", requestId: error.requestId, message: cause instanceof ToolClientError ? sandboxHttpError(cause) : error.message }));
  } else if (error instanceof ReportSubmissionError) {
    // Preserve locally generated recovery paths; token-pattern redaction can corrupt valid directory names.
    const details = JSON.stringify({ ...error.details, message: redactError(error.message) });
    const key = process.env.O11_API_KEY;
    console.error(key ? details.replaceAll(key, '[redacted]') : details);
  } else if (error instanceof TopUpRequestError) {
    const cause = error.cause;
    const code = cause instanceof ToolClientError && typeof cause.response === 'object' && cause.response !== null && 'error' in cause.response
      && typeof cause.response.error === 'string' && /^[A-Z_]{1,80}$/.test(cause.response.error) ? cause.response.error : 'CHECKOUT_FAILED';
    printError(JSON.stringify({ error: code, requestId: error.requestId, reason: error.reason,
      ...(error.fields?.length ? { fields: error.fields } : {}),
      message: command === 'topup' && args[0] === 'status' ? 'Payment status unavailable. Check the same request ID again.'
        : cause instanceof ToolClientError && code === 'NOT_CONFIGURED' ? 'Card funding is unavailable for this wallet.'
        : 'Checkout was not confirmed. Retry the same amount with --request-id to recover the existing checkout.',
      ...(cause instanceof ToolClientError ? { status: cause.status } : {}) }));
  } else if (error instanceof ToolCallError || error instanceof PurchaseRequestError) {
    const cause = error.cause, purchase = error instanceof PurchaseRequestError ? error : undefined;
    // With no clear answer, the same request and id finds what happened and never does it twice.
    const unclear = purchase && (!(cause instanceof ToolClientError) || cause.status >= 500);
    const code = cause instanceof ToolClientError && typeof cause.response === 'object' && cause.response !== null && 'error' in cause.response
      && typeof cause.response.error === 'string' && /^[A-Z_]{1,80}$/.test(cause.response.error) ? cause.response.error
      : cause instanceof ToolClientError && cause.status === 401 ? 'UNAUTHORIZED' : purchase ? 'PURCHASE_REQUEST_FAILED' : 'CALL_FAILED';
    const body = cause instanceof ToolClientError && typeof cause.response === 'object' && cause.response !== null ? cause.response : undefined;
    // Agents branch on these: retryable false means the same request will fail again.
    // Derived from the code, not passed through, so an older server's broader values never contradict the advice.
    const reasonCode = body && 'reason' in body && typeof body.reason === 'string' ? body.reason : undefined;
    const retryable = ['INVALID_INPUT', 'NOT_FOUND', TOOL_REPLACED].includes(code) || reasonCode === 'IDEMPOTENCY_KEY_REUSED' ? false
      : unclear || ['UNAVAILABLE', 'BUSY'].includes(code) ? true : undefined;
    const reason = body && 'reason' in body && typeof body.reason === 'string' && /^[A-Z_]{1,80}$/.test(body.reason) ? body.reason : undefined;
    printError(JSON.stringify({ error: code, ...(cause instanceof ToolClientError ? { status: cause.status } : {}),
      message: purchase ? [cause instanceof ToolClientError ? safeHttpError(cause) : 'The wallet\'s answer didn\'t arrive, so this may have gone through.',
        ...(unclear ? [`Run the same command again with ${purchase.retryFlag}. It is never done twice.`] : [])].join(' ')
        : cause instanceof ToolClientError ? safeHttpError(cause) : 'Submission outcome is uncertain. Inspect history before retrying; reuse this idempotency key.',
      ...(error instanceof PurchaseRequestError ? error.retry : { idempotencyKey: error.idempotencyKey }), ...(retryable !== undefined ? { retryable } : {}), ...(reason ? { reason } : {}),
      ...replacedTool(body),
      ...raisedPrice(body),
      ...(code === 'BUSY' && cause instanceof ToolClientError ? { retryAfterSeconds: retryAfterSeconds(cause) } : {}),
      ...(cause instanceof ToolClientError ? fundingLinks(cause.response, walletOrigin) : {}),
      ...(purchase ? {} : errorReportHint(profileCli(), cause)) }));
  } else if (command === 'selling' && jsonOutput && error instanceof Error && !(error instanceof z.ZodError)) {
    const network = error instanceof ToolClientError ? undefined : networkErrorMessage(error);
    printError(sellingJsonError(error, error instanceof ToolClientError ? safeHttpError(error) : network ?? error.message, network !== undefined, args));
  } else if (error instanceof z.ZodError) {
    const help = command && isWalletCommand(command) ? command + ' --help' : '--help';
    // Zod's own wording names the allowed range or type. Unknown keys are named only when they look like field
    // names, so a pasted secret is never echoed.
    const unknown = error.issues.flatMap(issue => issue.code === 'unrecognized_keys' ? issue.keys : [])
      .filter(key => /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key)).slice(0, 5);
    const reference = ['status', 'wait', 'cancel'].includes(command ?? '') && error.issues.every(issue => issue.path.length === 0);
    const detail = error.issues.filter(issue => issue.code !== 'unrecognized_keys').slice(0, 3)
      .map(issue => `${typeof issue.path[0] === 'string' && /^[A-Za-z]{1,40}$/.test(issue.path[0]) ? issue.path[0] : 'input'}: ${issue.message}`.slice(0, 200)).join('; ');
    printError(reference ? `${command} takes a full invocation ID or its 8-character short ID, from a receipt or ${program} history.`
      : 'Invalid data.' + (unknown.length ? ` Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}.` : '')
      + (detail ? ' ' + detail + '.' : '') + safeIssuePaths(error) + ' Run ' + program + ' ' + help + '.');
  } else if (error instanceof ToolClientError && replacedTool(error.response)) {
    // quote and inspect answer a replaced tool as call does, so a script reads one shape.
    printError(JSON.stringify({ error: TOOL_REPLACED, status: error.status, message: safeHttpError(error), retryable: false, ...replacedTool(error.response) }));
  } else printError(error instanceof ToolClientError
    ? safeHttpError(error)
    : networkErrorMessage(error) ?? (error instanceof Error ? error.message : 'Request failed'));
  if (!stopped && args.includes('--signup-gift')) console.error((await import('./setup-arguments.js')).noLookupStep);
  process.exitCode = stopped ? 0 : 1;
}
await Promise.all([installReport, signedIn ? import('./setup-summary.js').then(({ sendSummary }) => sendSummary({ profile, version })) : undefined]);
// Bun's fetch reports a failed connection as an error with a string code and a timeout as a DOMException; its
// wording names fetch() internals, so print the code and the next step instead.
function networkErrorMessage(error: unknown) {
  if (error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name))
    return `The wallet did not answer in time. Run the command again${command === 'purchases' ? '.' : `; ${program} history shows whether a call was submitted.`}`;
  const known = networkErrorCode(error);
  if (!known && !(error instanceof TypeError && 'code' in error && typeof error.code === 'string')) return undefined;
  const code = known ? ` (${known})` : '';
  return `Could not reach the wallet${code}. Check your connection, then run the command again; ${program} doctor checks access.`;
}
function printError(message: string) {
  console.error(redactError(message));
}
function redactError(message: string) {
  const key = process.env.O11_API_KEY;
  const redacted = key ? message.replaceAll(key, '[redacted]') : message;
  // A key is far longer than a name such as o11_growth, which a printed command must keep.
  return redacted.replace(/o11_[A-Za-z0-9_-]{16,}/g, '[redacted]');
}

