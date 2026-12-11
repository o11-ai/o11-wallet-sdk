---
summary: Apply hard knockout filters and score every discovered role honestly from 1.0 to 5.0 against the user's profile.
used_by: [tam]
changed: 0.13.6
change: Refactored for Kit Standard v1.
---
Evaluate each `discovered` role against `careers/profile.md` and `careers/qualify.md` using the saved JD snapshot.

## Hard knockouts (automatic `skipped` with exact reason)
- Company is the user's current employer or in `do-not-contact.csv`.
- Explicit visa/work-authorization mismatch or required security clearance the user does not hold.
- Hard location/on-site mismatch with `careers/profile.md`.
- Seniority mismatch too wide (e.g. Staff role requiring 8+ years for a new grad, or intern role for a senior lead).
- Posted compensation clearly below the user's floor in `careers/profile.md`.
- Closed posting or excluded third-party staffing mill.

## Fit score (1.0 to 5.0, evidence only)
1. **Core skills & domain match (35%)** — verified overlap with `careers/profile.md`.
2. **Experience & seniority alignment (25%)** — years and ownership scope.
3. **Role & career trajectory fit (15%)** — matches stated goal and tracks.
4. **Freshness & conversion odds (15%)** — posted <48h ago, direct ATS, company stage or alumni overlap.
5. **Compensation, location & company quality (10%)**.

Write `fit_score` and a concise 2-line `fit_summary` (top 2 matches + top 1 gap).
- Below `min_fit_score` (default `3.5`): mark `skipped` with reason. Never loosen scoring to hit daily volume.
- At or above `min_fit_score`: mark `scored`.
- For standout matches (`4.0+`), optionally pull comp benchmarks (`levels.fyi#get_salary_data`) and company news (`predictleads.companies.news_events`) within budget.
