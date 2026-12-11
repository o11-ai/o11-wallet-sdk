---
summary: Delegate all hiring-manager outreach, alumni coffee chats, inbox triage, booking and follow-ups to the installed Outbound (gtm) kit.
used_by: [setup, tam, apply]
changed: 0.13.6
change: Replaces duplicated outreach skills by composing with the required gtm (Outbound) kit.
---
O11 Careers **does not** re-implement outreach, contact finding, email verification, sending, inbox reading, calendar
booking or follow-ups. Installing `careers` automatically installs **Outbound (`gtm`)** via `requires: [gtm]`, so both
kits stay up to date independently.

## 1. Confirm Outbound is installed
Check installed kits (`o11 kit list` or `kit_read`). If `gtm` is somehow missing (e.g. removed manually), install it
with `o11 kit add gtm` (or `kit_manage add`).

## 2. Skip cleanly in `apply-only` mode
When `mode` is `apply-only`, leave Outbound's schedules off and push nothing into Outbound's TAM.

## 3. Configure a Careers audience inside Outbound (`gtm`)
During `careers-setup`, create dedicated audience files in Outbound (`gtm/audiences/careers/` for hiring-manager /
recruiter / direct outreach, and/or `gtm/audiences/coffee-chats/` for alumni & informational chats) with only the
career-specific rules:
- **Who you are:** point Outbound's `company.md` in that audience to `careers/profile.md` (truthful wins, school/alma mater, portfolio link, never-claim rules).
- **Who to target (`qualify.md`):**
  - Full-time (<250 emp): hiring manager first, then recruiter; (>250 emp): domain recruiter + team alumnus/peer.
  - Internships / Coffee chats: university alumni (Analysts, Associates, Engineers, PMs) first, then junior peers / university recruiters.
- **Writing rules (`write.md`):**
  - Hiring manager / recruiter: 3-4 sentences (<85 words), exact role applied for, 1 verified win from `careers/profile.md`, 1 low-friction ask, zero PDF attachment on email #1.
  - Coffee chats: **never ask for a job, internship or referral in email #1**; lead with shared alma mater or observed work, ask for 10-15 min of perspective (<80 words, zero self-deprecation).
- **Light follow-up cadence (`follow-up.md`):** `days: 4, 10` for hiring outreach; `days: 5` (at most 1 polite bump) for coffee chats.
- **Handoffs (`handoff.md`):** always hand off interview invites, coding OAs/take-homes, offers/comp questions and warm referral intros to `o11/needs you`, and generate a 1-page Prep Brief (`careers/steps/prep.md`) whenever a call or interview is booked.
- **Rejection-aware silence:** when an ATS rejection arrives in Outbound's `inbox` step, update the matching role in `applications.csv` (or the user's tracker) to `rejected` and pause cold follow-ups tied to that role.

## 4. Ongoing handoff during `careers-tam` and `careers-apply`
- In `coffee-chats` / `direct-outreach`: `careers-tam` appends new qualified `target` companies directly into the Outbound audience's TAM.
- In `apply-and-outreach`: as soon as a role is `applied` (or `approved`), `careers-apply` appends the company + role title + req ID into the Outbound audience's TAM so Outbound's next scheduled run sends the paired message automatically.
