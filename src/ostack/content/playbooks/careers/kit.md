---
kit: 1
name: careers
title: O11 Careers
summary: Build your Job TAM, tailor truthful resumes and statements, review applications on a Claude or HTML site, apply on your sandbox, and hand off outreach and follow-ups to Outbound.
release: 0.13.6
license: MIT
category: productivity
visuals:
  - visuals/1.webp
entry: careers-setup
requires:
  - kit: gtm
    why: Runs hiring-manager outreach, alumni coffee chats, inbox replies, booking and follow-ups.
related:
  - kit: social
    why: Optional LinkedIn presence alongside your job search.
uses:
  hosts:
    - boards.greenhouse.io
    - boards-api.greenhouse.io
    - jobs.lever.co
    - api.lever.co
    - jobs.ashbyhq.com
    - api.ashbyhq.com
    - wellfound.com
    - workatastartup.com
    - "*.workatastartup.com"
    - linkedin.com
    - "*.linkedin.com"
    - indeed.com
    - levels.fyi
    - glassdoor.com
  effects: [read, write, send, spend]
settings:
  - id: mode
    label: Pipeline mode
    type: choice
    choices: [apply-and-outreach, apply-only, coffee-chats, direct-outreach]
    default: apply-and-outreach
    scope: person
    help: "apply-and-outreach: build Job TAM, apply, and run outreach via Outbound. apply-only: Job TAM and applications only. coffee-chats: networking via Outbound. direct-outreach: reach hiring managers directly via Outbound."
  - id: apply_mode
    label: Application mode
    type: choice
    choices: [review-prefill, prep-only, auto-simple-ats]
    default: review-prefill
    scope: person
    help: "review-prefill: prep resume and statement, approve on your Review Site, then prefill the ATS. prep-only: prep files only. auto-simple-ats: submit approved clean Greenhouse/Lever/Ashby forms without CAPTCHAs on your sandbox or browser."
  - id: review_surface
    label: Review and notification surface
    type: choice
    choices: [claude-site, local-html, chatgpt-site, email, slack]
    default: claude-site
    scope: person
    help: Where waiting applications are presented so you can click Approve, Edit or Skip.
  - id: min_fit_score
    label: Minimum fit score
    type: number
    default: 3.5
    scope: person
    help: Roles scored below this (1 to 5) are skipped instead of tailored.
  - id: apps_per_day
    label: Applications per day
    type: number
    default: 8
    scope: person
    help: Most roles tailored and queued for review per day.
workflows:
  - id: setup
    title: Set up O11 Careers
    skill: careers-setup
    summary: Parse your resume into a truthful profile, pick your mode, tracker, review surface and sandbox, and configure Outbound if you want outreach.
  - id: tam
    title: Build and refresh Job TAM
    skill: careers-tam
    summary: Prospect fresh roles and target companies, snapshot JDs, score fit, save to your pipeline and feed targets to Outbound.
    schedule: { days: weekdays, at: "08:00" }
  - id: apply
    title: Tailor, review and apply
    skill: careers-apply
    summary: Customize truthful resumes and personal statements, publish your Review Site for quick approvals, and apply on your sandbox or browser.
    schedule: { days: weekdays, at: "09:00" }
---
O11 Careers turns your job search, internship hunt or coffee-chat networking into a repeatable pipeline run by your own
agent (Claude, ChatGPT, Codex, Cursor or Antigravity) using whatever tracker you already have (Google Sheet, Notion,
Airtable, a CRM or local CSV files).

Installing **O11 Careers** automatically installs **Outbound (`gtm`)** alongside it so both kits stay up to date
independently with zero duplicated outreach skills:
- **O11 Careers** owns your truthful career profile, **Job TAM** discovery, fit scoring, truthful resume and personal
  statement tailoring, **Review Site** approvals (Claude artifact/site, ChatGPT site or local HTML), sandbox/browser
  applying, and 1-page interview/coffee-chat prep briefs.
- **Outbound (`gtm`)** owns all cold & warm outreach, alumni coffee-chat sequences, contact discovery, email
  verification, inbox reply triage, calendar booking, `needs you` handoffs and follow-ups.

Pick any mode or combine them:
- **Apply + Outreach (`full-time`, `internships`):** build a fresh Job TAM, review & apply consistently, and feed target
  companies/roles straight into Outbound for parallel hiring-manager, recruiter or alumni outreach.
- **Apply only (`apply-only`):** build a fresh Job TAM, customize resumes/statements, click Approve on your Review Site,
  and apply on your sandbox or browser with zero cold outreach (Outbound stays idle).
- **Coffee chats (`coffee-chats`) / Direct outreach (`direct-outreach`):** build a target company TAM here and run
  alumni coffee-chat or founder outreach and follow-ups through Outbound.
