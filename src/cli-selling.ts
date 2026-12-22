import { readFile } from 'node:fs/promises';
import { sellingOperationSchemas, type SellingOperation } from './contracts/selling.js';

/**
 * `o11 selling`: the seller pages without a browser, for a connection with Manage selling (selling.ts in tool-contracts).
 * Each action is one wallet operation; values are checked against its contract before anything is sent.
 */
const json = 'JSON|@FILE|@-';
const actions = {
  list: { operation: 'seller_listings', usage: 'list' },
  show: { operation: 'seller_listing', usage: 'show ID' },
  orders: { operation: 'seller_orders', usage: 'orders ID [--order-id ORDER_ID] [--all] [--cursor CURSOR]' },
  buyers: { operation: 'seller_buyers', usage: 'buyers ID [--cursor CURSOR]' },
  payouts: { operation: 'seller_payouts', usage: 'payouts [--statement ID]' },
  activity: { operation: 'seller_activity', usage: 'activity PROVIDER_ID --view changes|analytics|failed_calls [--days 7|30|90]' },
  link: { operation: 'seller_link', usage: 'link payout_setup|payout_dashboard|secrets|listing [ID]' },
  create: { operation: 'create_listing', usage: 'create ID --name NAME --website URL [--description TEXT] [--logo URL]' },
  update: { operation: 'update_listing', usage: `update ID [--name NAME] [--website URL] [--description TEXT] [--logo URL|none] | --setup ${json} | --offer ${json} | --price-list URL|none [--seen VERSION]` },
  test: { operation: 'test_listing', usage: `test ID [--order ${json}] [--delivery ${json}]` },
  verify: { operation: 'verify_listing', usage: 'verify ID' },
  submit: { operation: 'submit_listing', usage: 'submit ID --hash DRAFT_HASH' },
  'sync-payouts': { operation: 'sync_payouts', usage: 'sync-payouts' },
  pause: { operation: 'pause_listing', usage: 'pause ID' },
  resume: { operation: 'pause_listing', usage: 'resume ID' },
  delete: { operation: 'delete_listing', usage: 'delete ID --confirm [--offer OFFER_ID | --draft] [--seen VERSION]' },
  order: { operation: 'change_order', usage: `order ID ORDER_ID --seen VERSION --change ${json} [--request-id UUID]` },
  block: { operation: 'block_buyer', usage: 'block ID BUYER_ID --reason TEXT' },
  unblock: { operation: 'block_buyer', usage: 'unblock ID BUYER_ID' },
} as const satisfies Record<string, { operation: SellingOperation; usage: string }>;
type Action = keyof typeof actions;
const switches = new Set(['--all', '--confirm', '--draft']);
/** Flags that take JSON. delete --offer is an offer ID, so only these actions read them. */
const jsonFlags: Partial<Record<Action, readonly string[]>> = { update: ['--setup', '--offer'], test: ['--order', '--delivery'], order: ['--change'] };

export const sellingHelp = `  Products, orders and payouts for an agent that already uses this wallet. To list an API, or to do everything a
  seller can from one CLI, use o11-provider: https://docs.o11.ai/providers/#cli-commands
${Object.values(actions).map(action => `  ${action.usage}`).join('\n')}
  Needs Manage selling on this connection, and a workspace owner or admin. show prints setupVersion, draftHash and
  each offer's version: pass one as --seen so nothing overwrites a newer change, and draftHash to submit.
  update changes one thing: profile flags, --setup (saved as a draft), one --offer, or --price-list.
  order acts on one order (--change '{"action":"deliver","message":"Sent"}'); read it with orders ID --order-id ORDER_ID
  for its version. Without --request-id a new one is made and shown first; reuse it only to retry the same change.
  link gives the person a seller page for payout setup, the Stripe dashboard or secrets. Those stay on the page.`;

type Command = { operation: SellingOperation; input: Record<string, unknown>; given: ReadonlyMap<string, string>; madeRequestId?: string };
const usageError = (action?: Action) => new Error(action ? `Use o11 selling ${actions[action].usage}` : `Use o11 selling ${Object.keys(actions).join('|')}`);

async function readJson(flag: string, value: string, stdin: () => Promise<string>): Promise<unknown> {
  try { return JSON.parse(value === '@-' ? await stdin() : value.startsWith('@') ? await readFile(value.slice(1), 'utf8') : value); }
  catch { throw new Error(`${flag} takes JSON, @FILE or @-.`); }
}

/**
 * Checks the words and flags, then the operation's own contract. `bodies` holds the JSON flags already read; without
 * it (the argument check before anything runs) each given JSON flag stands in as an empty object.
 */
