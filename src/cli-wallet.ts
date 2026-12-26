import { z } from "zod";
import { readFile } from "node:fs/promises";
import { publicOperationSchemas, stripeCheckoutUrlSchema } from "./contracts/public-api.js";
import { maximumTopUpCents, minimumTopUpCents } from "./contracts/top-up-limits.js";
import { accountOperationSchemas, accountRequestMaxWaitSeconds, accountRequestMinutes } from "./contracts/accounts.js";

const topUpUsage = "Use o11 topup [AMOUNT|-a AMOUNT] [--no-open] [--request-id UUID] [--no-wait|--wait-ms MILLISECONDS]. Omit AMOUNT to read funding limits.";
export function topUpArguments(args: string[]) {
  let amount: string | undefined, noBrowser = false, requestId: string | undefined;
  let noWait = false, waitMs: number | undefined;
  for (let index = 0; index < args.length; index++) {
    const flag = args[index]!;
    if (['--no-browser', '--no-open'].includes(flag) && !noBrowser) { noBrowser = true; continue; }
    if (flag === '--no-wait' && !noWait && waitMs === undefined) { noWait = true; continue; }
    if (flag === '--wait-ms' && waitMs === undefined && !noWait) {
      const value = args[++index];
      if (!value || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 3_600_000) throw new Error(topUpUsage);
      waitMs = Number(value); continue;
    }
    if (flag === '--request-id' && !requestId) { requestId = z.uuid().parse(args[++index]); continue; }
    if (flag === '-a' || flag === '--amount') {
      if (amount !== undefined) throw new Error(topUpUsage);
      amount = args[++index];
      if (!amount) throw new Error(topUpUsage);
    } else if (index === 0 && !flag.startsWith('-') && amount === undefined) amount = flag;
    else throw new Error(topUpUsage);
  }
  if (amount === undefined) {
    if (requestId || noBrowser || noWait || waitMs !== undefined) throw new Error(topUpUsage);
    return { amountCents: undefined, noBrowser, requestId: undefined };
  }
  if (amount.length > 80 || !/^(0|[1-9]\d{0,6})(\.\d+)?$/.test(amount)) throw new Error(topUpUsage);
  const [whole = "0", fraction = ""] = amount.split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, '0')) + (Number(fraction[2] ?? '0') >= 5 ? 1n : 0n);
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(topUpUsage);
  const amountCents = Number(cents);
  if (!publicOperationSchemas.topup.safeParse({ amountCents, requestId: requestId ?? "00000000-0000-4000-8000-000000000000" }).success)
    throw new Error(`Enter USD ${(minimumTopUpCents / 100).toFixed(2)}–${(maximumTopUpCents / 100).toFixed(2)} after rounding to the nearest cent.`);
  return { amountCents, noBrowser, requestId: requestId ?? crypto.randomUUID(), ...(noWait ? { noWait: true } : {}), ...(waitMs !== undefined ? { waitMs } : {}) };
}

export function checkoutBrowserCommand(value: string, platform = process.platform): string[] {
  const url = stripeCheckoutUrlSchema.parse(value);
  return platform === "darwin" ? ["open", url] : platform === "win32"
    ? ["rundll32", "url.dll,FileProtocolHandler", url] : ["xdg-open", url];
}

export async function openCheckout(value: string, noBrowser: boolean) {
  const command = checkoutBrowserCommand(value);
  if (noBrowser) return false;
  try {
    const child = Bun.spawn(command, { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([child.exited.then(code => code === 0), new Promise<boolean>(resolve => {
        timer = setTimeout(() => { child.unref(); resolve(true); }, 1500);
      })]);
    } finally { clearTimeout(timer); }
  } catch { return false; }
}

const connectionsUsage = 'Use o11 connections [PROVIDER] or o11 connections --provider PROVIDER';
/** `connections e2b`, `connections --provider e2b` and `connections -p e2b` name one provider; no argument lists every account. */
export function connectionsArguments(args: string[]) {
  let provider: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    const value = arg === '--provider' || arg === '-p' ? args[++index]
      : arg.startsWith('--provider=') ? arg.slice('--provider='.length) : arg.startsWith('-') ? undefined : arg;
    if (!value || value.startsWith('-') || provider !== undefined && provider !== value) throw new Error(connectionsUsage);
    provider = value;
  }
  return provider;
}

/** An account connected on the Accounts page is on no card until someone adds it, so an empty list is not "not connected". */
export function noConnectionsHint(cli: string, provider?: string) {
  return `No provider account is on this card. One connected in the wallet still has to be added to the card: run ${cli} accounts connect ${provider ?? 'PROVIDER'}, which finds it and gives the link.`;
}

const accountsUsage = 'Use o11 accounts connect PROVIDER [--scope personal|team] [--permission ID] [--task TEXT] [--credentials FILE|-] [--wait], '
  + 'o11 accounts status REQUEST_ID [--wait], o11 accounts update ACCOUNT_ID [--resource ID] [--scope personal|team] [--add-card ID] [--remove-card ID], '
  + 'o11 accounts reconnect ACCOUNT_ID [--permission ID] [--task TEXT] [--credentials FILE|-] [--wait], o11 accounts check ACCOUNT_ID, '
  + 'o11 accounts restore ACCOUNT_ID, or o11 accounts remove ACCOUNT_ID';
