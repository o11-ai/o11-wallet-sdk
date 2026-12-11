---
summary: Present prepped applications on a native Review Site (Claude artifact/site, ChatGPT site or local HTML) and notify the user for one-click approvals.
used_by: [apply]
changed: 0.13.6
change: Supports Claude artifact/site, ChatGPT site, local HTML board and email/Slack notifications.
---
Make reviewing a daily batch take 2 minutes: click **Approve, Approve, Approve** (or Edit / Skip) on every prepped role.

## 1. Build the Review Site matching `review_surface`
Always refresh the standalone HTML Review Board first:
```sh
node starters/scripts/review-board.mjs --dir careers --out careers/review-board.html
```
Then present it using whatever native surface the user's agent and preferences support:
- **`claude-site` (default in Claude):** render the Review Board directly as an interactive **Claude Artifact / Site** (or open `careers/review-board.html`) with Approve / Needs Edit / Skip buttons per role, fit score, comp range, exact resume diff (`changes`), customized personal statement & Q&A, and one-click decision export.
- **`chatgpt-site` (in ChatGPT):** render the interactive Review Board in a ChatGPT Canvas / Site preview.
- **`local-html` (Codex, Cursor, Antigravity or local machine):** give the user the direct path to `careers/review-board.html` (works offline in any browser, saves choices to `localStorage`, exports `review-decisions.json`).
- **`email` or `slack` notification (optional alongside any surface):** send a crisp digest with the waiting count, top roles (fit score + 1-line summary + resume changes), and link/path to approve — or let the user reply `"approve 1, 2, 4; skip 3"` directly!
- **Tracker-native approval:** if the user lives in Google Sheets, Notion or Airtable, moving a row's status from `ready_for_review` to `approved` or `skipped` works identically.

## 2. Ingest decisions before applying
At the start of every `apply` run:
- Read `careers/review-decisions.json` (if exported), chat/email replies, or updated Sheet/Notion statuses.
- Apply every `approved`, `skipped` and `edit` decision back to `applications.csv` (or the user's tracker), re-tailoring any `edit` rows with the user's notes, and archive processed decision files under `careers/archive/`.
