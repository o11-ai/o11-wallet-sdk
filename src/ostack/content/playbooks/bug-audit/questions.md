# bug-audit setup questions

Asked by the ostack-setup skill when the bug-audit playbook is enabled; their ids are `bug-audit/<id>`. Each `## <id>` section is one topic. `Since` is the release that added it, so after an upgrade only new topics are asked. Releases may add sections, but never rename or remove an id.

All of these are the team's: an owner or admin answers them once, and their files are team files (`o11 ostack files write <path>`). "Writes" names the file path. Read the repo first (its README, deploy config, package manifests, CI workflows, environment variable names and SDK imports) and the live site, and suggest an answer to each question from what you found, so the user only confirms or corrects it.

`Infer` says where the agent finds the answer itself before asking anyone (the ostack-setup skill's `references/first-run.md`); "Use the default" means never ask, and list it as an assumption. `Ask` is for when nothing can be inferred, or when someone wants to change the answer later. Never ask for or save a secret: access goes through the person's own CLIs, MCP servers and connectors.

## product
Since: 0.13.6
Ask: What is live and who uses it? Which apps, domains or services matter most, which are deprecated, and which accounts are your own team's (to leave out of user counts)?
Infer: Apps and services from the repo (workspace folders, deploy configs, routes, domains in config) and the live site; deprecated ones from READMEs, agent instruction files and apps with no deploy or no recent commits; the team's accounts from the sign-in domain and the repo's committers' email domain.
Default: Every deployed app is live. Internal users are anyone signed in with the team's email domain. Window 7 days, compared with the 30 before.
Writes: `bug-audit/product.md`: live apps and domains (with the paths that earn money or matter most first), deprecated apps (reported only when they error, cost money or are a risk), internal users to exclude (domains, ids or a property), and any window that differs from the settings.
Check: List the live apps with their domains and the deprecated ones, and ask whether anything is missing.

## sources
Since: 0.13.6
Ask: Where does production record what happens? Product analytics, error tracking, edge or hosting logs, cloud logs, billing, the production database, the repo, alert emails and support. How does your agent read each one?
Infer: From SDK imports and config in the repo (a PostHog, Sentry or Datadog client; wrangler, vercel or Terraform files; a Stripe client; a database URL's provider), the CLIs and MCP servers this agent can already use, and connected email or support tools. Try one read-only call on each; never ask for a key.
Default: Every source the repo uses that this agent can read now, each read as its recipe in the ostack-bug-audit skill's `references/sources/` says. Sources it cannot read yet are listed with what is missing.
Writes: `bug-audit/sources.md`: one section per source with how to reach it (CLI, MCP server, connector or read-only database role), project or account ids (never keys), what matters there, and any query limits.
Check: Make one small read-only call per source (last hour's error count, one row count) and show which worked and which need access.

## known
Since: 0.13.6
Ask: Is there anything I should not report? Known noise, running experiments, deliberate limits or decisions such as "404s on /old-* are expected".
Infer: Running experiments and feature flags from the analytics and flag tools; deliberate behaviour from code comments, docs and recent pull requests. Start with what the first audit's verify step marks intended.
Default: Empty until the first audit; it grows every time someone says a finding is intended.
Writes: `bug-audit/known.md`: one line per entry with what it is, why it is not a bug, who decided and the date. Entries can carry an expiry ("until the checkout test ends").
Check: Show the entries and how many first-pass findings each would have dropped.

## report
Since: 0.13.6
Ask: Where should the report and the ledger go? A private file in the repo, a private GitHub issue, Linear, Notion? Should the audit run every Monday morning?
Infer: The ledger from the tools the repo and team use (an issue tracker linked in the README, a Linear or Notion connector). The report always defaults to a private file.
Default: The report goes to a dated file in the repo's ignored output folder (`output/bug-audit/<date>.md`, added to `.gitignore` if it is not ignored yet) and a short summary in chat. The ledger is `output/bug-audit/ledger.md`. No schedule until the person says yes.
Writes: `bug-audit/report.md`: where the report goes, where the ledger lives and how to update it, who gets security findings, and whether the weekly run is on (`o11 ostack schedule on bug-audit/audit` once they say yes).
Check: Write an empty ledger where it says, show where it is, and confirm the folder is ignored by git.

## fix
Since: 0.13.6
Ask: How should fixes ship? Which branch do pull requests target, which tests and checks must pass, who reviews, and how are database changes handled?
Infer: The default branch and pull request template, CI workflows, test commands in package manifests, CODEOWNERS, migration tooling, and any agent instruction file in the repo (its rules win).
Default: A new branch per fix, a pull request into the default branch, the repo's own tests for what changed, never merged. Schema or migration changes are flagged in the pull request, never run against a shared database.
Writes: `bug-audit/fix.md`: branch naming, the target branch, required checks, how to measure before and after, who approves, and the migration rule.
Check: Show the branch, target and test command the next fix would use.
