# careers setup questions

Used by `careers-setup` when configuring O11 Careers. Every answer is personal (`Scope: personal`, `--me`) because a
job search or networking pipeline belongs to one person. Infer everything you can first (resume files in the folder,
LinkedIn/GitHub links, connected Google Sheet/Notion/Airtable/CRM, mail and calendar tools) and ask only what is
missing in one concise round.

## goal
Since: 0.13.6
Scope: personal
Ask: What are you aiming for right now? (full-time role, internship, coffee chats, or direct outreach to hiring managers/founders) Do you want applications, outreach, or both, and what is your timeline?
Infer: What the user said in chat plus graduation year or current role from their resume/LinkedIn. Match `mode` (`apply-and-outreach`, `apply-only`, `coffee-chats`, `direct-outreach`) and offer the matching preset (`full-time`, `internships`, `coffee-chats`, `apply-only`).
Default: `apply-and-outreach` for active job seekers; `coffee-chats` for networking/exploration.
Writes: `careers/goal.md` and `mode` in kit settings.
Check: Confirm mode, preset and timeline in two lines.

## profile
Since: 0.13.6
Scope: personal
Ask: Share your current resume (PDF, DOCX, text or path), LinkedIn/portfolio link, work authorization or visa needs, preferred locations or remote, optional compensation floor, and anything we must never claim.
Infer: Parse any resume or portfolio in the workspace and extract verified roles, dates, quantified wins, projects, education/alma mater (for alumni matching) and skills. Never invent facts; mark missing details `[confirm]`.
Default: None. Required before scoring roles or tailoring resumes.
Writes: `careers/profile.md`.
Check: Read back a short summary (roles, top 3 verified metrics, school, work auth, location) and confirm accuracy.

## targets
Since: 0.13.6
Scope: personal
Ask: Which roles, levels, industries and company stages fit your TAM? Any dream companies, alumni networks or exclusions (current employer, past rejections, staffing agencies)?
Infer: Infer titles, level and domain from `careers/profile.md`. Automatically add current employer to `do-not-contact.csv` so the agent never applies or reaches out there.
Default: Derived from `careers/profile.md`, excluding current employer and staffing mills.
Writes: `careers/qualify.md` (target criteria, hard knockouts, dream list, exclusions) and `careers/tam.md` (job & company sources, free ATS boards first, plus optional monthly wallet data budget).
Check: Pull 3 real live roles (or 3 target companies for `coffee-chats`) and show each fit score in chat without mutating records.

## pipeline
Since: 0.13.6
Scope: personal
Ask: Where should your Job TAM and application tracker live? (Google Sheet, Notion, Airtable, your CRM, or local CSV files)
Infer: Pick whichever spreadsheet, database or CRM tool the agent is already connected to; otherwise default to local CSV files under `careers/` (`companies.csv`, `applications.csv`, `do-not-contact.csv`).
Default: Connected Sheet/Notion/Airtable/CRM if present, else local CSV files in `careers/`.
Writes: `careers/pipeline.md` (the tool, connection method, and exact field mapping for companies and applications).
Check: Write and read back one test row in the chosen tool, then remove it.

## apply
Since: 0.13.6
Scope: personal
Ask: How do you want applications reviewed and submitted? Default: I customize a truthful resume PDF and personal statement for each top TAM job, build a Review Site (Claude artifact/site, ChatGPT site or local HTML) and notify you (email, Slack or chat) so you can click Approve, Approve, Approve — then your O11 Sandbox (or local browser) applies to approved roles.
Infer: Skip when `mode` is `coffee-chats` or `direct-outreach`. Otherwise infer `review_surface` from the agent host (`claude-site` in Claude, `chatgpt-site` in ChatGPT, `local-html` in Codex/Cursor/Antigravity) and whether an O11 Sandbox is available for scheduled runs.
Default: `apply_mode: review-prefill`, `review_surface` matching the host, max 8 applications/day, pausing on CAPTCHAs, Workday logins and coding OAs.
Writes: `careers/tailor.md` (base resume tracks, tailoring depth, reusable factual answers) and `careers/apply.md` (review surface, notification channel, sandbox vs local browser, daily cap).
Check: Show one sample tailored resume diff + Review Site preview for a real target role.

## outbound
Since: 0.13.6
Scope: personal
Ask: Since O11 Careers installs the Outbound (`gtm`) kit alongside it, do you want Outbound configured to run hiring-manager outreach, alumni coffee chats and follow-ups for companies in your TAM?
Infer: Skip when `mode` is `apply-only` (leave Outbound idle). Otherwise configure a dedicated Outbound audience (`gtm/audiences/careers/` or `gtm/audiences/coffee-chats/`) using `careers/steps/outbound-handoff.md` so Outbound handles contact finding, verification, sending, inbox replies, booking and follow-ups.
Default: Enabled for `apply-and-outreach`, `coffee-chats` and `direct-outreach` in `draft` mode until the user switches to `send`; disabled for `apply-only`.
Writes: `careers/outbound-handoff.md` (which Outbound audience receives companies/roles and sync rules) plus the matching audience files inside `gtm/audiences/<name>/`.
Check: Confirm the Outbound (`gtm`) kit is installed and show 2 preview messages drafted via Outbound rules without sending.
