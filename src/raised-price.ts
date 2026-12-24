import { z } from 'zod';

const micros = z.string().regex(/^\d{1,15}$/);
const raisedPriceSchema = z.object({ reason: z.literal('PRICE_RAISED'), shownPriceMicros: micros.optional(), newPriceMicros: micros, chargedMicros: micros,
  nextAction: z.enum(['repeat_call', 'raise_max_cost', 'quote_again']), requiredMaxCostMicros: micros.optional(), retryable: z.boolean() });

/** The wallet refused a call because the supplier raised its price above the one shown: both prices (the old one only while it can be worked out), what accepts the new one, and the maximum that covers it. */
export function raisedPrice(response: unknown) {
  const parsed = raisedPriceSchema.safeParse(response);
  return parsed.success ? parsed.data : undefined;
}

/** How the same command accepts it. `invoke` reads its maximum from the request, which the wallet's own message names. */
export const raisedPriceStep = (price: NonNullable<ReturnType<typeof raisedPrice>>, command: string | undefined) =>
  price.nextAction === 'raise_max_cost' && command !== 'invoke' ? ` Rerun with --max-cost-micros ${price.requiredMaxCostMicros}.` : '';
