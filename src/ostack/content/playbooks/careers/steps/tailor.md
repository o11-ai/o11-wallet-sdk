---
summary: Customize a truthful single-column resume PDF and concise personal statement / screening Q&A for each high-fit role.
used_by: [apply]
changed: 0.13.6
change: Added personal statement customization alongside resume PDF tailoring.
---
Read `skills/careers-apply/references/resume-tailoring.md` before editing any resume or statement.

For each top `scored` role (highest `fit_score` first, up to `apps_per_day`):
1. **Select base track** from `careers/resumes/` (or build one from `careers/profile.md`).
2. **Tailor resume truthfully (zero hallucination):**
   - Reorder bullets and projects so the most JD-relevant verified accomplishments lead.
   - Mirror the JD's truthful terminology only where the user genuinely holds that skill.
   - Keep a crisp 1-page single-column layout (2 pages only for 10+ years or academic CVs).
   - **Never** invent skills, tools, employers, metrics, titles or dates not in `careers/profile.md`.
   - Record a concise `changes` list (2-4 bullets explaining every edit) for the Review Site.
   - Save JSON to `careers/resumes/tailored/<app_id>.json` and render PDF via `node starters/scripts/render-resume.mjs <in.json> --out careers/resumes/tailored/<app_id>.pdf`.
3. **Customize personal statement & screening Q&A (`careers/qa/<app_id>.md`):**
   - Inspect the live ATS form (or `wellfound#get_job_application_form` / saved JD) for custom prompts ("Why this company?", short cover note / personal statement, technical/domain prompts, logistics).
   - Write crisp, specific, human-sounding answers grounded in `careers/profile.md` and real company research.
   - Leave `[confirm]` for any factual field missing from `careers/profile.md`.
4. Update the tracker row (`resume_file`, `qa_file`, `status` = `ready_for_review`).