type AccountCommand = { operation: keyof typeof accountOperationSchemas; input: Record<string, unknown>; credentials?: string; wait: boolean };
const accountFlags = ['--scope', '--permission', '--task', '--credentials', '--resource', '--add-card', '--remove-card'];
/** `o11 accounts`: connect, check, change and remove provider accounts with no wallet page (accounts.ts in tool-contracts). */
export function accountsArguments(args: string[]): AccountCommand {
  const [action, id, ...rest] = args;
  if (!id || id.startsWith('-')) throw new Error(accountsUsage);
  const flags: Record<string, string[]> = {};
  let wait = false;
  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index]!;
    if (flag === '--wait') { wait = true; continue; }
    const value = rest[++index];
    if (!accountFlags.includes(flag) || value === undefined || value.startsWith('--')) throw new Error(accountsUsage);
    (flags[flag] ??= []).push(value);
  }
  const one = (flag: string) => { const values = flags[flag]; if (values && values.length > 1) throw new Error(accountsUsage); return values?.[0]; };
  const allowed = (names: string[]) => {
    if (Object.keys(flags).some(flag => !names.includes(flag)) || wait && !['connect', 'status', 'reconnect'].includes(action ?? '')) throw new Error(accountsUsage);
  };
  if (action === 'connect') {
    allowed(['--scope', '--permission', '--task', '--credentials']);
    const input = { provider: id, scope: one('--scope'), permission: one('--permission'), task: one('--task') };
    accountOperationSchemas.connect_account.parse(input);
    return { operation: 'connect_account', input, credentials: one('--credentials'), wait };
  }
  if (action === 'status') {
    allowed([]);
    return { operation: 'connect_account', input: accountOperationSchemas.connect_account.parse({ requestId: id }), wait };
  }
  if (action === 'update') {
    allowed(['--resource', '--scope', '--add-card', '--remove-card']);
    return { operation: 'update_account', wait, input: accountOperationSchemas.update_account.parse({ connectionId: id, resourceId: one('--resource'),
      scope: one('--scope'), addCardIds: flags['--add-card'], removeCardIds: flags['--remove-card'] }) };
  }
  if (action === 'reconnect') {
    allowed(['--permission', '--task', '--credentials']);
    const input = { connectionId: id, permission: one('--permission'), task: one('--task') };
    accountOperationSchemas.reconnect_account.parse(input);
    return { operation: 'reconnect_account', input, credentials: one('--credentials'), wait };
  }
  if (action === 'check' || action === 'restore') {
    allowed([]);
    const operation = action === 'check' ? 'check_account' as const : 'restore_account' as const;
    return { operation, input: accountOperationSchemas[operation].parse({ connectionId: id }), wait };
  }
  if (action === 'remove') {
    allowed([]);
    return { operation: 'remove_account', input: accountOperationSchemas.remove_account.parse({ connectionId: id }), wait };
  }
  throw new Error(accountsUsage);
}

type AccountClient = {
  accountOperation(operation: keyof typeof accountOperationSchemas, input: Record<string, unknown>): Promise<{ status?: string } & Record<string, unknown>>;
};
const pendingAccount = new Set(['waiting', 'signing_in']);
/**
 * Runs `o11 accounts`. A key is read from a JSON file or stdin, never from an argument. `--wait` prints the link to
 * stderr and holds until the person finishes (each read waits up to 30 seconds on the server).
 */
export async function runAccounts(client: AccountClient, args: string[], log: (line: string) => void) {
  const command = accountsArguments(args);
  const input = { ...command.input };
  if (command.credentials) {
    const text = command.credentials === '-' ? await Bun.stdin.text() : await readFile(command.credentials, 'utf8');
    input.credentials = z.record(z.string(), z.string()).parse(JSON.parse(text));
  }
  let result = await client.accountOperation(command.operation, input);
  if (!command.wait || typeof result.requestId !== 'string') return result;
  const existing = z.array(z.object({ connectionId: z.string(), name: z.string(), onCard: z.boolean() })).catch([]).parse(result.existingAccounts ?? []);
  const ready = existing.find(account => account.onCard);
  // Already on this card: nothing for the person to do.
  if (ready) { log(`Already connected on this card: ${ready.name} (${ready.connectionId})`); return result; }
  if (typeof result.url === 'string' && pendingAccount.has(result.status ?? ''))
    log(existing.length ? `You already connected ${existing[0]!.name}. Open this link to add it to this card, or connect another: ${result.url}`
      : `Open this link to ${command.operation === 'reconnect_account' ? 'reconnect' : 'connect'} the account: ${result.url}`);
  const deadline = Date.now() + accountRequestMinutes * 60_000;
  while (pendingAccount.has(result.status ?? '') && Date.now() < deadline)
    result = await client.accountOperation('connect_account', { requestId: result.requestId, waitSeconds: accountRequestMaxWaitSeconds });
  return result;
}
