# Stripe (billing and payouts)

Reach it through a Stripe MCP server or the `stripe` CLI with a restricted key that can only read, which the person
already set up. Live mode only for production; never use a key that can write. Paddle, Chargebee and Adyen work the
same way.

## Look at
- **Failed payments:** charges and payment intents that failed in the window, grouped by `failure_code` and
  `decline_code`, against the comparison window.
- **Stuck payments:** payment intents left in `requires_action` or `requires_payment_method`, checkout sessions that
  expired, against how many succeeded.
- **Subscriptions:** `invoice.payment_failed`, subscriptions moved to `past_due` or `unpaid`, and dunning outcomes.
- **Payouts and transfers:** failed or reversed payouts and transfers, with `failure_code`.
- **Webhooks:** each endpoint's failed deliveries and the events still pending, by event type. A failing webhook means
  the product never learned about a payment.
- **Disputes and refunds:** new disputes by reason; refund spikes.
- **Match with the product:** for a sample of failed or pending events, check the product's own record (read-only
  database) says the same. A payment Stripe shows as paid that the product shows as unpaid is High.

## Bounded queries
List with `created[gte]` and `created[lte]` set to the window and `limit=100`, paging only as far as needed; use the
Search API (`status:'failed' AND created>...`) where it exists. Count and group; never copy card, bank, name or email
fields into notes.

## Common false alarms
- Declines such as `insufficient_funds`, `card_declined` or `expired_card` are customers' banks, not bugs, unless one
  code jumps against the comparison window or one integration path has most of them.
- Radar blocks the team set up on purpose.
- Test-mode objects mixed into results: check `livemode`.
- Webhook retries that later succeeded: count the endpoint's final state per event.

Never refund, retry, capture, cancel, resend a webhook or change a setting, even when it would help a customer.
