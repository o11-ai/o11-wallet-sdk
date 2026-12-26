import { z } from 'zod';
import { maximumTopUpCents, minimumTopUpCents } from './contracts/top-up-limits.js';

// The wallet adds addFundsUrl to INSUFFICIENT_BALANCE and dashboardUrl to a card limit only a person can raise
// (public-api-errors.ts). A link is printed only when it is a plain http(s) address on the wallet this CLI uses.
const walletLink = z.url({ protocol: /^https?$/ }).max(2000);
const link = (response: unknown, key: 'addFundsUrl' | 'dashboardUrl', walletOrigin: string | undefined) => {
  if (!walletOrigin || typeof response !== 'object' || response === null || !(key in response)) return undefined;
  const value: unknown = Reflect.get(response, key);
  // URL parsing would silently drop tabs and newlines; a link carrying any control character is refused instead.
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f-\u009f]/.test(value) || !walletLink.safeParse(value).success) return undefined;
  const url = new URL(value);
  return url.origin === walletOrigin ? url.href : undefined;
};

/** The wallet's funding links, for JSON error output. A malformed or foreign link is dropped on its own. */
export function fundingLinks(response: unknown, walletOrigin: string | undefined) {
  const addFundsUrl = link(response, 'addFundsUrl', walletOrigin), dashboardUrl = link(response, 'dashboardUrl', walletOrigin);
  return { ...(addFundsUrl ? { addFundsUrl } : {}), ...(dashboardUrl ? { dashboardUrl } : {}) };
}
// The checkout amount the wallet suggests with a funding refusal (funding-advice.ts): whole cents within topup's limits.
const suggestedAmount = z.object({ topUpAmountCents: z.number().int().min(minimumTopUpCents).max(maximumTopUpCents) });
const usd = (cents: number) => cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);

/** The next step for a 402 or a card limit, with the link to share with the person who can act on it. */
export function fundingNextStep(response: unknown, cli: string, walletOrigin: string | undefined) {
  const { addFundsUrl, dashboardUrl } = fundingLinks(response, walletOrigin);
  // A wallet that suggests an amount already says what to do, with the default profile's command; only another
  // profile changes the command, so only then is it repeated with that profile.
  const suggested = suggestedAmount.safeParse(response);
  if (addFundsUrl && suggested.success) return cli.includes(' --profile ')
    ? `With this profile: ${cli} topup ${usd(suggested.data.topUpAmountCents)} --no-open --no-wait` : '';
  // The topup link can be paid without signing in; the billing page asks the person to sign in first.
  if (addFundsUrl) return `Run ${cli} topup AMOUNT (USD) --no-open --no-wait for a payment link to share: it can be paid without signing in. Or add funds at ${addFundsUrl}. Then retry.`;
  if (dashboardUrl) return `A person can raise this card's limit at ${dashboardUrl}. Then retry.`;
  return undefined;
}
