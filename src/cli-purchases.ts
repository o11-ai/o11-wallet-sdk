import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { purchaseChangeSchema, purchaseOperationSchemas, usdMicros, type PurchaseSummary } from './contracts/purchases.js';
import type { ToolClient } from './client.js';

export const purchaseActions = ['search', 'price', 'buy', 'get', 'list', 'update', 'cancel'] as const;
type Action = (typeof purchaseActions)[number];
const orderFlags = '[--order JSON|@FILE|@-] [--delivery JSON|@FILE|@- | --delivery-profile ID]';
export const purchaseUsage: Record<Action, string> = {
  search: 'purchases search QUERY [--max-price USD] [--limit 1-10]',
  price: 'purchases price SELLER [--order JSON|@FILE|@-] [--delivery JSON|@FILE|@- | --delivery-profile ID | --purchase PURCHASE_ID] [--test]',
  buy: `purchases buy SELLER --maximum USD [--price-id ID] ${orderFlags} [--resets never|period|month] [--auto-renew on|off] [--test] [--idempotency-key KEY]`,
  get: 'purchases get ID',
  list: 'purchases list [--open] [--cursor CURSOR]',
  update: 'purchases update ID [--maximum USD] [--resets never|period|month] [--auto-renew on|off] [--order JSON|@FILE|@- [--price-id ID]] [--pause | --resume] [--accept-price NEXT_TERMS_ID] [--report-problem TEXT | --problem-solved] [--operation-id UUID]',
  cancel: 'purchases cancel ID [--now]',
};

export const purchaseHelp = `${Object.values(purchaseUsage).map(usage => `  ${usage.replace('purchases ', '')}`).join('\n')}
  Find a seller with search, send its order to price, then pass the priceId to buy. If the price rises or the terms
  change, nothing is bought. price with no order shows what the seller sells.
  Without --price-id, the maximum is the only price limit. Sellers that quote each order give no priceId. For a
  quote, nothing is bought until the seller's price is accepted. Check it fits what the user asked for first.
  search also lists outside stores. Those are paid by a person on the store's own site.
  --maximum  The most it can cost, such as 20.00. Plans that can renew daily, monthly or yearly reset every billing
    period, so this is the most per period. For one total, use --resets never. Everything else has one total.
  --auto-renew  off unless you turn it on. Renewals stay within the maximum and the card's rules.
  --idempotency-key (buy) and --operation-id (update) make a retry safe. Without one, a new one is made and shown
    before it is sent. To retry, run the same command with the same one. Use a new one for anything new.
  Buying accepts the seller's terms for the user. Above the card's purchase limit, or with too little added money
  (price shows funding), it is refused and nothing is bought.
  --test  A test purchase from a seller your own workspace sells as. No money moves and it ends after 24 hours.
  --delivery-profile uses delivery details saved in o11. Only some sellers need delivery details.
  update --order replaces the whole order, to change its size or seats. Get its price first with
    price SELLER --order NEW_ORDER --purchase PURCHASE_ID, then add that priceId as --price-id. If that price rises or
    its terms change, nothing changes. --purchase uses the purchase's own delivery details, so leave those flags out.
  update --accept-price takes nextTermsId from get and accepts exactly that quote or new renewal price. Add
    --maximum if it's above your maximum. If the price changed since, nothing changes.
  update --problem-solved closes a problem you reported.
  cancel ends it when the paid period ends, or --now. One-time and paused purchases end now.
  list --open leaves out purchases that have ended. --cursor takes the nextCursor the last list printed.
  Exit code 2 means the purchase failed, or an older purchase still waits for a review in o11.
  Example: o11 purchases buy acme --order '{"offer":"pro"}' --price-id ID --maximum 20.00`;

