# Datadog (logs, APM, RUM, monitors)

Reach it through a Datadog MCP server or the API with keys the person already set up (an application key with read
scopes only). New Relic, Grafana and Honeycomb work the same way.

## Look at
- **Logs:** `status:error` grouped by `service` and a normalized message (patterns view), window against comparison.
- **APM:** each service's error rate and p95 latency by resource (endpoint), and the resources whose numbers moved.
- **RUM:** frontend errors, long tasks, and LCP, INP and CLS at p75 by view; frustration signals (rage and dead clicks,
  error clicks).
- **Monitors:** monitors that alerted or are in no-data in the window, and how long each stayed in alert.
- **Infrastructure:** hosts or containers restarting, out-of-memory kills, disks filling.

## Bounded queries
- Logs: aggregate (count by service and pattern) over the window instead of listing lines; then at most 50 lines of
  one pattern for detail.
- APM: the top 20 resources by error count and by p95, window only.
- Never pull user attributes (email, IP) into notes: count distinct users.

## Common false alarms
- Health checks, readiness probes and synthetic tests logged as errors or counted as traffic.
- Retries that succeed logged at error level: count the final outcome, not each attempt.
- A monitor in no-data because a service was deliberately removed or renamed.
- Log volume changes from a logging change (a new log line, a level change), not a behaviour change: check the
  commit before calling it a spike.
