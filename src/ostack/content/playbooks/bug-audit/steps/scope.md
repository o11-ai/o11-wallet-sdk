---
summary: "What the audit covers: live versus deprecated, whose activity counts, the window and any focus."
used_by: [audit]
changed: 0.13.6
change: "First release."
---
Decide what this run covers before reading anything, and say it in one line at the top of the report.

- **Live first.** Audit what is live and what customers use (`bug-audit/product.md`), the paths that earn money or
  matter most before the rest. A deprecated app is reported only when it is erroring where users still reach it,
  costing money (compute, paid calls, storage) or a security or data risk. Everything else about it is left out.
- **Real users only.** Leave out the team's own accounts, test and staging traffic, bots and uptime checks, using the
  ids, domains or properties in `bug-audit/product.md`. When a source cannot filter them, say so beside its numbers.
- **Window.** The last `window_days` complete days (default 7), each number compared with the `compare_days` before
  (default 30, scaled to the same length) so a finding reads as new, steady or growing. Use the same timezone for
  every source and write dates as `YYYY-MM-DD`.
- **Focus.** When the person names one ("just payouts", "the signup flow", "why is the dashboard slow"), audit only
  the sources, routes, tables and events that touch it, and say what was left out. The ledger's open findings in that
  area are still rechecked.
- **Start from the ledger.** Read the open findings first (`ledger`). Each is rechecked for still open, fixed or
  regressed; it is never investigated from scratch again unless its evidence changed.
- **Known.** Read `bug-audit/known.md`. Entries there are not reported again unless their numbers grew sharply or
  their expiry passed; then report them with the entry named.
