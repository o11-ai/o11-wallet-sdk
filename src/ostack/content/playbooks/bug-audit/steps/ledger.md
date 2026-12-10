---
summary: Findings tracked across runs in the team's own tool, so each audit starts from the last one's open list.
used_by: [audit, fix]
changed: 0.13.6
change: "First release."
---
Keep findings where `bug-audit/report.md` says: GitHub issues, Linear, Notion, or a markdown file (default
`output/bug-audit/ledger.md`, private and ignored by git). Nothing about findings is stored in o11.

Each finding has a fixed id (`BA-001`, `BA-002`, ... in a markdown ledger; the tool's own id elsewhere), a title, the
severity, the date first seen, the date last seen, a status and a one-line evidence summary with its source. Never
reuse or renumber an id.

Statuses:
- **new:** first seen this run.
- **open:** seen again this run.
- **picked:** a person chose it for a fix (who and when).
- **in progress:** a fix pull request is open (link it).
- **fixed:** the fix shipped and the next audit's numbers confirm it (the date and the number).
- **regressed:** marked fixed before, seen again. Report it as High unless the numbers are tiny.
- **dropped:** intended, external or noise, with the `bug-audit/known.md` line that explains it.

Every audit:
1. Reads the open list first (new, open, picked, in progress, regressed) and hands each to the investigator of its
   source to recheck. An open finding is never investigated from scratch unless its evidence changed.
2. After verify, updates each: still open (new last-seen date and numbers), fixed, or regressed; adds new findings.
3. Leaves picked and in-progress findings for the fix workflow.

When the ledger is a tool others can see (public GitHub issues, a shared Linear team), write only the title, severity
and status there. Evidence, affected accounts and every security finding stay in the private report.
