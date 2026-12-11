# Job and company sources

Use free direct ATS boards first so you pay zero wallet credits for stale job-board noise. Add o11 wallet providers
when expanding coverage, checking comp/culture or growing a target company TAM.

## 1. Free direct ATS JSON boards (fastest, real-time, zero spend)
Run `node starters/scripts/ats-check.mjs fetch <companies.csv>` to pull live postings directly from company ATS boards:
- **Greenhouse:** `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
- **Lever:** `https://api.lever.co/v0/postings/{token}?mode=json`
- **Ashby:** `https://api.ashbyhq.com/posting-api/job-board/{token}`

Verify existing saved postings are still open before tailoring or applying:
```sh
node starters/scripts/ats-check.mjs verify careers/applications.csv --write
```

## 2. Google X-ray search for fresh 24-48h postings
```text
(site:boards.greenhouse.io OR site:jobs.ashbyhq.com OR site:jobs.lever.co) ("Backend Engineer" OR "Software Engineer") ("New York" OR "Remote") -intern -staff
```
For internships:
```text
(site:boards.greenhouse.io OR site:jobs.ashbyhq.com OR site:jobs.lever.co) ("Software Engineering Intern" OR "Summer Intern") "2027"
```

## 3. Curated public trackers (free)
- **GitHub internship repos:** active seasonal lists (e.g. `SimplifyJobs` summer/off-season trackers, `New-Grad-Positions`).
- **YC startups:** `https://www.workatastartup.com` or `o11 call 'ycombinator#search_jobs'`.
- **Startup boards:** `https://wellfound.com` or `o11 call 'wellfound#search_jobs'`.

## 4. o11 wallet job, comp and company providers
Quote before calling and pass `--max-cost-micros`:

| Need | Provider / Capability | Notes |
| --- | --- | --- |
| Startup jobs (YC) | `ycombinator#search_jobs` | High response rate when paired with Outbound |
| Startup jobs + form fields | `wellfound#search_jobs`, `wellfound#get_job_details`, `wellfound#get_job_application_form` | Exposes custom screening prompts |
| Tech hub jobs | `builtin#search_jobs`, `builtin#get_job_details` | Clean US tech city filters |
| Broad jobs + salaries | `indeed#search_jobs`, `indeed#get_job_details`, `indeed#get_salary_info` | Finance, ops, healthcare and non-tech |
| Nonprofit / impact | `idealist#search_jobs`, `idealist#get_job_detail` | Mission-driven roles |
| LinkedIn jobs | `harvestapi.linkedin.search.jobs`, `anyapi#linkedin.jobs`, `harvestapi.linkedin.job.get` | Deduplicate against direct ATS boards first |
| Hiring signals / TAM | `o11 providers companies.jobs.search` (`predictleads.jobs.discover`, `blitzapi.jobs.search`) | Great for finding fast-growing teams |
| Compensation bands | `levels.fyi#get_salary_data`, `levels.fyi#get_salary_summary_md` | Enrich 4.0+ roles on the Review Site |
| Reviews & news | `brightdata.x.companies-glassdoor-reviews`, `predictleads.companies.news_events` | Used on Review Site cards & Prep Briefs |
