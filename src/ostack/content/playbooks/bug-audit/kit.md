---
kit: 1
name: bug-audit
title: Bug audit
summary: Read every log, analytics, billing and database source read-only, verify each finding, and report the bugs, slow loads and frustrations worth fixing, in order.
release: 0.13.6
license: MIT
category: engineering
visuals:
  - visuals/1.webp
access: beta
uses:
  effects: [read, write]
settings:
  - id: window_days
    label: Days to audit
    type: number
    default: 7
    help: How far back each audit reads, in days.
  - id: compare_days
    label: Days to compare with
    type: number
    default: 30
    help: The longer window each number is compared with, so a finding shows whether it is new, steady or growing.
  - id: after_audit
    label: After an audit
    type: choice
    choices: [stop, ask, fix-approved]
    default: ask
    help: "stop: report only. ask: report, then ask which findings to fix. fix-approved: also fix findings a person already picked in the ledger."
  - id: max_investigators
    label: Investigators at once
    type: number
    default: 6
    help: How many sources are read in parallel, one investigator each.
workflows:
  - id: audit
    title: Audit
    skill: ostack-bug-audit
    summary: Read every source in parallel, verify each finding against data, code and recent changes, then report what is real, in order, and update the ledger. Give it a focus ("just payouts") to narrow it.
    schedule: { days: mon, at: "07:00" }
  - id: fix
    title: Fix picked findings
    skill: ostack-bug-fix
    summary: Fix only the findings a person picked, one pull request per fix or group, with tests and before and after numbers. Never merges or releases.
---
A bug audit reads what production already records and tells the team what is broken, slow or frustrating, with proof.
**audit** sends one investigator to each source the team uses (product analytics, error tracking, edge and server logs,
cloud logs, billing, the production database read-only, pull requests, alert emails and support tickets) with one
shared brief. A second pass then checks every finding against real data, the code and the change that introduced it,
experiments and feature flags, and drops what is intended, external, a tracking artifact or already fixed. The report
ranks what is left High, Medium and Low, says how well the product is tracked, what is healthy and what could not be
checked. Findings live in the team's own ledger (GitHub issues, Linear, Notion or a markdown file), so the next audit
starts from the open list instead of redoing it.

**fix** runs only after a person picks findings. Each fix is a pull request with a test and before and after numbers,
never merged, released or deployed by the agent. Schema or migration needs are flagged, not run.

Audits are read-only everywhere: no writes to production, no secrets or personal data in reports (affected users are
counts), and security findings stay in the private report. The team's sources, known noise and decisions, report
destination and fix rules are its own files under `bug-audit/`, so the kit works for any stack.
