---
summary: Where the Job TAM, target companies, applications and suppression list live — whatever tool the user's agent connects to.
used_by: [setup, tam, apply]
changed: 0.13.6
change: Agent-chosen pipeline storage with clean handoff to Outbound (gtm).
---
O11 Careers keeps no personal job-search data on o11 servers. Your agent chooses and connects to **whatever pipeline
tool fits your setup**: a Google Sheet, Notion database, Airtable base, a CRM (Attio, HubSpot, Lightfield) or local CSV
files under `careers/`. Without a custom `careers/pipeline.md`, use local CSV files in `careers/`.

## Core tables (map to native columns/properties in Sheets, Notion, Airtable or CRM)

1. **`companies.csv`** (Target Company TAM — shared with Outbound `gtm` when outreach is enabled):
   `company_id,name,domain,industry,size,stage,location,ats,ats_token,tier,source,status,people_tried,comp_notes,culture_notes,notes,added_at`
   - `company_id`: bare lowercase domain without `www.` (e.g. `stripe.com`).
   - `status`: `target`, `working`, `paused`, `interviewing`, `offer`, `done`, `skip`.
2. **`applications.csv`** (Job TAM & Application Pipeline):
   `app_id,company_id,company,role_title,req_id,url,ats,location,comp_range,posted_at,discovered_at,source,fit_score,fit_summary,knockouts,status,resume_file,qa_file,jd_file,applied_at,last_event_at,next_action,notes`
   - `app_id`: stable slug or ATS job ID (`<company_id>-<ats_id>`). Never duplicate the same posting URL or same `(company_id, normalized role_title)` within 60 days.
   - `status`: `discovered`, `scored`, `skipped`, `ready_for_review`, `approved`, `prefilled`, `applied`, `screen`, `oa`, `interview`, `offer`, `rejected`, `withdrawn`.
   - Always save a plain-text JD snapshot (`careers/jds/<app_id>.md`) because postings disappear once filled.
3. **`do-not-contact.csv`** (Suppression list — shared with Outbound `gtm`):
   `email_or_domain,reason,added_at` (current employer, past rejections or companies to exclude).

## Deduplication rules
- Check `applications.csv` (or the user's Sheet/Notion/CRM) by URL and `(company_id, role_title)` before adding any job.
- Never add the user's current employer or any domain in `do-not-contact.csv`.
- Whenever an application moves to `applied` (or `approved`), mirror its company and role context into the Outbound (`gtm`) audience's TAM if outreach is enabled (`steps/outbound-handoff.md`).
