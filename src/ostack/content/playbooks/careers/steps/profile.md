---
summary: The user's master truthful career ledger that every fit score, tailored resume, personal statement and Outbound note draws from.
used_by: [setup, tam, apply]
changed: 0.13.6
change: Refactored for Kit Standard v1 with Outbound dependency.
---
`careers/profile.md` is the single source of truth for everything true about the user. Every fit check, tailored resume,
personal statement, screening answer, prep brief and Outbound message pulls strictly from this file.

Keep these sections current:
- **Summary & tracks:** 1-3 role tracks (e.g. Backend Engineer, Product Manager, IB Analyst).
- **Verified experience:** employer, title, dates, location and quantified accomplishments with real numbers only.
- **Projects & proof:** shipped work, GitHub repos, papers, portfolios or deals with real links.
- **Education & alumni networks:** university, degree, graduation year, honors, clubs and past employers (used by Outbound for alumni matching).
- **Skills & stack:** tools, languages and domain skills genuinely used.
- **Logistics & constraints:** work authorization / visa sponsorship needs, locations / remote preference, earliest start date and optional compensation floor.
- **Never claim:** anything off-limits (confidential deals, NDA work, skills the user does not want interviewed on, employers to keep private).

Hard rule: **evidence over guesses.** Never invent a metric, date, skill, employer, title or relationship. Mark missing
facts `[confirm]` and save the user's answer back to `careers/profile.md` once confirmed.
