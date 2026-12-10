# Postgres, including Supabase (the production database)

Read the production database only through a read-only path: a read replica, or a read-only role the person already
set up. Never use a migration or admin connection string for an audit, and never ask the person to paste one.

## Open a read-only session first
```bash
PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15s -c lock_timeout=1s' psql "<read-only url>"
```
When the connection ignores startup options (a transaction-mode pooler such as Supabase's on port 6543), run these
first in the session and check them:
```sql
SET default_transaction_read_only = on;
SET statement_timeout = '15s';
SET lock_timeout = '1s';
SHOW default_transaction_read_only;  -- must be on before any other query
```
Supabase: use the session pooler or direct connection with a read-only role. `supabase inspect db` reports
(`outliers`, `long-running-queries`, `blocking`, `bloat`, `table-stats`) are read-only and a good start.

## Look at
- **Stuck work:** rows in an in-between state longer than they should be (status `pending`, `processing`, `queued`
  older than an hour), and failed rows by error, in the window.
- **Data that disagrees:** records the product says exist but billing or another table does not (paid but not
  provisioned, a child row without its parent), sampled and counted.
- **Slow queries:** `pg_stat_statements` top 20 by `total_exec_time` and by `mean_exec_time`, with `calls`.
- **Health:** long-running queries and idle transactions in `pg_stat_activity`, tables with many dead tuples or no
  recent autovacuum (`pg_stat_user_tables`), the largest tables and their growth, unused or missing indexes on hot
  filters.

## Bounded queries
Check a table's size before counting (`SELECT reltuples::bigint FROM pg_class WHERE relname = '<table>'`). On a big
table, always filter on an indexed time column and add a `LIMIT`:
```sql
SELECT status, count(*) FROM <table>
WHERE created_at >= now() - interval '7 days'
GROUP BY status ORDER BY count(*) DESC;
```
Use `EXPLAIN` (without `ANALYZE`) to check a query plan before running anything that could scan. Select ids and
counts, never names, emails, tokens or payment fields.

## Common false alarms
- Rows that wait by design (a pending row waiting for a webhook, a scheduled job not yet due): read the code that
  moves them before calling them stuck.
- Soft-deleted rows, test accounts and seed data counted as real.
- Day boundaries in different timezones making a day look empty.
- `pg_stat_statements` totals since its last reset, not the window: note the reset time.
