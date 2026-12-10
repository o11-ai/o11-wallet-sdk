# Google Cloud (logs, Cloud Run, functions, cost)

Reach it with `gcloud` (and `bq` for billing export) as the person, with viewer roles only (Logs Viewer, Monitoring
Viewer, Cloud Run Viewer, Billing Account Viewer).

## Look at
- **Logs:** entries at `severity>=ERROR` grouped by resource and message, window against comparison.
- **Error Reporting:** new and growing error groups.
- **Cloud Run and functions:** request count, 5xx, latency p95, container restarts and out-of-memory per service and
  revision; a revision that raised errors.
- **Cloud SQL:** Query Insights top queries by time, CPU, connections, storage.
- **Pub/Sub and Tasks:** oldest unacked message age, dead-letter topics, failed tasks.
- **Cost:** the billing export's daily cost by service for the window and comparison.

## Bounded queries
```bash
gcloud logging read 'severity>=ERROR AND timestamp>="<window start>"' --project <project> --limit 200 --format json
```
```sql
SELECT service.description AS service, DATE(usage_start_time) AS day, ROUND(SUM(cost), 2) AS cost
FROM `<project>.<dataset>.gcp_billing_export_v1_<id>`
WHERE usage_start_time >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 37 DAY)
GROUP BY service, day ORDER BY day, cost DESC
```
Always filter by `timestamp` and set `--limit`. BigQuery bills by bytes scanned: filter on the partition column and
check the estimate (`--dry_run`) before running.

## Common false alarms
- Cold starts on services that scale to zero, read as slow requests.
- Instances shutting down (`SIGTERM` logged at error level) during scale-in or a new revision.
- Errors from a revision with no traffic.
- Log-based metrics that count a log line a recent change started writing.