const valueFlags: Record<Action, readonly string[]> = {
  search: ['--max-price', '--limit'], price: ['--order', '--delivery', '--delivery-profile', '--purchase'],
  buy: ['--price-id', '--maximum', '--order', '--delivery', '--delivery-profile', '--resets', '--auto-renew', '--idempotency-key'],
  get: [], list: ['--cursor'],
  update: ['--maximum', '--resets', '--auto-renew', '--order', '--price-id', '--accept-price', '--report-problem', '--operation-id'], cancel: [],
};
const switches: Record<Action, readonly string[]> = {
  search: [], price: ['--test'], buy: ['--test'], get: [], list: ['--open'], update: ['--pause', '--resume', '--problem-solved'], cancel: ['--now'],
};

/** Checks the words and flags only. Values are checked against the wallet's contract before anything is sent. */
export function purchaseArguments(args: readonly string[]) {
  const action = purchaseActions.find(name => name === args[0]);
  if (!action) throw new Error(`Use o11 purchases ${purchaseActions.join('|')}`);
  const usage = `Use o11 ${purchaseUsage[action]}`, words: string[] = [], given = new Map<string, string>();
  for (let index = 1; index < args.length; index++) {
    const flag = args[index]!;
    if (!flag.startsWith('-')) { words.push(flag); continue; }
    if (given.has(flag)) throw new Error(`Supply ${flag} once`);
    if (switches[action].includes(flag)) { given.set(flag, ''); continue; }
    if (!valueFlags[action].includes(flag)) throw new Error(usage);
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error(`Supply a value after ${flag}`);
    given.set(flag, value);
  }
  const named = action === 'list' ? words.length === 0 : action === 'search' ? words.length > 0 : words.length === 1;
  if (!named || action === 'buy' && !given.has('--maximum')) throw new Error(usage);
  if (given.get('--order') === '@-' && given.get('--delivery') === '@-') throw new Error('Only one of --order and --delivery can read stdin');
  return { action, words, given };
}

async function json(flag: string, value: string | undefined, stdin: () => Promise<string>): Promise<unknown> {
  if (value === undefined) return undefined;
  let text: string;
  try { text = value === '@-' ? await stdin() : value.startsWith('@') ? await readFile(value.slice(1), 'utf8') : value; }
  catch { throw new Error(`Could not read the file after ${flag}.`); }
  try { return JSON.parse(text.replace(/^﻿/, '')); }
  catch { throw new Error(`${flag} takes JSON, @FILE or @-.`); }
}
function onOff(value: string | undefined) {
  if (value === undefined) return undefined;
  if (value !== 'on' && value !== 'off') throw new Error('Use --auto-renew on or off');
  return value === 'on';
}

/** The answer to a purchase or change never arrived, or was a refusal. `retry` is the flag that repeats it safely. */
export class PurchaseRequestError extends Error {
  constructor(public readonly retry: { idempotencyKey: string } | { operationId: string }, public readonly cause: unknown) {
    super('The purchase request was not confirmed.');
    this.name = 'PurchaseRequestError';
  }
  get retryFlag() {
    return 'idempotencyKey' in this.retry ? `--idempotency-key ${this.retry.idempotencyKey}` : `--operation-id ${this.retry.operationId}`;
  }
}

const maximumOnly = 'No price ID was sent, so the maximum is the only price limit.';
const quoteRule = 'nothing is bought until the seller\'s price is accepted. Check it fits what the user asked for first.';

/** Only a purchase made before buying became automatic can still wait for a review in o11. */
function shown<Purchase extends PurchaseSummary>(purchase: Purchase) {
  return { result: { ...purchase, ...(purchase.approvalUrl
    ? { next: 'This older purchase waits for a review in o11. Check it again later.' } : {}) },
  exitCode: purchase.approvalUrl || purchase.outcome === 'failed' ? 2 : 0 };
}

type PurchaseClient = Pick<ToolClient, 'searchProducts' | 'purchasePrice' | 'purchase' | 'getPurchase' | 'purchases' | 'updatePurchase' | 'cancelPurchase'>;
type Io = { stdin: () => Promise<string>; notice: (line: string) => void };

