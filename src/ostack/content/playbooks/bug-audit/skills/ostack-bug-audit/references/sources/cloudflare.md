# Cloudflare (edge, Workers, queues, D1)

Reach it through a Cloudflare MCP server or the GraphQL Analytics API with a token the person already set up
(Analytics Read, Workers Observability Read, Logs Read). `wrangler tail` shows only live traffic; use it to confirm,
not to measure.

## Look at
- **HTTP errors by route:** `httpRequestsAdaptiveGroups` filtered to `edgeResponseStatus >= 500` (and 4xx separately),
  grouped by `clientRequestHTTPHost`, `clientRequestPath` and `edgeResponseStatus`, with `requestSource = "eyeball"`
  so only visitors' requests count.
- **Workers:** `workersInvocationsAdaptive` by `scriptName` and `status` (errors, `exceededCpu`, `exceededMemory`),
  with CPU time and wall time quantiles (p50, p99). Workers Logs or Observability for the exceptions behind them.
- **Queues:** backlog, oldest message age, retries and messages sent to a dead-letter queue, per queue.
- **D1, KV, R2, Durable Objects:** read and write errors, query duration, storage growth.
- **Cron triggers:** each scheduled Worker's runs and failures in the window.
- **Cost signals:** request counts, CPU time and paid-product usage against the comparison window.

## Bounded queries
Every GraphQL query sets `datetime_geq` and `datetime_leq` to the window and a `limit` (at most 100 groups). Use
adaptive datasets for counts; they are sampled, so quote them as approximate and use them for ratios. Query a long
window as one query per day when the dataset caps the range.

## Common false alarms
- 504s with `requestSource = "edgeWorkerCacheAPI"` are cache lookups that missed, not visitor errors. Always split by
  `requestSource` and count `eyeball` for what visitors saw.
- `status = canceled` invocations are clients that disconnected (a closed tab, a cancelled stream), not crashes,
  unless one route has many.
- A GET to an MCP endpoint that returns 405: the MCP Streamable HTTP spec allows a server to refuse GET when it offers
  no server-sent stream.
- 400s from an OAuth device-flow token endpoint (`authorization_pending`, `slow_down`): clients polling while the
  person approves, as the device-flow spec says.
- 404 scans for `/wp-admin`, `/.env`, `/.git` and similar from bots.
- Preview and staging hostnames mixed into production numbers: group by host.
