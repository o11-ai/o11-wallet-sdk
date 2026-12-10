Start with Cloudflare (`cloudflare.md`): HTTP 5xx by host and route with `requestSource = "eyeball"`, Worker
invocations by status with CPU time p99, queue backlogs and dead-letter queues, cron trigger failures, and D1 query
errors and duration. Then product analytics, error tracking, billing, the database (through its read replica or a
read-only role, not the Hyperdrive or pooler string the Worker writes with) and GitHub. Workers Logs keep a few days
by default: say so under Could not check when the window is longer.