/** Sends something that can't safely be repeated without its id, so a new id is shown before it is sent. */
async function once(retry: PurchaseRequestError['retry'], made: boolean, notice: Io['notice'], send: () => Promise<PurchaseSummary>) {
  const failed = (cause: unknown) => new PurchaseRequestError(retry, cause);
  if (made) notice(`o11: to retry this exact request, run it again with ${failed(undefined).retryFlag}.`);
  const { result, exitCode } = shown(await send().catch((error: unknown) => { throw failed(error); }));
  return { result: { ...result, ...retry }, exitCode };
}

export async function executePurchase(client: PurchaseClient, args: readonly string[], { stdin, notice }: Io): Promise<{ result: unknown; exitCode: number }> {
  const { action, words, given } = purchaseArguments(args), target = words[0];
  const readJson = (flag: string) => json(flag, given.get(flag), stdin);
  switch (action) {
    case 'search': {
      const maximum = given.get('--max-price'), limit = given.get('--limit');
      const input = purchaseOperationSchemas.search_products.parse({ query: words.join(' '), ...(limit === undefined ? {} : { limit: Number(limit) }),
        // Whole cents, rounded down, so nothing above the amount is listed.
        ...(maximum === undefined ? {} : { maxPriceMinor: (usdMicros(maximum) / 10_000n).toString() }) });
      return { result: await client.searchProducts(input), exitCode: 0 };
    }
    case 'price': {
      const input = purchaseOperationSchemas.get_purchase_price.parse({ seller: target, order: await readJson('--order'),
        delivery: await readJson('--delivery'), deliveryProfileId: given.get('--delivery-profile'), purchaseId: given.get('--purchase'), ...(given.has('--test') ? { test: true } : {}) });
      return { result: await client.purchasePrice(input), exitCode: 0 };
    }
    case 'buy': {
      const key = given.get('--idempotency-key'), idempotencyKey = key ?? crypto.randomUUID();
      const request = purchaseOperationSchemas.purchase.parse({ seller: target, order: await readJson('--order'),
        delivery: await readJson('--delivery'), deliveryProfileId: given.get('--delivery-profile'), idempotencyKey,
        maximumUsd: given.get('--maximum'), resets: given.get('--resets'), autoRenew: onOff(given.get('--auto-renew')), priceId: given.get('--price-id'), ...(given.has('--test') ? { test: true } : {}) });
      if (request.priceId) return once({ idempotencyKey }, key === undefined, notice, () => client.purchase(request));
      notice(`o11: ${maximumOnly} If the seller quotes this order, ${quoteRule}`);
      const bought = await once({ idempotencyKey }, key === undefined, notice, () => client.purchase(request));
      const quoted = bought.result.waitingFor.some(step => step === 'quote' || step === 'price');
      return { ...bought, result: { ...bought.result, note: quoted ? `${maximumOnly} This is a quote, so ${quoteRule}` : maximumOnly } };
    }
    case 'get': return shown(await client.getPurchase(z.uuid().parse(target)));
    case 'list': return { result: await client.purchases({ cursor: given.get('--cursor'), ...(given.has('--open') ? { open: true } : {}) }), exitCode: 0 };
    case 'update': {
      const id = z.uuid().parse(target), saved = given.get('--operation-id'), operationId = saved === undefined ? crypto.randomUUID() : z.uuid().parse(saved);
      const on = (flag: string) => given.has(flag) ? true : undefined;
      const change = purchaseChangeSchema.parse({ maximumUsd: given.get('--maximum'), resets: given.get('--resets'), autoRenew: onOff(given.get('--auto-renew')),
        order: await readJson('--order'), priceId: given.get('--price-id'), pause: on('--pause'), resume: on('--resume'),
        acceptNextPrice: given.get('--accept-price'), reportProblem: given.get('--report-problem'), problemSolved: on('--problem-solved') });
      return once({ operationId }, saved === undefined, notice, () => client.updatePurchase({ id, operationId, change }));
    }
    case 'cancel': return shown(await client.cancelPurchase(z.uuid().parse(target), given.has('--now') ? 'now' : 'period_end'));
  }
}
