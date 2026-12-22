import { billingOperationSchemas, type BillingOperation } from './contracts/billing.js';
import { dollarsToMicros } from './contracts/money.js';
import { ToolClientError, UnreadableAnswerError } from './client-errors.js';
import { connectionFailed } from './network-error.js';

/**
 * `o11 billing`: wallets, funding, saved cards, auto-reload, allowances and card lifecycle with no browser
 * (billing.ts in tool-contracts). Reads need only this connection's wallets; changes need Manage billing. Amounts are
 * typed in USD and sent in the operation's own unit. Each action is checked against its contract before it is sent.
 */
type Action = { operation: BillingOperation; usage: string; words: readonly string[]; build?: (values: Values) => Record<string, unknown> };
type Values = Record<string, string | string[] | boolean | undefined>;
const wallet = (values: Values) => values['--wallet'] === undefined ? {} : { walletId: values['--wallet'] };
const cents = (usd: unknown) => Number(dollarsToMicros(String(usd)) / 10_000n);
const micros = (usd: unknown) => dollarsToMicros(String(usd)).toString();
const requestId = (values: Values) => ({ requestId: values['--request-id'] ?? crypto.randomUUID() });

const actions: Record<string, Action> = {
  wallets: { operation: 'list_wallets', usage: 'wallets', words: [] },
  members: { operation: 'wallet_members', usage: 'members [--wallet ID]', words: [], build: wallet },
  activity: { operation: 'billing_activity', usage: 'activity [--wallet ID] [--cursor CURSOR]', words: [],
    build: values => ({ ...wallet(values), ...(values['--cursor'] ? { cursor: values['--cursor'] } : {}) }) },
  methods: { operation: 'payment_methods', usage: 'methods [--wallet ID]', words: [], build: wallet },
  'auto-reload': { operation: 'auto_reload', usage: 'auto-reload [--wallet ID]', words: [], build: wallet },
  allowances: { operation: 'allowances', usage: 'allowances [--wallet ID]', words: [], build: wallet },
  'add-method': { operation: 'add_payment_method', usage: 'add-method [--wallet ID]', words: [], build: wallet },
  'request-increase': { operation: 'request_allowance_increase', usage: 'request-increase USD', words: ['usd'],
    build: values => ({ amountMicros: micros(values.usd) }) },
  'create-wallet': { operation: 'create_wallet', usage: 'create-wallet NAME [--manager MEMBER_ID] [--request-id UUID]', words: ['name'],
    build: values => ({ ...requestId(values), name: values.name, ...(values['--manager'] ? { assignedMemberId: values['--manager'] } : {}) }) },
  'update-wallet': { operation: 'update_wallet', usage: 'update-wallet WALLET_ID [--name NAME] [--status active|suspended|archived] [--manager MEMBER_ID|none]',
    words: ['walletId'], build: values => ({ walletId: values.walletId, name: values['--name'], status: values['--status'],
      ...(values['--manager'] === undefined ? {} : { assignedMemberId: values['--manager'] === 'none' ? null : values['--manager'] }) }) },
  move: { operation: 'move_funds', usage: 'move USD --from WALLET_ID --to WALLET_ID [--request-id UUID]', words: ['usd'],
    build: values => ({ ...requestId(values), fromWalletId: values['--from'], toWalletId: values['--to'], amountMicros: micros(values.usd) }) },
  access: { operation: 'set_wallet_access', usage: 'access WALLET_ID MEMBER_ID viewer|spender|manager|none', words: ['walletId', 'memberId', 'role'],
    build: values => ({ walletId: values.walletId, memberId: values.memberId, role: values.role === 'none' ? null : values.role }) },
  'set-auto-reload': { operation: 'set_auto_reload', usage: 'set-auto-reload on|off --threshold USD --amount USD [--wallet ID]', words: ['state'],
    build: values => ({ ...wallet(values), enabled: values.state === 'on' ? true : values.state === 'off' ? false : values.state,
      thresholdCents: cents(values['--threshold']), amountCents: cents(values['--amount']) }) },
  'default-method': { operation: 'set_default_payment_method', usage: 'default-method PAYMENT_METHOD_ID [--wallet ID]', words: ['paymentMethodId'],
    build: values => ({ ...wallet(values), paymentMethodId: values.paymentMethodId }) },
  'remove-method': { operation: 'remove_payment_method', usage: 'remove-method PAYMENT_METHOD_ID [--wallet ID]', words: ['paymentMethodId'],
    build: values => ({ ...wallet(values), paymentMethodId: values.paymentMethodId }) },
  pay: { operation: 'pay_with_saved_card', usage: 'pay USD [--wallet ID] [--request-id UUID]', words: ['usd'],
    build: values => ({ ...wallet(values), ...requestId(values), amountCents: cents(values.usd) }) },
  'close-card': { operation: 'close_card', usage: 'close-card CARD_ID --confirm', words: ['id'],
    build: values => ({ id: values.id, confirm: values['--confirm'] === true ? true : undefined }) },
  'issue-card': { operation: 'issue_card', usage: 'issue-card EMAIL --name NAME --limit USD [--cadence once|daily|weekly|monthly] [--tool ID ...] [--wallet ID] [--request-id UUID]',
    words: ['email'], build: values => ({ ...wallet(values), ...requestId(values), email: values.email, name: values['--name'],
      limitMicros: micros(values['--limit']), ...(values['--cadence'] ? { cadence: values['--cadence'] } : {}),
      ...(values['--tool'] ? { toolIds: values['--tool'] } : {}) }) },
  'resend-invite': { operation: 'resend_card_invitation', usage: 'resend-invite CARD_ID', words: ['id'] },
  details: { operation: 'billing_details', usage: 'details [--wallet ID]', words: [], build: wallet },
  'set-details': { operation: 'set_billing_details',
    usage: 'set-details --name LEGAL_NAME --line1 TEXT --city CITY --country CC [--line2 TEXT] [--postal CODE] [--region TEXT] [--tax-type eu_vat|gb_vat|us_ein|... --tax-id VALUE|none] [--email EMAIL|none] [--wallet ID]',
    words: [], build: values => ({ ...wallet(values), legalName: values['--name'],
      address: { line1: values['--line1'], line2: values['--line2'], city: values['--city'], postalCode: values['--postal'],
        region: values['--region'], country: values['--country'] },
      ...(values['--tax-id'] === 'none' ? { taxId: null } : values['--tax-id'] !== undefined ? { taxId: { type: values['--tax-type'], value: values['--tax-id'] } } : {}),
      ...(values['--email'] === 'none' ? { invoiceEmail: null } : values['--email'] !== undefined ? { invoiceEmail: values['--email'] } : {}) }) },
  invoices: { operation: 'invoices', usage: 'invoices [--wallet ID] [--cursor CURSOR]', words: [],
    build: values => ({ ...wallet(values), ...(values['--cursor'] ? { cursor: values['--cursor'] } : {}) }) },
  invoice: { operation: 'invoice_link', usage: 'invoice INVOICE_ID', words: ['id'] },
  'resend-invoice': { operation: 'resend_invoice', usage: 'resend-invoice INVOICE_ID', words: ['id'] },
  'lower-allowance': { operation: 'lower_allowance', usage: 'lower-allowance ALLOWANCE_ID [--limit USD] [--status paused|closed]', words: ['id'],
    build: values => ({ id: values.id, limitMicros: values['--limit'] === undefined ? undefined : micros(values['--limit']), status: values['--status'] }) },
  approve: { operation: 'decide_allowance_request', usage: 'approve REQUEST_ID', words: ['id'], build: values => ({ id: values.id, approve: true }) },
  deny: { operation: 'decide_allowance_request', usage: 'deny REQUEST_ID', words: ['id'], build: values => ({ id: values.id, approve: false }) },
};
const switches = new Set(['--confirm']);
const repeated = new Set(['--tool']);

