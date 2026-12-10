---
kit: 1
name: growth
title: Growth
summary: Work out how a company or a creator grew from public evidence, and turn it into plays you can copy.
release: 0.13.6
license: MIT
category: research
visuals:
  - visuals/1.webp
uses:
  effects: [read, spend]
workflows:
  - id: full
    title: Full teardown
    skill: ostack-growth-teardown
    summary: Give it a company's website. Get how it grew over the last two years (search, ads, social, product loops, funding and hiring, lined up against its traffic), then ten plays to copy, each with a prompt to paste.
  - id: content
    title: Content teardown
    skill: ostack-growth-teardown
    summary: Give it a company. Get what it posts on X, LinkedIn, YouTube, Instagram, TikTok and Reddit, which posts win on each, and fill-in formulas for titles, covers and hooks.
  - id: videos
    title: Videos for your stage
    skill: ostack-growth-teardown
    summary: Give it a company and your own stage. Get the short videos it posted when it was your size, with the hooks, formats and sounds to remake for your product.
  - id: creator
    title: Creator blueprint
    skill: ostack-growth-teardown
    summary: Give it a person's handle. Get their platforms, posting rhythm, best content patterns and what they sell, then five plays to copy.
---
Growth research your agent runs when you ask. It reads a company's or a creator's public footprint (site, traffic estimate, search, ads, posts, mentions, links and open jobs) with data routes from your o11 wallet, and turns what worked into plays you can copy. Every finding is marked seen or inferred, every count is dated, and each paid call is quoted first and kept under a spending cap ($3 by default). It never signs in, fills in a form or messages anyone.

Start a job by asking your agent in your own words, for example:

- **Full teardown:** "How did acme.com grow? We're a seed-stage team."
- **Content teardown:** "What content works for Acme on LinkedIn and X?"
- **Videos for your stage:** "What TikToks did Acme post when it was our size?"
- **Creator blueprint:** "Break down how @handle grew on YouTube."

Each teardown is a local folder (`growth-teardown/<target>-<date>/`, or one you name) holding the raw results, the CSVs, the report in markdown and one HTML file. Nothing is uploaded. The o11 workspace holds only the team's text rules for the steps below. Workflows run on request; they have no schedule.
