---
name: careers-apply
effort: max
description: Customize truthful ATS-parseable resume PDFs and personal statements for top TAM roles, publish an interactive Review Site (Claude artifact/site, ChatGPT site or local HTML) with email/Slack notifications so the user can click Approve, Approve, Approve, apply consistently on an O11 Sandbox or local browser once approved, generate 1-page interview/coffee-chat prep briefs, and hand off applied roles to the installed Outbound (gtm) kit. Use whenever someone wants to tailor resumes, review queued applications, apply to jobs, or prep for an interview or coffee chat.
---

# O11 Careers — Tailor, Review & Apply

Turns high-fit roles from the user's Job TAM into truthful tailored resumes and personal statements, presents a fast
Review Site for one-click approvals, applies consistently on the user's O11 Sandbox or local browser, and hands off
applied roles to the installed **Outbound (`gtm`)** kit for parallel hiring-manager or recruiter outreach.

## Start every run
1. Read `o11-settings.json` (if present), `careers/goal.md`, `careers/profile.md`, `careers/tailor.md`, `careers/apply.md`, `careers/pipeline.md` and `careers/outbound-handoff.md`.
   - If `mode` is `coffee-chats` or `direct-outreach` (and the user did not ask to apply to a specific role or generate a prep brief), stop cleanly and report that portal applying is off for this mode.
   - If the user asked for a **Prep Brief** for an upcoming interview or coffee chat, follow `steps/prep.md` directly and finish.
2. Read [resume-tailoring.md](references/resume-tailoring.md) before editing any resume or personal statement.

## Workflow order
1. **Ingest user decisions first (`steps/review.md`):**
   - Check for `careers/review-decisions.json` (exported from the Review Site), chat/email replies, or status changes (`approved`, `skipped`, `edit`) in the user's Google Sheet, Notion, Airtable or CRM.
   - Apply decisions to the pipeline, re-tailor any `edit` items with the user's notes, and archive processed decision files under `careers/archive/`.
2. **Apply to `approved` roles (`steps/apply.md`):**
   - Verify each approved URL is still open (`node starters/scripts/ats-check.mjs verify careers/applications.csv --write`); mark closed postings `skipped`.
   - On the user's **O11 Sandbox** (scheduled runs) or local browser:
     - `prep-only`: share each approved role's ATS URL, tailored PDF path and `qa_file`.
     - `review-prefill` (default): upload the tailored PDF, fill standard fields, personal statement and reviewed Q&A, **pause cleanly before final Submit** (and immediately on CAPTCHAs, Cloudflare checks, Workday logins or EEO fields), mark `prefilled` and notify the user.
     - `auto-simple-ats` (explicit user opt-in only): submit clean single-page Greenhouse/Lever/Ashby forms with zero CAPTCHA, zero login wall and zero `[confirm]` blanks; record confirmation and mark `applied` with `applied_at`. Fall back to `review-prefill` on any hurdle.
   - Whenever a role moves to `applied` (or `approved`) in `apply-and-outreach` mode, push its company + role title + req ID into the installed **Outbound (`gtm`)** audience (`steps/outbound-handoff.md`) so Outbound sends the paired hiring-manager/recruiter note and tracks follow-ups.
3. **Tailor top `scored` roles up to `apps_per_day` (`steps/tailor.md`):**
   - Pick highest `fit_score` rows (preferring <48h postings).
   - Build a truthful tailored resume JSON strictly from `careers/profile.md` (with an explicit `changes` diff array), save to `careers/resumes/tailored/<app_id>.json`, and render an ATS-safe PDF with `node starters/scripts/render-resume.mjs <in.json> --out careers/resumes/tailored/<app_id>.pdf`.
   - Draft the customized personal statement and screening Q&A to `careers/qa/<app_id>.md` (`[confirm]` on unknown facts).
   - Mark each row `ready_for_review`.
4. **Publish Review Site & notify (`steps/review.md`):**
   - Run `node starters/scripts/review-board.mjs --dir careers --out careers/review-board.html`.
   - Present waiting cards on the user's configured `review_surface` (**Claude Artifact / Site**, **ChatGPT Site**, or local `careers/review-board.html`) and send their preferred notification (`email`, `slack` or chat summary) so they can click **Approve, Approve, Approve**.

## Hard rules
- **Zero resume or statement fabrication.** Every claim traces directly to `careers/profile.md`.
- **Never bypass CAPTCHAs, Cloudflare Turnstile or anti-bot walls.** Pause cleanly for the user.
- **Never open or complete coding OAs, timed tests or assessments.**
- **Never submit unapproved roles or double-apply.**
- **All outreach & follow-ups run in Outbound (`gtm`),** never here.
