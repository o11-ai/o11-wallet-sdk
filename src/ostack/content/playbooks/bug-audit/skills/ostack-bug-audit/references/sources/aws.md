# AWS (logs, containers, queues, cost)

Reach it with the `aws` CLI or an AWS MCP server under a read-only role the person already set up (`ReadOnlyAccess`
or narrower, plus `ce:GetCostAndUsage` for cost). Never assume a role with write access.

## Look at
- **Logs:** CloudWatch Logs Insights over each service's log group: errors by message pattern, window against
  comparison.
- **Containers:** ECS tasks stopped in the window and their `stoppedReason` and exit codes (137 is an out-of-memory
  kill), services below their desired count, restarts per day.
- **Load balancers:** `HTTPCode_Target_5XX_Count`, `HTTPCode_ELB_5XX_Count` and `TargetResponseTime` p95 per target group.
- **Lambda:** `Errors`, `Throttles`, `Duration` p95 and timeouts per function.
- **Queues:** SQS `ApproximateAgeOfOldestMessage` and dead-letter queue depth; EventBridge failed invocations.
- **Databases:** RDS CPU, connections, free storage and Performance Insights top queries.
- **Cost:** Cost Explorer daily cost by service for the window and comparison; any service that jumped.

## Bounded queries
```bash
aws logs start-query --log-group-name <group> \
  --start-time $(date -d '7 days ago' +%s) --end-time $(date +%s) \
  --query-string 'fields @message | filter @message like /(?i)error|exception/ | stats count() as n by @message | sort n desc | limit 50'
aws logs get-query-results --query-id <id>
```
Use CloudWatch metrics (`get-metric-data`) for counts and percentiles instead of scanning logs. Keep Logs Insights to
one log group and the window; it bills by data scanned.

## Common false alarms
- Tasks stopped by a deployment or scaling (`stoppedReason` names the deployment or a scale-in), not crashes.
- Spot interruptions when the service is meant to run on Spot.
- Health-check paths returning 404 or 503 during a rollout.
- Retries logged as errors when the final attempt succeeded.
- A cost jump that matches a planned change (a new region, a backfill job): check the commit and ask.
