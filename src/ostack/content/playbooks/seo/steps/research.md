---
summary: Where search data comes from, how to check it, and how to read it.
used_by: [audit, growth, tracking]
changed: 0.13.4
change: "Search Console is reached with o11 accounts connect: it answers at once when your agent's card has the account, otherwise it gives you a link to add the Google account you already connected, or to sign in."
---
Every number comes from a real call made in this run, a saved pull under 7 days old, or a dated report in the team's
files, never from memory. Use the best and freshest data the wallet offers: when two sources disagree, say so and keep
both; never average them.

You choose the provider for each kind of data. `o11 providers <capability>` (`providers` over MCP) lists the tools that
do it, each with its price, whether a miss is billed, hit rate and the fields it accepts. Name the tool you used in the
report. The capabilities this playbook reads:
- **Keywords:** `google.domain.ranked-keywords`, `google.keywords.volume`, `google.keywords.ideas`, `google.keywords.trends`.
- **Results pages:** `google.serp.organic`, `bing.serp.organic`.
- **Links:** `web.backlinks.summary`, `web.backlinks.list`, `web.url.metrics`.
- **Pages, video and Perplexity:** `web.extract`, `web.map`, `video.transcript`, `ai-search.perplexity.answer`.

Each call takes the provider's own fields, for example:

```bash
o11 call dataforseo.google.domain.ranked_keywords --input '{"target":"acme.com","location_code":2840,"language_code":"en","limit":200}'
```

AI answers and other data by exact tool id. Run `o11 inspect <id>` first for its inputs and price:
- **ChatGPT:** `dataforseo#ai/chatgpt-search`, or `cloro.ai-search.chatgpt.scrape`.
- **Gemini:** `cloro.ai-search.gemini.scrape`, or `dataforseo#ai/gemini-search`.
- **Google AI Mode:** `crawl4ai.google.serp.ai_mode`, or `cloro.google.serp.ai_mode`.
- **Google AI Overview:** `crawl4ai.google.serp.organic` with `"source":"google"` returns its text and sources when
  Google showed one. `serpapi#google/ai-overview` only works with a page token from a Google search made in the last minute.
- **LLM mentions** (which brands, domains and pages AI answers name for a search): the
  `dataforseo.x.ai-optimization-llm-mentions-*` tools, such as `-search-mentions-live`, `-target-metrics-live`,
  `-top-mentioned-domains-live` and `-top-mentioned-pages-live`. About $0.10 a call.
- **Fetch a page as a crawler, without JavaScript:** `litescrape.web.fetch.post` with `user_agent`, `"engine":"curl"`
  and `"respond_with":"html"`.
- **Full backlink lists:** `dataforseo#backlinks/backlinks` or
  `ahrefs#site-explorer/all-backlinks`, for the dofollow, placement and page traffic fields `links` filters on.

For anything else, find the tool by what it does, inspect it, and call it: `o11 discover "domain organic competitors"`,
then `o11 inspect <id>`. The usable rate is a good first thing to compare.
What to look for that way: organic competitors of a domain, a domain's top pages, keyword difficulty and search intent,
referring domains, backlink gaps between domains, Copilot answers, page speed and Core Web Vitals, and an on-page audit
of a URL. Flag any result you used that was bad (`o11 rate <id> not-useful --issue empty`). Never make up a tool id.

**Search Console** is the site's own truth for clicks, impressions, average position and which pages Google indexed. It
reads only through the user's own Google account, connected to o11, and the calls are free:
`google-search-console.performance` (clicks, impressions, CTR and position by page, search, country or date),
`google-search-console.url_inspection` (whether Google indexed a URL and why not; about 2,000 a day per site) and
`google-search-console.sitemaps`. Get the account with
`o11 accounts connect google-search-console --task "Read Search Console for SITE" --wait` (MCP: `connect_account`). When
this card already has it, it answers at once with the account. Otherwise it gives a link to send the person: they add
the Google account they already connected to o11, or sign in to Google, and the command waits for them. Then call with
`--credential-mode customer --connection <id>`. If they do not finish, say so in one line with the link, and carry on
with third-party data, labeled as estimates. Third-party volumes and positions are estimates; when Search
Console and an estimate disagree about the team's own site, Search Console wins.

**Check every results page before using it.** A results page can come back looking complete while it is wrong:
- On a brand search, the brand's own domain must be in the top 10. When it is missing, retry once, then use another
  tool for the same search, and say which one you used.
- On a buying search, at least 2 of the top 3 titles must match what was searched.
- Unwrap redirect links (`google.com/goto?...`, `google.com/url?q=...`) to the real URL before comparing or counting.
A results page that fails twice is left out and named in the report; never cluster or lock a page format on it.

**Save raw pulls.** Save each paid result beside the content plan (default `seo-data/<date>/<tool>-<search>.json`, never
in a folder the site publishes) with the tool id, input, date and cost. Reuse a saved pull of the same tool and input
for up to 7 days instead of paying again; after that, pull it again. Tracking's weekly numbers are always pulled fresh.

Reading the data:
- **Volume** is monthly searches in the market from `seo/site.md`. Low volume with clear buying intent beats high volume
  that only reads.
- **Difficulty** (0 to 100): a young site (few referring domains) wins under about 30 first; aim higher as authority grows.
  Check by looking at who ranks: if the top 10 holds pages from sites as small as this one, it is winnable.
- **Intent** comes from the results page, not the words: read the top 10 for the search and write the kind of page
  Google already rewards (a comparison, a list, a guide, a tool, a product page). `topics` locks it before a draft.
- **AI answers**: for the team's priority searches, ask the assistants the question a buyer would and note whether the
  team, its competitors and which sources are named. Pages that AI answers cite are worth studying and earning links from.

Every paid call is quoted first. Keep each run to the work it needs; never skip data that would change the decision.
