---
summary: Build and continuously refresh your Job TAM and target company list from free ATS boards, directories and o11 wallet job tools.
used_by: [tam]
changed: 0.13.6
change: Refactored for standalone Job TAM + Outbound handoff.
---
Build a fresh, high-signal TAM without wasting wallet credits on stale job-board reposts. Read
`skills/careers-tam/references/job-sources.md` for free ATS endpoints, Google X-ray formulas and o11 wallet job tools.

## Two discovery paths (driven by `mode` in `o11-settings.json`)

1. **Job TAM (`apply-and-outreach`, `apply-only`):**
   - **Free direct ATS boards first:** for companies in `companies.csv` with `ats` + `ats_token` (Greenhouse, Lever, Ashby), run `node starters/scripts/ats-check.mjs fetch` to pull live postings directly with zero spend.
   - **Fresh 24-48h ATS X-ray & curated feeds:** search `boards.greenhouse.io`, `jobs.ashbyhq.com`, `jobs.lever.co`, plus GitHub internship lists for `internships`.
   - **o11 wallet job sources (within user's budget):** `ycombinator#search_jobs`, `wellfound#search_jobs`, `builtin#search_jobs`, `indeed#search_jobs`, `idealist#search_jobs`, `harvestapi.linkedin.search.jobs`, `anyapi#linkedin.jobs`, `predictleads.jobs.discover`. Always quote first and pass `--max-cost-micros`.
   - Save every new JD snapshot verbatim to `careers/jds/<app_id>.md` and write the deduplicated row to the user's pipeline (`applications.csv` / Sheet / Notion / CRM) with status `discovered`.

2. **Company TAM (`coffee-chats`, `direct-outreach`):**
   - Grow `companies.csv` (or the user's CRM/Sheet) from dream lists, accelerator portfolios, directories, `web.search`, or `o11 providers companies.search`.
   - Verify each company is active and matches `careers/qualify.md`, save with status `target`, and push eligible rows into Outbound (`gtm`) per `steps/outbound-handoff.md`.

## Liveness & hygiene
- Before prepping older `discovered`, `scored` or `approved` roles, run `node starters/scripts/ats-check.mjs verify <applications.csv> --write` to mark closed/404 postings `skipped` ("posting closed") for free.
- Stop pulling once roughly 3x `apps_per_day` sit in `discovered` / `scored`.
- Record cursors and last-checked dates in `careers/tam.md` (`## Progress`) so each run continues cleanly.