export const billingHelp = `${Object.values(actions).map(action => `  ${action.usage}`).join('\n')}
  Reads need only this connection's wallets. Changes need Manage billing on this connection and your own wallet role.
  add-method and request-increase print a link for the person. pay without Manage billing prints a checkout link.
  lower-allowance only lowers, pauses or closes one; o11 links allowances is where a person raises or resumes it.
  Without --request-id a new one is made; pass the printed one to retry without paying or moving twice.`;

const usageError = (name?: string) => new Error(name && actions[name] ? `Use o11 billing ${actions[name].usage}`
  : `Use o11 billing ${Object.keys(actions).join('|')}`);

/** Checks the words and flags, then the operation's own contract. */
export function billingArguments(args: readonly string[]): { operation: BillingOperation; input: Record<string, unknown> } {
  const name = args[0] ?? '', action = Object.hasOwn(actions, name) ? actions[name]! : undefined;
  if (!action) throw usageError();
  const allowed = new Set(action.usage.match(/--[a-z0-9-]+/g)), values: Values = {}, words: string[] = [];
  for (let index = 1; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith('--')) { words.push(arg); continue; }
    if (!allowed.has(arg)) throw usageError(name);
    if (switches.has(arg)) { values[arg] = true; continue; }
    const value = args[++index];
    if (value === undefined || value.startsWith('--')) throw usageError(name);
    if (repeated.has(arg)) values[arg] = [...(values[arg] as string[] | undefined ?? []), value];
    else if (values[arg] !== undefined) throw usageError(name);
    else values[arg] = value;
  }
  if (words.length !== action.words.length) throw usageError(name);
  action.words.forEach((word, index) => { values[word] = words[index]; });
  let input: Record<string, unknown>;
  try { input = action.build ? action.build(values) : Object.fromEntries(action.words.map(word => [word, values[word]])); }
  catch { throw usageError(name); }
  const defined = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
  billingOperationSchemas[action.operation].parse(defined);
  return { operation: action.operation, input: defined };
}

/**
 * A payment, move or card whose answer was lost may have gone through. Running the plain command again would make a new
 * request, so the error gives the command that repeats this one. Other failures, and changes without an ID, pass as is.
 */
export function billingRetry(error: unknown, args: readonly string[], input: Record<string, unknown>, command: (args: string[]) => string): unknown {
  const lost = connectionFailed(error) || error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name)
    || error instanceof UnreadableAnswerError
    // PROVIDER_ERROR is the card processor not answering: the wallet keeps that payment open, because it may have charged.
    || error instanceof ToolClientError && (error.status === 408 || error.status >= 500
      || (error.response as { error?: unknown } | null)?.error === 'PROVIDER_ERROR');
  if (!lost || typeof input.requestId !== 'string') return error;
  const at = args.indexOf('--request-id'), own = at < 0 ? [...args] : [...args.slice(0, at), ...args.slice(at + 2)];
  return new Error(`o11 did not confirm this, so it may have gone through. Don't start a new one. To check and finish the same request, run ${command([...own, '--request-id', input.requestId])}`, { cause: error });
}
