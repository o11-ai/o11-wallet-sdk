---
summary: Which sources to read and how to read each one strictly read-only.
used_by: [audit]
changed: 0.13.6
change: "First release."
---
Read every source in `bug-audit/sources.md`. Without that file, use the sources the repo shows (SDK imports, deploy
config, a database provider) that this agent can already reach, and list the rest under Could not check.

Each source has a recipe in the ostack-bug-audit skill's `references/sources/<name>.md`: what to look at, bounded
queries and its common false alarms. The team's `bug-audit/sources.md` wins where they differ.

| Source | Recipe | Finds |
| --- | --- | --- |
| Product analytics | `posthog.md` | failing events, funnel drop-offs, rage and dead clicks, exceptions, web vitals |
| Error tracking | `sentry.md`, `datadog.md` | new and growing errors, slow transactions, monitors |
| Edge and hosting | `cloudflare.md`, `vercel.md` | 5xx by route, Worker exceptions and CPU, queues, function timeouts |
| Cloud | `aws.md`, `gcp.md` | service logs, task restarts, queue backlogs, cost spikes |
| Billing | `stripe.md` | failed payments and payouts, webhook failures, disputes |
| Database | `postgres.md` (and Supabase) | stuck or failed rows, slow queries, growth, orphans |
| Code | `github.md` | the pull request or commit that introduced a bug, failing checks |
| Alerts | `alert-inbox.md` | alert and notification emails from any provider |
| Support | `support.md` | tickets and chats that name a bug |

Read-only means read-only everywhere:
- Use read-only roles, keys and sessions where they exist. In a database, open a read-only transaction with a
  statement timeout before the first query (`postgres.md`).
- Bound every query by time and size: the window, a `LIMIT`, sampled rows. Never scan a large table without a time
  filter on an indexed column.
- Never change, retry, replay, refund, resend, acknowledge or resolve anything in a source, even when it looks safe.
  Never trigger a deploy, a job, a webhook or a test payment.
- Never copy secrets, tokens, full emails, names, card or bank details into notes. Users are counts; accounts are
  internal ids only when a fix needs them, and those stay in the private report.