export function sellingArguments(args: readonly string[], bodies?: ReadonlyMap<string, unknown>): Command {
  const action = Object.hasOwn(actions, args[0] ?? '') ? args[0] as Action : undefined;
  if (!action) throw usageError();
  const words: string[] = [], given = new Map<string, string>(), flags = new Set(actions[action].usage.match(/--[a-z-]+/g));
  for (let index = 1; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith('--')) { words.push(arg); continue; }
    if (!flags.has(arg) || given.has(arg)) throw usageError(action);
    const value = switches.has(arg) ? 'true' : args[++index];
    if (value === undefined || value.startsWith('--')) throw usageError(action);
    given.set(arg, value);
  }
  const [id, second] = words, flag = (name: string) => given.get(name);
  const none = (value: string | undefined) => value === 'none' ? null : value;
  const body = (name: string) => flag(name) === undefined ? undefined : bodies ? bodies.get(name) : {};
  const days = flag('--days');
  const inputs: Record<Action, () => Record<string, unknown>> = {
    list: () => ({}), show: () => ({ id }), verify: () => ({ id }), 'sync-payouts': () => ({}),
    orders: () => ({ id, orderId: flag('--order-id'), all: given.has('--all') || undefined, cursor: flag('--cursor') }),
    buyers: () => ({ id, cursor: flag('--cursor') }),
    payouts: () => ({ statementId: flag('--statement') }),
    activity: () => ({ providerId: id, view: flag('--view'), days: days === undefined ? undefined : Number(days) }),
    link: () => ({ to: id, listingId: second }),
    create: () => ({ id, name: flag('--name'), website: flag('--website'), description: flag('--description'), logoUrl: flag('--logo') }),
    update: () => ({ id, name: flag('--name'), website: flag('--website'), description: flag('--description'), logoUrl: none(flag('--logo')),
      setup: body('--setup'), offer: body('--offer'), priceListUrl: none(flag('--price-list')), seen: flag('--seen') }),
    test: () => ({ id, order: body('--order'), delivery: body('--delivery') }),
    submit: () => ({ id, hash: flag('--hash') }),
    pause: () => ({ id, paused: true }), resume: () => ({ id, paused: false }),
    delete: () => ({ id, confirm: given.has('--confirm') || undefined, offerId: flag('--offer'), draft: given.has('--draft') || undefined, seen: flag('--seen') }),
    order: () => ({ id, orderId: second, seen: flag('--seen'), change: body('--change'), requestId: flag('--request-id') }),
    block: () => ({ id, buyerId: second, blocked: true, reason: flag('--reason') }),
    unblock: () => ({ id, buyerId: second, blocked: false }),
  };
  const positional = (actions[action].usage.match(/^\S+((?: [A-Z_]+)*)/)?.[1] ?? '').trim().split(' ').filter(Boolean).length;
  if (words.length > Math.max(positional, action === 'link' ? 2 : 0)) throw usageError(action);
  const input = Object.fromEntries(Object.entries(inputs[action]()).filter(([, value]) => value !== undefined));
  const operation = actions[action].operation;
  let madeRequestId: string | undefined;
  if (operation === 'change_order' && input.requestId === undefined) input.requestId = madeRequestId = crypto.randomUUID();
  const checked = sellingOperationSchemas[operation].safeParse(input);
  if (!checked.success) throw new Error(`${checked.error.issues[0]?.message ?? 'Check the inputs'}. Use o11 selling ${actions[action].usage}`);
  return { operation, input, given, ...(madeRequestId ? { madeRequestId } : {}) };
}

type SellingClient = { sellingOperation(operation: SellingOperation, input: Record<string, unknown>): Promise<unknown> };
/** Runs `o11 selling`. JSON flags read a value, a file or stdin; a made request ID is printed before anything is sent. */
export async function runSelling(client: SellingClient, args: readonly string[], io: { stdin: () => Promise<string>; notice: (line: string) => void }) {
  const { given } = sellingArguments(args), bodies = new Map<string, unknown>();
  const reads = (jsonFlags[args[0] as Action] ?? []).filter(flag => given.has(flag));
  if (reads.filter(flag => given.get(flag) === '@-').length > 1) throw new Error('Only one JSON flag can read stdin.');
  for (const flag of reads) bodies.set(flag, await readJson(flag, given.get(flag)!, io.stdin));
  const command = sellingArguments(args, bodies);
  if (command.madeRequestId) io.notice(`Request ID ${command.madeRequestId}. To retry this same change, add --request-id ${command.madeRequestId}.`);
  return client.sellingOperation(command.operation, command.input);
}
