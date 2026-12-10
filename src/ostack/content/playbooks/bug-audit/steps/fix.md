---
summary: "How fixes ship: only picked findings, one pull request each, tests, before and after numbers, never merged."
used_by: [fix]
changed: 0.13.6
change: "First release."
---
Fix only findings a person picked (in chat, or marked picked in the ledger). Ask before touching anything else, even a
finding that looks related or trivial.

For each picked finding, or a small group with one cause:
1. **Branch** from the latest target branch, named as `bug-audit/fix.md` says (default `fix/<ledger-id>-<short-name>`).
2. **Measure before:** the number that shows the bug (an error rate, a load time, a count of stuck rows), from the same
   source and query the report used, or a local measurement when production cannot show it.
3. **Write a test** that fails without the fix where the repo has tests for that code, then the smallest correct fix.
   Follow the repo's own rules (an agent instruction file, CONTRIBUTING, lint and type checks).
4. **Measure after** the same way locally (a test, a benchmark, a build size). Production numbers come in the next
   audit; say so.
5. **Open a pull request** into the target branch in `bug-audit/fix.md` (default: the repo's default branch), using the
   repo's template. Describe the finding (without personal data or security detail when the repo is public), the
   cause, the fix, the tests and the before and after numbers. Link the ledger entry and mark it in progress.

Never merge, release, deploy, change production data or settings, or rerun a failed job against production. A
database schema change or migration is written as the repo's migration tooling expects, never run against a shared
database, and flagged at the top of the pull request for a person. The same for anything else that needs an approval
the agent does not have (a secret, an infrastructure change, a supplier setting).
