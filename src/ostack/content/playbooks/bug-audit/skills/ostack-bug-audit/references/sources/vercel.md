# Vercel (hosting, functions)

Reach it through a Vercel MCP server or the `vercel` CLI signed in as the person (`vercel logs`, `vercel inspect`,
`vercel list`). Netlify and Render work the same way.

## Look at
- **Function errors:** runtime logs at error level for the production deployment, grouped by route and message.
- **Timeouts and limits:** `FUNCTION_INVOCATION_TIMEOUT`, `FUNCTION_PAYLOAD_TOO_LARGE`, out-of-memory and 504s by
  route.
- **Status codes:** 5xx and 4xx by route from Observability or log drains, window against comparison.
- **Deployments:** failed or rolled-back production deployments in the window, and errors that start with one.
- **Speed:** Speed Insights LCP, INP and CLS at p75 by route; function duration p95 by route.
- **Usage:** function invocations, duration and bandwidth against the comparison window, for cost spikes.

## Bounded queries
Filter logs to the production environment and the window; read aggregated counts first, then at most 50 lines of one
error. Live `vercel logs` shows only new lines; use it to confirm a fix, not to count.

## Common false alarms
- Preview deployments' errors counted as production: filter by environment.
- Cold starts making one p95 look slow on a route with little traffic.
- Bots probing paths that do not exist.
- A build failure on a branch that never reached production.
