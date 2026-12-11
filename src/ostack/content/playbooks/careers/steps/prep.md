---
summary: Generate a 1-page Interview or Coffee Chat Prep Brief before every call, plus a <24h thank-you note and referral chain after.
used_by: [apply]
changed: 0.13.6
change: Kept in O11 Careers as a career-specific brief triggered whenever Outbound or an ATS books a call.
---
Whenever an interview, recruiter screen or coffee chat is booked (by Outbound `gtm` or directly from an ATS invite),
write a 1-page brief at `careers/prep/<date>-<company>-<name>.md`:

1. **Who you're meeting:** role, career path, shared ties (alma mater, past companies), and 2-3 recent posts/talks/projects (`linkedin.user.profile`, `linkedin.user.posts`, `web.search`).
2. **Company snapshot:** recent funding/news (`predictleads.companies.news_events`), business model, comp range (`levels.fyi#get_salary_data`) and culture notes (`brightdata.x.companies-glassdoor-reviews`) when relevant.
3. **Your positioning (strictly from `careers/profile.md`):**
   - Tight 60-second intro tailored to this person.
   - 3 verified STAR stories / quantified wins mapped to the saved JD (`careers/jds/<app_id>.md`) or their team's domain.
4. **Sharp questions to ask:**
   - 3 specific questions tied to their career move, team priorities or what separates top performers on their team (never generic "what do you do day-to-day?").
   - For coffee chats, always include the closing question: *"Who else on your team or in your network do you think I should speak with to learn more about this space?"*

After a completed call: draft a 3-4 line thank-you note within 24 hours citing one concrete insight from the chat, and
pass anyone they recommended straight into Outbound (`gtm`) at rank #1 as a warm referral.
