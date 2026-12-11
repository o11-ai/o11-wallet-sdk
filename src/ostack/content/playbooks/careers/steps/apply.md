---
summary: Consistently apply to user-approved roles on an O11 Sandbox or local browser with strict CAPTCHA, Workday and OA guardrails.
used_by: [apply]
changed: 0.13.6
change: Added O11 Sandbox continuous applying loop after Review Site approval.
---
Only process roles with explicit user approval (`status` = `approved`). Never submit an unapproved application.

## Where applying runs
- **O11 Sandbox (recommended for continuous scheduled runs):** after the user approves a batch on their Review Site (or in their Sheet/Notion), the scheduled run on their always-on **O11 Sandbox** opens each approved role in the sandbox Chrome (`browser` MCP) and processes the queue automatically.
- **Local browser:** when running on the user's own computer, drive their signed-in browser (Claude in Chrome or agent browser) the exact same way.

## Execution by `apply_mode`
First verify each approved URL is still live (`ats-check.mjs verify ... --write`); mark closed postings `skipped` ("closed before apply").
- **`prep-only`:** provide the direct ATS URL, tailored PDF path and `qa_file` so the user submits manually.
- **`review-prefill` (default):** open the ATS page, upload `resume_file`, fill standard fields, personal statement and reviewed Q&A answers, **pause cleanly before Submit** (and immediately on any CAPTCHA, Cloudflare check, Workday login/account creation or EEO question), mark `status` = `prefilled`, and notify the user (with the sandbox browser link if on a sandbox) for their final click.
- **`auto-simple-ats` (explicit user opt-in only):** for clean single-page Greenhouse, Lever or Ashby forms with zero CAPTCHA, zero login wall and zero `[confirm]` blanks, verify every field, submit, capture confirmation, mark `status` = `applied` with `applied_at`, and notify the user. On any CAPTCHA, Workday portal or custom hurdle, stop and fall back to `review-prefill`.

## After applying
- Update the tracker (`applied_at`, `status`).
- If outreach is enabled (`apply-and-outreach`), hand off the applied role + company to the installed **Outbound (`gtm`)** kit (`steps/outbound-handoff.md`) so Outbound sends the parallel hiring-manager/recruiter note and tracks follow-ups.

## Non-negotiable guardrails
- Never solve or bypass CAPTCHAs, Cloudflare Turnstile or anti-bot checks.
- Never enter passwords or create accounts without the user's direct action.
- Never open or complete coding OAs, timed tests or personality assessments.
- Never double-apply to the same role.
