# Truthful resume and personal statement tailoring

Tailoring improves callbacks only when it clarifies real alignment without sounding robotic or inventing facts.

## 1. Zero-hallucination rules
Every claim must trace directly back to `careers/profile.md`:
- **Allowed:** selecting the closest role track, reordering bullets/projects so the most JD-relevant verified work leads, mirroring the JD's truthful vocabulary where the user genuinely holds that skill, and tightening bullets into `Action + Scope + Verified Metric`.
- **Forbidden:** inventing skills, tools, employers, titles, certifications, metrics or dates; hiding invisible keyword text.

Always include a `changes` array in the tailored JSON so the Review Site shows the exact diff at a glance.

## 2. ATS-safe PDF layout
`starters/scripts/render-resume.mjs` + `starters/templates/resume.html` render a clean single-column layout with
selectable text and standard headings (`Experience`, `Projects`, `Education`, `Skills`) so Greenhouse, Lever, Ashby and
Workday parse every line cleanly.

## 3. Personal statements & custom screening answers (`careers/qa/<app_id>.md`)
- Keep "Why us?" / personal statements to 3-5 grounded sentences tying one real product/team fact to one verified win from `careers/profile.md` (zero AI fluff like "thrilled to apply" or "passionate self-starter").
- Pull logistics (work authorization, sponsorship, start date, location, comp) verbatim from `careers/profile.md`; mark anything missing `[confirm]`.

## 4. Platform behavior
- **Greenhouse (`boards.greenhouse.io`) / Lever (`jobs.lever.co`) / Ashby (`jobs.ashbyhq.com`):** clean single-page forms; watch for Turnstile/CAPTCHA and pause cleanly when shown.
- **Wellfound (`wellfound.com`):** includes a short founder note — use a tight 3-sentence personal statement.
- **Workday (`*.myworkdayjobs.com`):** multi-page forms with account walls and clunky parsing — always use `review-prefill` or `prep-only`, never unattended auto-submit.
