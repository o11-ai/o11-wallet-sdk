---
name: careers-setup
effort: high
description: Set up O11 Careers in one short conversation. Parses the user's resume or LinkedIn into a truthful profile, confirms their mode (apply-and-outreach, apply-only, coffee-chats or direct-outreach), connects whatever pipeline tool their agent has (Google Sheet, Notion, Airtable, CRM or local CSV), sets their Review Site and sandbox preference, and configures the installed Outbound (gtm) kit for outreach and follow-ups when wanted. Use whenever someone installs O11 Careers or wants to start or change their job search, internship or coffee-chat setup.
---

# O11 Careers — Setup

Set up O11 Careers by learning what you can first, showing real results in your first full reply, and saving clean
personal files so the `careers-tam` and `careers-apply` skills (plus the installed Outbound `gtm` kit) run on rails.

## 1. Check installed kits & workspace
1. Read `o11-settings.json` (if present) and check `kit.md` + `questions.md`.
2. Confirm **Outbound (`gtm`)** is installed alongside O11 Careers (`o11 kit list` or `kit_read`). Because `careers` declares `requires: [gtm]`, both install together; if `gtm` was manually removed and the user wants outreach or coffee chats, add it with `o11 kit add gtm` (`kit_manage add`).
3. Inspect what is already available in this environment:
   - Any resume PDF/DOCX/Markdown, LinkedIn URL or portfolio in the workspace or chat.
   - Connected pipeline tools (Google Sheets, Notion, Airtable, HubSpot/Attio/Lightfield CRM) — use whatever the user already has, or default to local CSV files under `careers/` (`companies.csv`, `applications.csv`, `do-not-contact.csv`, plus folders `jds/`, `qa/`, `prep/`, `resumes/tailored/`, `archive/`).
   - Connected mail, calendar and notification tools (Gmail/Outlook, Slack) and the native review surface (`claude-site` in Claude, `chatgpt-site` in ChatGPT, or `local-html`).

## 2. Learn first, ask only what is missing (1 short round max)
Walk through `questions.md` as a checklist (never a long questionnaire):
- **`goal`:** full-time, internship, coffee chats, direct outreach, or apply-only — plus timeline.
- **`profile`:** extract `careers/profile.md` strictly from their resume/LinkedIn/projects (verified wins, dates, alma mater, skills, work auth, location, optional comp floor, never-claim rules). Never fabricate facts; mark unknowns `[confirm]`.
- **`targets`:** target titles, level, company stages, dream list, and exclusions (add current employer to `do-not-contact.csv` immediately).
- **`pipeline`:** confirm which tracker (Sheet/Notion/Airtable/CRM/CSV) holds the Job TAM and applications.
- **`apply`:** confirm review surface (`claude-site`, `chatgpt-site`, `local-html`), notification preference (`email`/`slack`/chat), `apply_mode` (`review-prefill` default, `prep-only`, or explicit opt-in `auto-simple-ats`), and whether to spin up an **O11 Sandbox** (`o11 sandbox`) so TAM discovery and approved applying run continuously while the laptop is closed.
- **`outbound`:** when `mode` is NOT `apply-only`, configure a dedicated audience inside the installed **Outbound (`gtm`)** kit (`steps/outbound-handoff.md`) so Outbound handles contact discovery, verification, writing, sending, inbox replies, booking and follow-ups — zero duplicated outreach logic in `careers`.

## 3. Show real preview before saving schedules
In your first full reply (without mutating records, applying or sending):
- Summarize `careers/profile.md` and chosen mode/preset in 3 lines.
- Show 3 real live roles (with honest fit scores & knockouts) or 3 target companies.
- If applying: show 1 truthful tailored resume diff + a Review Site preview.
- If reaching out: show 2 preview messages drafted under the Outbound (`gtm`) audience rules.
- List assumptions in one line and ask to say **go** (or what to change).

## 4. On "go"
Save the personal setup files (`careers/goal.md`, `careers/profile.md`, `careers/qualify.md`, `careers/tam.md`, `careers/pipeline.md`, `careers/tailor.md`, `careers/apply.md`, `careers/outbound-handoff.md`), initialize the tracker (CSV headers or connected Sheet/Notion/CRM), configure the Outbound (`gtm`) audience if enabled, and set up the user's sandbox/schedules if requested.
