# PostHog (product analytics)

Reach it through a PostHog MCP server or the query API with a personal API key the person already set up (read
scopes only). Other product analytics tools (Amplitude, Mixpanel) work the same way: read the same signals.

## Look at
- **Exceptions:** `$exception` events by `$exception_type` and `$exception_message` (or the error tracking issues
  list), new in the window versus the comparison, with distinct users.
- **Frustration:** `$rageclick` and `$dead_click` by `$current_url` and element text; sessions with repeated
  `$pageview` of the same URL inside a minute (reload loops).
- **Funnels:** the team's main funnels (signup, onboarding, checkout, the core action). A step whose conversion fell
  against the comparison window is a lead; find the event or page where people stop.
- **Failing events:** events the product sends on failure (names with `failed`, `error`, `timeout`) by property.
- **Web vitals:** `$web_vitals` with `$web_vitals_LCP_value`, `$web_vitals_INP_value`, `$web_vitals_CLS_value` at p75
  by pathname. LCP over 2.5 s, INP over 200 ms or CLS over 0.1 on a main page is a finding.
- **Experiments and flags:** every experiment and feature flag that ran in the window, with its variants and dates.
  Verify uses this list.

## Bounded queries (HogQL)
```sql
SELECT properties.$exception_type AS type, count() AS events, count(DISTINCT person_id) AS users
FROM events
WHERE event = '$exception' AND timestamp >= now() - INTERVAL 7 DAY
GROUP BY type ORDER BY events DESC LIMIT 50
```
```sql
SELECT properties.$current_url AS url, count() AS rage, count(DISTINCT person_id) AS users
FROM events
WHERE event = '$rageclick' AND timestamp >= now() - INTERVAL 7 DAY
GROUP BY url ORDER BY rage DESC LIMIT 30
```
Always filter by `timestamp`; add the internal-user filter from `bug-audit/product.md` (a cohort, an email domain on
the person, or a test-account filter). Never return person properties in results: count them.

## Common false alarms
- A step or event that vanished because an experiment or flag changed the flow (check `$feature_flag_called` and the
  experiment's dates), or an experiment that ended and its losing variant was removed.
- Events missing because ad blockers drop the script; compare with server-side counts before calling it a drop.
- An event fired twice (a component mounted twice, a retry) inflates a rate: compare with the database count.
- `Script error.` with no stack (a cross-origin script), `ResizeObserver loop` warnings, and errors from browser
  extensions (`chrome-extension://`, `moz-extension://` in the stack).
- Rage clicks on a button that is disabled while loading: real frustration only if the load is slow.
- Internal users, bots and preview environments counted as customers.
