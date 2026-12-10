# Sentry (error tracking)

Reach it through a Sentry MCP server or `sentry-cli` and the API with a token the person already set up (read scopes:
project, event, org). Other error trackers (Bugsnag, Rollbar, Honeybadger) work the same way.

## Look at
- **New issues:** `is:unresolved firstSeen:-7d`, sorted by users, then events.
- **Growing issues:** unresolved issues whose events in the window are well above the comparison window's daily rate.
- **Regressions:** issues marked regressed, and issues whose first event follows a release by hours.
- **By release:** crash-free sessions and users per release; a release that dropped them is a lead.
- **Performance:** transactions with the worst p75 and p95 duration, and the slowest spans inside them (database
  queries, outbound calls, N+1 patterns Sentry flags).
- **Cron and uptime monitors** that missed or failed in the window.

## Bounded queries
- Issues: the issues list with `statsPeriod=7d`, `query=is:unresolved`, `sort=user`, at most 50 per project.
- Events for one issue: the latest 20, for the stack, release, route and tags. Never copy user context (email, IP).
- Performance: `transaction.duration` p75 and p95 grouped by `transaction`, top 20, window only.

## Common false alarms
- Network errors from the user's side (`Failed to fetch`, `Load failed`, `NetworkError`), `AbortError` when a person
  navigates away, and timeouts on bad connections: real only when one route or region stands out.
- `ChunkLoadError` or failed dynamic imports right after a deploy: old tabs asking for files that were replaced. Real
  only when it lasts beyond a day after the deploy or the app shows a broken screen instead of reloading.
- Errors from browser extensions, old browsers the product does not support, and bots.
- One noisy user or test account producing most events: check users, not only events.
- Errors already fixed in a newer release that some clients have not loaded yet.
