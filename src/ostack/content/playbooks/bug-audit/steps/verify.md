---
summary: The second pass, always on. Every finding gets a verdict and an exact mechanism before it is reported.
used_by: [audit]
changed: 0.13.6
change: "First release."
---
The first pass over-reports. Nothing reaches the report until this step has given it a verdict. It cannot be turned
off; a team file can add checks, never remove this step.

For each finding, in order of likely impact:
1. **Reproduce the number** from the source itself with a narrower query (the exact route, event, error or table and
   the exact dates). A number that does not reproduce is dropped or marked unconfirmed.
2. **Check the data behind it.** In the production database (read-only), product analytics or billing: do the affected
   records really show the problem (a stuck status, a missing row, a failed payout), and how many users does it reach?
3. **Read the code** that produces it. Name the `file:line` and the exact mechanism: what input, which branch, what
   happens and why.
4. **Find the change that introduced it** (`git log -S '<string>'`, `git log -L` on the function, `git blame`, then
   `gh pr view <number>` for the pull request and its description). Note the date it shipped and whether the problem
   starts the same day.
5. **Check whether it is meant to be.** Running or ended experiments and feature flags, `bug-audit/known.md`, code
   comments, docs, pull request descriptions and the specification the code follows (an HTTP or protocol spec).
6. **Check the alert emails and support tickets** for the same thing: the provider may already explain it.
7. **Check whether it is already fixed**: a later commit or merged pull request, a deploy after the last bad event.

Give each one verdict:
- **Real bug:** the product does the wrong thing for real users. It goes to the report.
- **Intended:** an A/B test, a feature flag, a policy or a deliberate design. Name the experiment, flag, pull request
  or spec. It is not reported as a bug; propose a `bug-audit/known.md` line.
- **External:** a supplier or upstream outage or limit the team does not control. Reported only when the product
  handles it badly (no retry, a wrong message, a lost record); then that handling is the real bug.
- **Measurement artifact:** the tracking is wrong, not the product (an event fired twice, a missing event, double
  counting, bots, internal users, a cache miss counted as an error). It goes under Tracking quality.
- **Already fixed:** name the commit or pull request and the date the numbers recovered.

A finding that looks intended but hurts users anyway (an experiment arm that breaks checkout) is a real bug: say both.
When you cannot reach a verdict, say what would settle it and list it under Could not check, never as a bug.

When the person says a finding is intended or noise, add it to `bug-audit/known.md` right away (what, why, who, date)
and say so in one line.
