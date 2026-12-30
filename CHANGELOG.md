# Changelog

## 0.1.148

- Setup keeps the person's own tracking choice when they turn down the first lookup.

## 0.1.147

- An agent set up with the wallet's prompt now asks before it runs a first lookup, as it does with the shared prompt.

## 0.1.146

- The shared setup prompt is shorter, and the agent asks before it runs a first lookup.
- A mistyped command such as `o11 kti` or `o11 walet` now names the closest one.
- The SDK works inside Cloudflare Workers, which refused its requests before sending them.

## 0.1.145

- Added `o11 kit show <kit> [path]` to read an added kit's guide, its file list or one file.
- Common names for a command now run it, such as `o11 find`, `o11 run`, `o11 kits` and `o11 get_invocation`. Other unknown commands name the closest one, and `o11 --json COMMAND` works.
- A command that needs a sign-in now says how to sign in.

## 0.1.144

- The link for raising a shared budget opens the budget list in the wallet, where it moved from Billing.

## 0.1.143

- In a sandbox with a read-only config folder, what setup's last command keeps for the next chat is no longer lost.

## 0.1.142

- `o11 mcp` sends usage events that are waiting when it starts, so a setup that ended with an offline command is counted by the next chat. In a sandbox that can't write to the config folder, those events wait in the temporary folder.

## 0.1.141

- A free setup search that is refused can be tried once more with another free tool, and the CLI names one. Before, only a lookup paid by the signup gift got a second try, so an account without the gift ended setup with nothing found.

## 0.1.140

Setup runs as four commands: install, `o11 setup --finish`, one lookup, `o11 setup --message`.

**Sign-in**
- `o11 setup --finish` signs a new email account in, registers MCP with Codex or Claude Code, saves the o11 preference if asked, and checks that all of it works. It carries on when this computer is already signed in to that wallet.
- The installer says when a computer is already signed in, and `o11 login --email` during a setup then says what to run next.
- `o11 login --email` waits out a short sign-in rate limit and tries once more.

**The lookup**
- It runs as its own command. The lookup flags 0.1.139 added to `--finish` are still accepted. The search phrase check from 0.1.136 is gone, and the CLI no longer writes example requests for a kind of work. The agent decides both for the person.
- `--signup-gift` no longer needs caps or a run ID. The CLI quotes the lookup, holds that price and stops before paying when it is above $0.50 or your own `--max-cost-micros`. It can now reveal work emails and other results priced per row.
- `o11 batch TOOL --rows FILE --setup-sample INTENT:SOURCE --signup-gift` spends the signup gift on a whole list, so tools that answer for one person at a time work too. It prints each person's name, email and phone number. Companies found as web pages are listed too, the ones that can be reached first, and each only once. Search rankings keep their volumes, positions and links. An interrupted list finishes at the price it started with.
- `o11 call` and `o11 status` take `--brief`, which prints a list as short rows with their IDs, so a search of 50 people can be read and chosen from at once. A list that fails on every row says why.
- People and companies need ten rows or $0.20 of them. Rankings or data can be complete in one cheaper call.
- A setup lookup waits at most 90 seconds. `o11 status ID` saves an answer that arrives later, so the message can still use it.
- A lookup that wasn't charged, because it failed or found nothing, can be tried once more.
- Searching the catalog, inspecting a tool and quoting a price are tried once more when the wallet says it is busy. Paid calls never are.
- Without the gift, a setup lookup is free unless you name a price. Several free ones can share one `--run-id`. A setup that uses one run ID throughout keeps the free searches, the lookup and its second try apart.

**The welcome message**
- `o11 setup --message FILE` (or `-`) prints the welcome message from the agent's own words, and the agent sends that text as its reply. It checks every example, count, email and phone number against the saved lookup, and explains what to fix. After two failed fixes it prints the message without the unsupported part.
- `o11 setup --offline --message -` does the same without the network or the home folder, so it runs inside an agent's sandbox without an approval. The kit list comes from the last setup check.
- The price of the lookup is kept out of the message.
- An example is matched to its row in any language. For people or companies to contact, every example needs an email or phone number. The message says how many of each the saved spreadsheet holds and where it is.
- Some things are asked about once and then accepted: an unused signup gift, notes on what was saved, a request too thin to paste, a third request that names no kit or VM, an email address its provider didn't confirm, and a result the message leaves out.

**What is saved**
- The rows a setup lookup returns are saved as a CSV in Downloads, readable only by you. Emails and phone numbers printed on a web page get their own columns. Contacts the agent typed into a list are never reported as found.
- A saved lookup belongs to one sign-in, wallet and card. Signing in again clears it, and it is deleted after a day. A refused second lookup or a later free search doesn't replace a paid answer.
- `o11 setup` lists the verified kits the wallet offers.

## 0.1.139

- Quick email setup can run a relevant, authorized public search using a direct o11 tool and its actual filters. It checks the live tool, price, unused gift and final receipt. Existing buyer-phrase commands still work.
- Preserve permitted setup labels and multiple sources of intent. Leave unknown details unset and keep local work descriptions out of analytics.
- Follow-ups distinguish hiring, job applications, prospecting, competitor research and other goals. Setup shows only results it can substantiate.

## 0.1.138

- macOS and Linux installers can download a smaller gzip archive. The installer still checks the executable against its release checksum.
- After a confirmed email code, sign in immediately when the wallet has not been polled yet.
- Finish a fresh email sign-in, register and verify MCP, and check wallet access with one command. With explicit permission, save the o11 preference and run one quoted, read-only prospect lookup against the signup gift.
- Check connection permissions while the wallet loads the selected card’s balance.

## 0.1.137

- With usage telemetry on, `o11 login` tells the wallet which coding agent ran it, so the wallet offers that agent's own sign-in first. Grok's CLI is now recognized. Set DO_NOT_TRACK=1 or O11_TELEMETRY=0 to send nothing.

## 0.1.136

- Before spending signup credit on prospecting, the CLI stops a brand mention search for a technology name alone, such as “MCP server”. Use a specific customer need or skip the lookup.

## 0.1.135

- Setup uses categories by default. Share a written goal only with explicit approval of the exact sentence.
- With your approval, `--signup-gift` spends $0.20–$0.50 of an untouched signup gift on one eligible lookup. The setup receipt shows what ran and what it cost.
- A setup code links the copied prompt to sign-in and the first check or sample. Set DO_NOT_TRACK=1 or O11_TELEMETRY=0 to disable CLI analytics.

## 0.1.134

- `o11 login` reads Claude's and Codex's sign-in output with the same code the wallet uses. Sign-in works as before.

## 0.1.133

- Timed setup checks report elapsed time and readiness alongside login attempts. Set DO_NOT_TRACK=1 or O11_TELEMETRY=0 to disable analytics.

## 0.1.132

- The smallest top-up is $10, where it was $5: `o11 topup`, paying with a saved card and auto-reload. An auto-reload saved with less now refills $10. `o11 topup` without an amount reads the current limits.

## 0.1.131

- Bundlers can skip the billing validator when a page imports only tax ID types and labels. Billing inputs and validation rules stay the same.
- Connection forms can load the amount validator without importing the rest of the tool schemas.

## 0.1.130

- `billsMiss` in the providers answer is `null` more often: whenever it isn't certain that a call that finds nothing is free or billed, such as when a backup may answer. The table of `o11 providers` says `unknown` for it, where it printed `-`.
- A reported call says in `callerSetMaximum` whether you set its maximum. With none, `maxCostMicros` is what the wallet and card could still spend.
- With usage telemetry on, the CLI sends the operating system's name with its wallet requests, so a failure on one system can be told apart.

## 0.1.129

- A seller can show that a domain is theirs. `o11 selling domain` gives the workspace's verified domains, its code and the places for it, and `o11 selling check-domain` looks for the code now. `--use DOMAIN` names another domain the seller owns. Listing and selling work without it.
- `inspect` gives `seller.domainVerified` for a tool whose seller showed that the website's domain is theirs. It says who the seller is, not how good the tool is.

## 0.1.128

- A tool that passes on what the provider charges says so instead of showing "$1.00" for each unit: "What the provider charges for the call, up to $5.00", or that a quote shows the most it can cost. `o11 inspect` prints it, and `o11 inspect --json` has the most a call can be charged as `chargeMaxMicros` where the provider states it.

## 0.1.127

- If a call is under way when o11 first reads a supplier's higher price and your own maximum covers it, the call isn't refused and its answer says so in `priceNotice`. Later calls pay the new price without it, and `invoke`, `o11.*` lists and `o11 batch` don't show it. `o11 call` prints it, also with `-o FILE`, for a large result and after waiting for the call. So it does now with `notice`, which says that a tool stops on a date.
- A call refused with `reason` `PRICE_RAISED` has no `shownPriceMicros` when the earlier price can't be worked out any more. `newPriceMicros` and `nextAction` are always there. A CLI before this version prints o11's message for such a refusal, but its JSON lacks `newPriceMicros`, `requiredMaxCostMicros` and `nextAction`.

## 0.1.126

- An empty LeadsForge company preview now counts as nothing found, so a `callFirst` list goes on to its next step.

## 0.1.125

- A pending receipt has `waitingFor` while its call waits for a provider that limits requests: a `reason`, `retryAt` and a `message` that says when o11 tries again and whether anything was charged. `o11 call` and `o11 first` print it.
- A step of a `callFirst` list that has another step after it no longer waits out a rate limit that cost nothing. Its `reason` says that it was skipped and that nothing was charged, and the list goes on at once. The last step and single calls wait as before.
- `callFirst`'s `onPending` gets what the step waits for as a third argument.

## 0.1.124

- The SDK and the CLI work as before. Two published types each gain an optional field that isn't in any answer you get.
- Some calls now get a limit or an end date when you name none: 100 reviews per place for the Google Maps reviews scraper, 25 results for TheirStack companies and jobs, one page of up to 10 profiles for the LinkedIn search by name, and today's date (UTC) as the end of an Ahrefs history. The quote and the receipt say so and name the field to set. A limit or date you send is never changed.
- A refused request is explained better. For a field that takes either a list or a text, the message names the wrong entry and the values it can have.

## 0.1.123

- When a supplier raises a price above the one o11 showed, the first call fails with status `409`, `error` `CONFLICT` and `reason` `PRICE_RAISED`, unless your own maximum covers the new price. Nothing is sent, held or charged. The error gives both prices and a `nextAction`: send the same call again, raise your own maximum, or quote again. The CLI prints the same, with the flag to add.
- The receipt of a call charged by quantity can give the listed price per unit (`billing.listedRate`). `billedMicros` stays the charge.

## 0.1.121

- When the tool named by `TOOL_REPLACED` can't be called right now, `otherTools` lists other tools for the same operation that can.

## 0.1.120

- `o11 selling`, its help and `o11 selling list` say first that API listings are managed with `o11-provider`, how to get it and how to sign in, also when this connection may not manage selling. `o11 selling` alone lists.
- `o11 selling block` asks for `--reason` before it sends anything, and `o11 selling ... --json` prints errors as JSON.

## 0.1.119

- When o11 has replaced a tool, a call, quote or inspect of it fails with `TOOL_REPLACED`. Nothing runs and nothing is charged. The error's `replacement` names the tool to use instead, with its price and what changes in the request. The CLI prints the same.
- A tool that will be replaced on a set date still works until then. Its call, quote and inspect answers carry a `notice` with the date and the tool to move to.
- The recorded cause of a billing report can say what it cost on the last full day (`fullDayMicros`).

## 0.1.118

- The recorded cause of a billing report can say what it cost over the last day (`dailyMicros`).

## 0.1.117

- Clearer type comments. No behavior change.

## 0.1.116

- Reports you read back can say when and on which tool a request was refused, and give each reported call's time and listed price.

## 0.1.115

- A failed connection is recognized on Bun 1.3.12, which reports it as a plain error. A paid call or top-up whose connection dropped is again treated as possibly sent, status reads retry, and the CLI names the problem and the next step.
- `--dry-run` on commands that change something prints the request and sends nothing. `call`, `first`, `batch`, `invoke`, `avatar`, `sandbox`, `report` and `feedback` refuse it; use `o11 quote` for a call's price.
- `o11 items` lists, reads, notes, configures, retries and ends what a card owns. `resources`, `events`, `release`, `retry` and `configure-service` keep working.
- `o11 links` prints the page for what only the person can do, with the reason and the command that reads the result.
- `o11 billing lower-allowance` lowers, pauses or closes a shared allowance. It never raises or resumes one.
- `o11 request-tool` asks o11 to add a tool.
- `o11 kit options` and `o11 kit configure` read and save an added kit's settings, `o11 kit push --remove` drops binary files from a draft, and `o11 kit launch-videos archive` archives a video.
- `o11 team agents` also lists agents that hold cards; `pause-agent` and `close-agent --yes` stop one. Resuming or reassigning one stays with a person.
- `o11 retry-file` saves a call's generated file again when its copy failed, without running or charging the call.
- `o11 settings picture` picks one of your drawn avatars by number.
- `o11 kit runs` and `o11 kit results` show the team's past kit runs and the results of each message template.

## 0.1.114

- `o11 connections` says how to add a connected account to a card when the card has none, instead of printing only an empty list.
- `o11 report` no longer files the example text from a failed call's hint as your description.

## 0.1.111

- `o11 create-backend-key` saves a backend key for your own product's server to a new private file, as `create-api-key` does for card keys.

## 0.1.110

- The bundled launch-videos skill takes a template's format from its slug, so copied prompts name a template once.

## 0.1.109

- The SDK recognizes the restricted o11 Wallet plugin URL at `/mcp/claude-directory`. Standard connections still use `/mcp`.

## 0.1.108

- CLI sign-in telemetry distinguishes login steps and correlates events within the same invocation. Existing telemetry preferences still apply.
- Setup supports one explicitly approved, relevant read-only result after sign-in, with a free public example when no safe match is available.

## 0.1.107

- Ostack's setup skill and sandbox steps run a scheduled workflow once with the person and wait for their OK before turning its schedule on. They accept the shorter Ostack setup prompt, whose key block no longer names the wallet or the key's expiry.

## 0.1.106

- The CLI sends command telemetry after exit, including the last command in a session. Failed uploads can retry on the next run. Tracking preferences still apply.

## 0.1.105

- `update_profile` can record how the person heard about o11 (`heardFrom`), only when they said.

## 0.1.104

- Launch video uploads now tell the team where to watch and download the finished version.

## 0.1.103

**Changed**
- With telemetry enabled, login events include the copied prompt's optional setup code. A successful login clears the corresponding installer code.

## 0.1.102

**Changed**
- Setup samples include a short, non-sensitive goal by default. Tracking preferences still apply.
- Setup checks report inferred labels and a goal even when no sample runs. Agents skip profile questions.

## 0.1.101

**Added**
- Share reviewed setup labels with `o11 balance --share-setup`. The optional second group records the requested output, progress, frequency and source.

## 0.1.100

**Added**
- `o11 sandbox kits NAME --agent claude|codex` installs and checks kit files in a guest. Add `--probe` to test a live model turn.
- `o11 sandbox claude NAME --resume SESSION_ID` opens an existing guest session in Claude Code.

**Fixed**
- Set up a Git workspace for scheduled Codex runs and detect missing or incomplete kit installations.

## 0.1.99

**Fixed**
- `o11 call --help` shows how to group calls with `O11_RUN_ID` before the setup sample instructions.

## 0.1.98

**Added**
- With permission, add a short description of the goal to a setup sample using `--share-setup-intent`.
- Discovery shows output fields that match your query. Compact inspect shows the available field list and its source when known.

## 0.1.97

**Fixed**
- Verified E2B desktop links recover from lost responses, slow pages and focus changes. The CLI reports the recovery steps and withholds links when verification fails.

## 0.1.96

**Added**
- Check the page and a visible control before sharing an E2B desktop or browser link with `--url` and `--expect`. Child o11 sign-in now checks card access from the VM.

## 0.1.95

**Added**
- Use `o11 login links` after setup to connect Claude or Codex from your existing o11 profile. Open the provider approval link without signing into the dashboard.

## 0.1.94

**Added**
- `discover` shows the required value when a numeric field accepts only one number.
- `discover` shows available unit rates and the share of verified ratings marked useful. `call --help` shows how to read several saved rows without another purchase.
- `discover` can show recent execution times, text coverage in sampled rows and median charges for variable-price tools. Use the current quote to set your spending limit.

**Fixed**
- Large result previews now keep excerpts from the source document when a long list of replies would otherwise hide it.

## 0.1.93

**Added**
- Share a short task summary with o11 using `--intent` on supported signed-in commands. The flag is optional and respects your telemetry setting. Leave out private details and credentials.

## 0.1.92

**Fixed**
- Query-only tools that require your own account now include the connection flags in the `inspect` example.

**Added**
- Search several terms in one saved result with `o11 status ID --result-find FIRST --result-find SECOND`. Each term has its own match and continuation offset in `resultPages`.
- Read several saved calls in one command with `o11 status ID1 ID2 ID3`. Results stay in input order. Each failed read includes its ID and a suggested next step.

**Changed**
- Compact discovery reminds agents to verify claims and links against saved results before buying more data.
- Previews of large results can show a titled record alongside its related rows. Read the complete result with `o11 status ID --detailed`.

## 0.1.91

**Fixed**
- MP3 files that end on a whole second no longer round up to an extra second when estimating a hold.

## 0.1.90

**Added**
- Read a field from a saved call with `o11 status ID --result-path 'items[2].title'`. To read large JSON results in parts, start with `--result-offset 0` and follow `nextOffset`. Neither option calls the provider again.
- A signed-out `setup --json` or `doctor --json` gives the next sign-in and verification commands and exits with a nonzero status.

**Changed**
- A single matching job in `providers --query` includes the comparison. Compact discovery shows required fields for leading results when available.
- A fallback chain stops if the state of a previous step is unknown.
- Search a saved result with `o11 status ID --result-find TEXT` or repeat `--result-path` up to four times in one read.
- `sandbox run --repo OWNER/REPO` runs in the checkout once it is ready. An unconfirmed checkout stops the command.
- Sandbox uploads stop if Git cannot list a checkout. They skip nested repositories when packing files from a Git list.

## 0.1.89

**Added**
- `client.cardUsage({ month })` and `o11 card-usage [--month YYYY-MM]` read spend, holds and calls for every card a backend key created, for one UTC month, so you can bill each of your customers. Needs a key allowed to create cards.

**Changed**
- `o11 topup --help` gives the amount range, says opening a link charges nothing, and tells agents to send a checkout link as soon as a call is refused for funds (`o11 topup 25 --no-open --no-wait`). CLI telemetry records how each topup ended as `topup_outcome`.

**Fixed**
- `o11 mcp` no longer exits when it can't connect. A refused OAuth key is renewed once; a revoked or unrenewable key serves the signed-out server and says to run `o11 login --reauth`; network errors, 5xx, 408 and 429 are retried three times, then the signed-out server starts with the reason.
- CLI telemetry records sandbox request errors, ended access and half-set key environments with their real class instead of "unknown", and sends the ostack and kit error code as `error_code`.

## 0.1.88

**Added**
- Kit Standard `requires` and `related` dependencies in `kit.md`. Installing a kit with `requires` automatically installs its required kits alongside it across the CLI, MCP, API and web store.
- New O11 Careers kit (`careers`) for building a Job TAM, tailoring resumes, reviewing applications in a native review board, and pairing with Outbound (`gtm`) for referrals, coffee chats and follow-ups.

**Changed**
- Launched the Bug Audit kit (`bug-audit`) out of beta; both `bug-audit` and `careers` are now open in the kit store.

## 0.1.87

**Changed**
- `o11 sandbox create` and `get-or-create` sign in first. When o11 keeps no login for the agent running the command (Claude Code or Codex), the command starts `o11 login` itself, prints one link for the person to approve and the two commands to run after, and creates nothing. In a terminal it waits for the approval and then creates. `--sign-in-later` skips this and signs in on the sandbox; `--agents none` creates a sandbox with no agents.
- `--size small` and `--size medium` work without `--provider`. On E2B o11 picks the smallest image with that much memory and says which. `large` and `xl` are refused with E2B's largest machine (8 vCPU, 8 GB) named.

**Fixed**
- `Preparing the sandbox failed: pending` after one failed status read. The install after create keeps reading until its deadline, and reports a still-running install apart from a failed one, with the command that reads it again.
- A create no longer stops waiting when agent setup reports `unknown`; o11 retries that setup, and the CLI waits for it.

## 0.1.86

**Changed**
- `o11 sandbox create` and `get-or-create` install Claude Code and Codex at the versions o11 pins (Claude Code 2.1.341, Codex 0.176.0), from the vendors' versioned release files checked against their published SHA-256, the same install the wallet's agent setup runs. They no longer upgrade either one through install.sh, `codex update` or npm. A copy older than the pin is upgraded, a newer one is left alone, and the report's `latest` for claude and codex is the pinned version.

## 0.1.85

**Added**
- `o11 sandbox create --template ostack --full-size` starts the full 8 vCPU / 8 GB ostack sandbox even when the wallet is low. When o11 starts a smaller ostack sandbox for a wallet under $2 (off until the wallet turns it on), the reply's `funding.smallFirst.note` says why and how to get the full size, and ostack setup passes that note to the person.

## 0.1.84

**Added**
- `--receipt FILE` on `call` and `status` saves the printed receipt (`id`, `shortId`, state, `billedMicros`, `nextCommand`) to FILE on every outcome, including a call still running when the wait ends (and, when no receipt came back, the wallet's error code and the idempotency key, or `NOT_SENT` when the CLI refused before sending), so a scheduler reads the charge and invocation ID from a file while `-o` keeps only the result. The file is replaced through a private sibling file, and `nextCommand` carries `--receipt`, so picking the call up rewrites it.
- The short receipt printed with `-o` includes `shortId`.

**Changed**
- `o11 review` cuts a use case over 120 characters and a review over 500 at a word before sending, instead of refusing the batch. The wallet keeps that much and now shortens longer text too.
- `login --key-stdin` with a setup key that expired or was already used gives the wallet's reason and names both ways forward: copy setup again, or sign in with `login --email` and `login --code-stdin`. Login telemetry counts it as `expired`, not `invalid_key`.

## 0.1.83

**Changed**
- `o11 login claude` runs `claude setup-token` on your computer: click Authorize once in the tab that opens, or paste the page's code with `--code`. o11 keeps the one-year token it prints; your own Claude Code sign-in is never read or changed. `o11 login codex` still uses Codex's device code in a folder of its own.
- `o11 sandbox create --login claude,codex` (or `--agents claude,codex`) stops before creating anything when o11 keeps no login for that agent: "Run o11 login claude on your computer first, then create the sandbox again." The sandbox then comes up signed in; the create reply shows each agent's login status.
- `o11 sandbox login NAME` asks o11 to write the logins it keeps onto the sandbox again. Sandboxes no longer use o11's AI proxy, and a new sandbox never copies your own Claude Code or Codex sign-in. `--approve` (the sandbox signs in on its own) stays as an opt-in, and `--claude-key-file`, `--codex-key-file` and `--claude-token-file` work as before.
- A sandbox whose Claude Code or Codex install failed while the other installed comes back ready, with a warning naming the one that didn't install.

## 0.1.82

**Added**
- `o11 setup` and `o11 doctor` report `defaultInstructions`: the coding agent they run in, the instructions file that agent loads in every session, whether it holds o11's "use o11 first" block (`user`, `project`, `absent` or `unknown`), whether that agent has the o11 skill, and, when the block is missing, a next step for the agent.
- Every command now names who ran it. `agent_host` is the agent from its environment variable, the MCP client's name under `o11 mcp`, or an agent among the parent processes. With no agent, it is `terminal` for a person at a terminal and `script` for CI and scripts. `agent_host_raw` is what was matched (a variable's name, a client name and version, or a process file name, never a path) and `agent_host_source` says which. An agent o11 does not know yet keeps its own name. Wallet requests carry both values (`x-o11-agent-host`, `x-o11-agent-host-raw`).
- Usage events carry the same check as two values, `default_block` and `o11_skill`. Only the block's start marker and the skill folder's presence are read; no file contents are sent.

## 0.1.81

**Changed**
- Call receipts read a supplier's "nothing found" answer as an empty result, so hit checks count it as a miss.
- Input adjustments can report `defaulted` when o11 fills in a value the supplier requires.

## 0.1.80

**Changed**
- Wallet requests carry the coding agent the CLI runs in (`x-o11-agent-host`: `claude-code`, `cursor`, `codex` and others, detected from environment variable names), so calls made through the CLI are counted under that agent instead of under the CLI. Off with `O11_TELEMETRY=0` or `DO_NOT_TRACK=1`, like the install ID.
- `o11 mcp` sessions are counted under the agent that started the bridge. The wallet records the session on the first request sent after the agent gives its name, and the command's usage event carries that name too.

**Fixed**
- `o11 mcp` now reads the name of an agent that sends it with each request and no `initialize` handshake. Calls from those agents were counted with no client name.
- Codex shells marked only by `CODEX_THREAD_ID` or `CODEX_SESSION_ID` are detected as Codex.

## 0.1.79

**Added**
- `o11 review TOOL achieved|missed --stars N --use-case TEXT [--review TEXT]` reviews a tool you paid for, once per tool rather than per call. One review covers your recent calls to that tool; a newer one for the same use case replaces it. `--input FILE|-` takes `{ reviews, flags }`, and `--run-id` limits a review to that run's calls.
- A paid call's receipt has a one-line `review` reminder. `o11 run-status` and `o11 history` list `toReview`: the tools still waiting for your review.

**Changed**
- `o11 rate` is for flagging bad results; reviews of tools you used go through `o11 review`.

## 0.1.78

**Changed**
- `o11 avatar video --capture-id ID` now makes the video with HeyGen Avatar 6 Turbo on your wallet ($0.05 a second at 1080p). Add `--model avatar-x` or `--connection ID` for Captions. `--audio-url` now needs `--model avatar-x`.
- A Captions command you ran before, run again without `--model avatar-x`, now makes a new paid Avatar 6 video instead of returning the Captions one.

## 0.1.77

**Added**
- `o11 report what went wrong` takes the text as plain words, and `o11 feedback` is the same command. `report` is in the quick `o11 help` list.
- A report checks the CLI first and sends what it found: sign-in, key, card, version and whether each agent on the computer lists the o11 MCP server. The answer prints `client.checks`, o11's `diagnosis` and `nextSteps`.
- `o11 report --fix` and `o11 doctor --fix` update an outdated CLI and check that `o11 mcp` starts. They never edit an agent's config.
- A failed `call`, `status`, `first` or `batch` prints `report`: the command that reports it.
- `o11 report` and `o11 feedback` file with any words. Unknown or unusable flags are ignored and listed in `notes`.
- `o11 report` with no text still files and prints how to add detail.
- `--kind feedback|dispute`, `-m`, `--message`, `--reason` and piped text are accepted.

**Changed**
- A report goes through with or without sign-in. Signed out, with a key o11 no longer accepts, or with no card, the CLI files it without a key: o11 gets the text and the CLI's own checks, and the answer has `signedOut: true` and the `o11 login` command. A wallet that does not take such reports yet keeps the report and sends it after the next sign-in.
- Signed out, `o11 mcp` still starts, with one tool: `feedback`. It files the same report and says to run `o11 login` for the rest.
- A refused report prints the server's `issues`. "Not confirmed, retry" now appears only when no answer arrived.
- `report --input` needs only `reason`; `kind` defaults to feedback.
- With several cards, a report no longer asks for `--card`.

## 0.1.76

**Added**
- `search_listings` searches tools and products together, ranked by cost per usable result.
- `list_reviews` reads public reviews of one tool or product or of all, filtered by stars or words and sorted newest, highest, lowest or most relevant first.
- `rate_results` takes stars, a use case and a short public review for each call, and reviews of purchases.

## 0.1.74

**Changed**
- `o11 accounts connect --wait` returns at once when your card already has an account for that provider, and says when you already connected one that the link can add to the card.

## 0.1.73

**Changed**
- `o11 permissions` shows `signInCli` and `manageAccounts`.
- `inspect` of a tool that runs on your own account shows `--credential-mode customer --connection <ACCOUNT_ID>` and how to connect one.

## 0.1.72

**Added**
- `o11 purchases price` and `o11 purchases buy` take `--test` for a test purchase from the seller's own workspace.
- `o11 accounts connect|status|update|remove` connects your own provider accounts from the terminal: a link for sign-ins and key pages, `--wait` until it's done.

## 0.1.71

**Changed**
- Buying accepts the seller's terms for you and never returns an approval link; a maximum above the card's limit is refused.
- `get_purchase_price` returns `funding` (whether the wallet can pay and what to add). `test: true` makes a test purchase from the seller's own workspace, with no money moved.

## 0.1.70

**Changed**
- Report history accepts `actorType: "person"` for feedback someone sends from the o11 website.

## 0.1.69

**Changed**
- `o11 report -t "symptom"` attaches this connection's calls and refused operations from the last 30 minutes, failed and unknown calls first, up to 100 of each. `--since 2h` widens the window up to 24 hours. `-r RUN_UUID` and `--invocation ID` still attach a run or named calls instead.

## 0.1.68

**Changed**
- `login --key-stdin` trades a copied setup key for the CLI's own saved key, so the copied key stops working once used. Other keys are saved as given.
- `setup --verify-mcp` folds the bridge check into `status`: `cli_and_mcp_bridge_ready`, or `mcp_bridge_failed` with exit code 2. The result has a `ready` field.
- `o11 report` no longer needs a `requestId` in JSON input. The CLI makes one and returns it.

## 0.1.67

**New**
- `o11 purchases` buys from sellers on o11. `search` and `price` find a seller and its current price, `buy` places the order, `get` and `list` show purchases (`--open` for ones that haven't ended), `update` changes one, and `cancel` ends it when its paid period ends, or `--now`. Run `o11 purchases --help` for every flag.
- `buy` needs a `--maximum` in USD. Add `--price-id` from `price`, and nothing is bought if the price rises or the terms change. Without it, the maximum is the only price limit, and the result says so.
- Sellers that quote each order give no price ID. Nothing is bought until the seller's price is accepted. `update --accept-price NEXT_TERMS_ID` accepts exactly the price `get` shows as `nextTermsId`. Get a person's agreement first.
- `price --purchase PURCHASE_ID` prices a new order for something you already bought, using its own delivery details. Pass that `priceId` to `update --order --price-id`, and nothing changes if the price rises or the terms change.
- `update --report-problem` reports a problem, and `--problem-solved` closes it.
- `buy --idempotency-key KEY` and `update --operation-id UUID` make a retry safe. Without one, a new one is made and shown before the request is sent. It is also in the result and in any error. Run the same command with it to retry.
- When someone needs to review a purchase, the result includes `approvalUrl`. They approve it in o11, never in the CLI.

## 0.1.66

**Changed**
- When a sign-in fails, the usage event also records the error's type and codes, such as an HTTP status. It never includes the error's message, an address, an email or a key.

## 0.1.65

**Changed**
- Updated the catalog rules built into the published programs.

## 0.1.64

**New**
- `o11 first` marks a step replayed when an earlier send of the same list made it, and prints what this send billed beside the total. A list sent again with the same `--idempotency-key` stays in its first run, so `--run-max` keeps covering it. `o11 providers` exits 2 for a capability that does not exist, and each row lists the fields a tool needs with one fixed value (`fixed`).
- `o11 first` runs your own ordered list of tools and stops at the first hit. Each step has its own tool ID, its own provider fields and its own hit rule: `o11 first --step tomba.people.email.find --input '{"full_name":"Jane Doe","domain":"example.com"}' --hit '{"path":"data.email","contains":"@"}' --step findymail.search.name --input '{"name":"Jane Doe","domain":"example.com"}' --hit '{"path":"contact.email","contains":"@"}'`. `--steps FILE|JSON|-` takes the list as a JSON array. `--run-max USD` caps the whole list and `--idempotency-key KEY` lets the same list run again without paying twice. It prints `{exit, outcome, hitStep, hitValue, result, steps, notRun, billedMicros, key, runId}` and one line per step on stderr. `hitValue` is the value at the hit step's rule path, so `o11 first ... | jq -r .hitValue` reads the answer. A `result` over 16 KB is saved to a file and `outputFile.path` is its absolute path. Exit code 0 is a hit (`exit: "hit"`), 3 means every step ran and missed (`no_hit`), 2 means a step is still running or held (`pending`, with `nextCommand`) the wallet stopped the list (`stopped`), or a step failed, was refused or did not run (`step_failed`, `step_refused`, `step_not_run`), and 1 is a usage error.
- `o11 call --hit RULE` says what a hit is for one call: a field path such as `people[0].id` or `[0].name`, or JSON such as `'{"path":"data.email","contains":"@"}'`. The receipt carries `hit: {hit, basis, reason}` and, on a hit, `hitValue`, the value at the rule's path. A call that succeeded and missed exits with code 3, so `o11 call A --hit RULE_A; [ $? -eq 3 ] && o11 call B --hit RULE_B` tries B only after a miss. A call that failed or has not settled (`--no-wait`, still running, held) exits 2; while it is still running its `nextCommand` is `o11 status ID --wait --hit RULE`, which judges the finished call with the same rule and exit codes. Without `--hit`, exit codes are unchanged. A wallet from before `hit` still works: the CLI judges the result itself.
- `o11 call --run-max USD` caps the run a call belongs to, as `o11 batch --run-max` does. Pass the same `--run-id` (or `O11_RUN_ID`) on every call that shares the maximum.
- `o11 providers CAPABILITY [--sort tool|price|hit_rate|speed]` lists every provider tool for one job with its price, whether a miss is billed, hit rate, median seconds, calls, last success, availability, accepted fields and `hit`, a ready rule to paste after `--hit`. `o11 providers --query "WORDS"` lists matching capabilities; a capability and `--query` together are refused. It prints JSON; a terminal gets a table.
- SDK: `client.callFirst(request, { waitMs })`, `client.callFirstOnce(request)`, `client.providersFor({ capability, query, sort })`, and `hit` on `callTool` and `streamTool`. `callHit`, `callIsHit` and `callFirstToEnd` are exported.

**Changed**
- `o11 --help` starts from `providers`, `first` and `call --hit`. Older `o11.*` tool IDs still work but are no longer the starting point.
- `o11 batch --help` describes running a tool once per row, with a provider tool as its example.
- `inspect` on an `o11.*` route returns the route's own definition under `route` (its inputs, options, providers and price), from both `o11 inspect` and the SDK's `inspect()`.

**Fixed**
- `o11 quote TOOL_ID --input ...` no longer fails with "maximumMicros: expected string, received null" when neither the command nor the card sets a maximum.

**Removed**
- `o11.leads.from_topic` and the `judge` and `enrich` options no longer exist: a call that names one is refused like any unknown tool or option.
- The `judge` progress step of a streamed call. Routes return rows and no longer score them, so a call never reports "checking results".

## 0.1.63

**New**
- `o11 login --mcp` signs in through an o11 MCP your agent already has, with no browser or email. It saves a private secret and prints a challenge. The MCP tool `connect_cli` returns a one-use, 60-second code for it, and `o11 login --mcp --code CODE` connects. The key can run tools on one card for up to 24 hours, and ends when the MCP connection does. The connection needs **Sign in the o11 CLI** turned on. Working saved access is reused unless you pass `--reauth`.

## 0.1.62

**Changed**
- `o11 mcp` sends the name and version of the agent that started it (`x-o11-mcp-client`) with each wallet request, so calls through the stdio bridge are counted under that agent instead of `o11-wallet-cli`. It is skipped when telemetry is off.

## 0.1.61

**Fixed**
- A refused `o11 kit` command now says `conflict`, with the reason in its message (such as a release already submitted), or `draft_changed` when the draft changed since it was read. It no longer says `file_changed`, which stays for `o11 ostack files` commands.

## 0.1.60

**Changed**
- The `o11 login` approval link now lasts 30 minutes instead of 10, so it still works if you come back to it later. Older CLIs keep 10 minutes until they update.

## 0.1.59

**Changed**
- The wallet now needs o11 CLI 0.1.37 or newer. An older CLI is told to run `o11 update`.

**New**
- The installers (`install.sh`, `install.ps1`) and the CLI carry an optional setup code from the o11.ai setup prompt (`O11_SETUP_CODE`). It is sent with the program download, the install report and the sign-in link, so a copied prompt can be joined to the account. It is skipped under `DO_NOT_TRACK` or `O11_TELEMETRY=0`, and a bad code is dropped.
- Email sign-in in two commands, with no browser: `o11 login --server URL --email EMAIL [--task TEXT]` sends a code and exits, and `o11 login --server URL --code-stdin` reads the six-digit code from stdin, has the wallet approve the connection and saves access. Both steps use the profile you name, or the default one, even with `--client`, `--card` or `--name`. The email, card, client, name, task and request carry over from the first step in a private file. The code lasts 5 minutes. A wrong code can be sent again with the same command; an expired one names the command that starts over, with the same card and task. If the second step stops after the wallet approved, running it again finishes the sign-in. In a terminal, `--code-stdin` asks for the code. An account that signs in with Google gets the `o11 login --auth browser --no-browser` command to run instead. The code is never a command-line argument.
- Interactive email sign-in in a terminal no longer opens the browser after the code is accepted, when the wallet approves the connection itself.

**Fixed**
- A login that was killed no longer blocks the next one. The login lock records its process and start time; a later login takes over a lock whose process has ended or that is older than the 10-minute approval link. A login that is still running keeps the lock.
- A call refused for funds (HTTP 402) prints the wallet's add-funds link and `o11 topup AMOUNT`. A card-limit refusal prints the wallet link where a person can raise the limit. `o11 call` errors and a stopped `o11 batch` also carry them as `addFundsUrl` and `dashboardUrl`.
- `o11 login` prints the approval link and code before it starts waiting, straight to stderr, and says when the link expires. An expired link is reported as expired after 10 minutes, with `o11 login` to get a new one.

## 0.1.58

**New**
- `o11 run-status [RUN] --wait SECONDS` (up to 45) answers once the run's calls finish or one needs action, instead of polling. `runSummary(runId, { waitSeconds })` does the same in the SDK; `get_run` takes `waitSeconds` over HTTP and MCP.
- Cards can block providers or tools. `createCard` and `updateCard` take `blockedToolIds`, such as `["apollo", "hunter.email.find"]`; `o11 create-card` and `o11 update-card` take `--block NAME` (repeatable). A block always wins over the card's allowed tools, including `"*"`. A card created through a connection keeps every block the connection sets.

**Changed**
- The MCP bridge (`o11 mcp`) saves a tool result over 16 KB to a new private file in `~/.cache/o11/results` (`$XDG_CACHE_HOME/o11/results` when set) and returns its absolute path. Before, it wrote `./o11-result-<id>.json` into the agent's working directory, often a git checkout. `o11 call`, `status` and `invoke` still save to `./o11-result-<id>.json`; `-o FILE` is unchanged.
- `o11 --help` lists `sandbox`, `avatar`, `resources` and `connections`.
- Bare sandbox help (the `sandbox` tool with action `help` and no provider) returns a short list of each provider's actions. Name a provider for its full contract and capabilities.
- Ostack 0.13.1: SEO pages pass hard checks before they ship (an intent lock, the answer in the first 40 words, a banned-phrase check, sourced comparison pages), a new `proof` step keeps facts current on every page, audits sort fixes into tiers, and tracking asks AI assistants the same buyer questions every week.

**Fixed**
- `o11 connections --provider e2b` (or `-p e2b`) works, like `o11 connections e2b`.
- A sandbox create that needs your own provider account prints the wallet link that connects it, and the error carries `nextAction: "connect_provider_account"` and `connectUrl`.

## 0.1.57

**Changed**
- New sandboxes run on E2B. If you create one without a connected account, it runs on o11's account and is billed to your Wallet.
- Sandbox help lists the providers available for new sandboxes. You can still list, stop, or delete existing Boat and Vercel sandboxes.

## 0.1.56

**New**
- `o11 sandbox create` and `get-or-create` prepare each new sandbox: the o11 server's current o11 CLI with ostack, the Claude Code, Codex, Cursor Agent, Gemini and OpenCode CLIs at their latest releases, Chrome and a running cron. A CLI older than its latest release is upgraded; the output lists each version against the latest. `--no-prepare` skips it. An E2B sandbox now starts from E2B's `desktop` template unless you name a template (`--template base` for the bare image).
- `o11 ostack host setup` prepares the computer the same way, installs the ostack skills for both Claude Code and Codex, and reports what the computer has and how long setup took.

**Changed**
- The CLI records which command ran, its flag names (never values), exit code, duration, error type and the request IDs it got, plus login attempts and their outcome. Events are queued locally and sent by a background process to the wallet the command used, so no command waits on them. `DO_NOT_TRACK=1` or `O11_TELEMETRY=0` turns this off, including the install ID header.
- Sandboxes run on E2B only for now. Boat and Vercel are turned off: o11 refuses new work on them in plain words, `o11 sandbox providers` lists them as turned off, and `o11 ostack host setup` no longer falls back to Boat. Existing Boat and Vercel sandboxes can still be listed, stopped and deleted.

**Fixed**
- A sandbox's o11 now comes from the o11 server that made it, and an older o11 there is upgraded. Before, it came from go.o11.ai and was never upgraded.
- `o11 login --key-stdin` names the flag it refuses and why: `--client`, `--name` and other browser sign-in flags are not used with a supplied key. `login --help` says `--key-stdin` takes only `--server` and `--card`. The flags are still checked before stdin is read.
- `install.sh` no longer adds a PATH line to your shell profile when `o11` already reaches the installed program through a symlink.

## 0.1.55

**New**
- `o11 sandbox` creates and runs E2B, Boat and Vercel sandboxes through o11, on your own connected account. E2B is the default when you leave out `--provider`. Where the o11 server turns on wallet funding (off by default), sandboxes can also run on o11's account, billed to your wallet with a hold sized to the run and settled to the provider's meter. Sandboxes are private to the user who created them.
- `o11 sandbox providers` shows the three providers and when to use each. `o11 sandbox capabilities --matrix` compares every command across them; the web app has the same view under Providers, Compare.
- `--keep-running` on create keeps an E2B or Boat sandbox on o11's account running, paid from your wallet, until you stop or delete it or the wallet can't pay. E2B ends a run after 24 hours, so o11 pauses and resumes it just before then; files, memory and running processes such as cron and the desktop carry over.
- E2B options work as flags: `--template`, `--from`, `--metadata`, `--auto-pause`, `--no-internet`, `--allow-out`, `--deny-out`, plus `templates`, `pause`, `metrics`, `host` and `files watch`.
- Every Boat and Vercel sandbox feature works through `o11 sandbox`, and the web app has the same controls. A feature a provider lacks says so and names the alternative.
- `terminal`, `desktop`, `browser`, `preview`, `host`, `forward`, `run`, `push`, `copy -r`, `attach`, snapshots, drives, users and `account` commands. Run `o11 sandbox --help` for the full list.
- `o11 sandbox login NAME --login o11` (or `create --login o11`) installs o11 in the sandbox and signs it in with a key o11 issues for that sandbox alone, on your card. Signing it in again or deleting the sandbox revokes the key.
- `--keep-running` on a Boat sandbox paid from your wallet keeps renewing it until you stop or delete it, or your wallet can't pay.
- `o11 ostack host` sets up and runs your always-on ostack computer: `setup`, `signin`, `schedule`, `open <url>` (a one-use link to its screen), `status` and `run`.
- New sandboxes come with Claude Code and Codex installed. Sign them in from your own computer with `--login claude,codex`, or bring your own key file with `--claude-key-file` or `--codex-key-file`. o11 doesn't store model keys.

## 0.1.53

**New**
- `o11 rate` rates several calls in one request: `o11 rate ID not-useful --issue empty ID2 useful`, or `o11 rate --input FILE|-` with a JSON list. Flag a bad result with `--issue` (`empty`, `wrong`, `inaccurate`, `stale`, `missing_fields`, `off_target`) and `--fields`. Rating is optional; o11 checks each rating before it ranks providers.
- `rateResults({ ratings })` in the SDK rates up to 50 calls at once; each is accepted or rejected on its own.
- Against a wallet that does not take several ratings, `--issue` or `--fields` yet, `o11 rate` says so and how to rate instead.

## 0.1.52

**New**
- Ostack 0.12.0: every skill works the first time with nothing set up, saves what it learns without asking, and gives feedback on your outreach, SEO, social and videos without being asked.
- Ostack 0.12.0: setup is one short conversation that shows two real drafted messages in its first reply and asks only what it cannot find, and your agent coaches your email template and reports how each template is doing every week.
- Ostack 0.12.0: outbound works each company two people at a time, best fit first. When one person's follow-ups run out, the next person there starts on the next outbound run, up to 20 per company. All of it is customizable in your own words.

## 0.1.51

- `o11 login --key-stdin` accepts `--card ID` and checks the key can use that card before saving it.
- `o11 ostack` reports an upload or request the wallet refuses as too large or invalid with the wallet's reason, instead of "offline, try again shortly".

## 0.1.50

**New**
- Ostack 0.11.2: social growth ranks posts as best, close or skip, and keeps following and liking close posts once the best are used up instead of waiting.

## 0.1.49

**New**
- Ostack 0.11.1: SEO and Social are open to every team. Social growth leaves LinkedIn off unless you turn it on for your own account, and runs at your own risk.

## 0.1.48

**New**
- `o11 avatar video` no longer needs `--connection`: without one it runs on o11's Captions account and charges your wallet $1.25 for each started 6 seconds of video, shown before anything is sent. With `--connection`, Captions bills your own key as before.
- Ostack schedules are kept in o11, so they match on every computer and in cloud chats. `o11 ostack schedule set|on|off` saves them there.
- `o11 ostack init` turns on every playbook you can use. `o11 ostack setup import` uploads your `custom.local/` files and the schedules this computer kept.
- Ostack also works without the CLI: o11's MCP connection has `ostack_read`, `ostack_write` and `ostack_run`.
- Ostack content calendar (social beta): every night your agent makes the posts due in the next three days from your own Sheet, Notion or calendar, with videos uploaded to o11 and a caption for each platform, and marks them ready for review.
- `o11 ostack launch-videos download <link>` saves a library film or a cut of one of your videos.
- `o11 ostack launch-videos` commands take a video's o11 link in place of its id, and a film's link in place of its slug.

## 0.1.47

- `o11 avatar clone --audio FILE` and `--collect voice` save a voice sample on its own. Captions no longer asks for a photo when there is no video.
- `o11 avatar clone` says when a saved take has no speech audio and shows the `--audio` flag in the next command.

## 0.1.46

- `o11 avatar clone`: get a secure link to record a talking video, a voice sample or photos, or attach an mp4, mp3 or images with no browser. The saved recording is reused on Captions (the default), HeyGen and Runway.
- `o11 avatar video`: make a Captions video from a recording's portrait and speech audio, with the cost shown first.
- `o11 avatar status`: see a recording and what each platform has made from it.

## 0.1.45

- Bundle Ostack 0.11.0's talking-video attachment workflow on top of 0.1.44's video skills: local portrait and voice-sample preparation, resumable native avatar-reference uploads, and the `ostack-twin` skill.
- Saved voices, reusable avatars and native media uploads.

## 0.1.44

- Bundle Ostack 0.11.0's video skills: UGC videos from parts, editing in a style with `edit/style.json`, reference teardown, trending import with each video's sound, a scored match loop, side-by-side experiments and the growth playbook.
- Save generated images and videos returned on Alibaba and MiniMax result hosts.
- Ostack setup and the GTM playbook use the computer's timezone for schedules and send windows instead of asking for one.
- This build does not include 0.1.43's talking-video attachment workflow, which ships with the saved-voice and avatar release.

## 0.1.43

- Integrate the upstream video API and multi-shape uploads while preserving local UGC workflows and historical receipt recovery.
- Keep `project` and `projects` as aliases for the video commands.
- Bundle Ostack 0.11.0's talking-video attachment workflow, local portrait/audio preparation and resumable native avatar-reference uploads.

## 0.1.42

**New**
- Ostack beta playbooks for invited teams: SEO (audit, growth and tracking) and Social (growth). Teams without access never see them.
- `o11 ostack setup status --playbook <id>` sets up one playbook at a time.
- Meetings go on the calendar each person chooses, and replies offer open times instead of a booking link.

**Also**
- Restore historical UGC invocations through status reads when returning to an earlier account or dependency.
- Recover older conflicting intents without changing the saved request, creating another generation or duplicating charges.

## 0.1.41

- Pin a selected customer account across UGC quotes, submissions and retries.
- Save structured voice and avatar results, and recover existing invocations without another generation.
- Preserve adopted stages, saved dependencies and invocation-based budget totals when switching accounts.

## 0.1.40

- The local VM release bundles Ostack 0.10.0 with generated presenter videos, reusable UGC projects, bounded generation stages, recoverable jobs, and source-clock captions.
- Keep accepted media and wallet receipts when a download needs retrying; collect projected video URL lists without regenerating footage.

## 0.1.39

**New**
- `o11` ships as a standalone program for macOS, Linux and Windows (x64 and Arm) that needs no Bun, Node.js or package manager. Install with `curl -fsSL https://go.o11.ai/install.sh | sh` or `irm https://go.o11.ai/install.ps1 | iex`. The installer checks the program's SHA-256 against the wallet's `checksums.json` and puts it at `~/.local/share/o11-wallet/bin/o11`, the path earlier launchers used, so saved commands and MCP entries keep working.
- `o11 update` in the standalone program downloads the new one, checks it, and swaps it in place. Before other commands it only reports an available update.
- `setup --verify-mcp`, the email-login retry command and saved invocations start the standalone program directly.

## 0.1.38

**Changed behavior: SDK callers and scripts that call `o11` directly**
- `o11 topup 5` prints the USD checkout link immediately, then waits for the wallet credit and confirms `Added US$5.00 in credits.` Declines stay pending while the same checkout can be retried; failed or expired payments never report success. `--no-wait` returns only the link; `--wait-ms` changes the 10-minute wait. Reuse `--request-id` and the same amount to resume an existing checkout.
- `o11 call` prints the result when it is ready, up to 10 minutes (`--wait SECONDS` changes that). A long call shows one progress line on stderr; stdout is still one JSON receipt.
- `call` and `callTool` always send a request key. If the connection drops or times out, they send the same request with the same key up to twice more, which returns the existing call and never charges twice. Server errors are not resent.
- `o11 call` streams: the wallet sends each provider attempt and then the result on one connection, and the progress line shows the provider being tried. A dropped stream reconnects to the same call and misses nothing. Against a wallet that does not stream, `call` uses the plain held request.
- Add `ToolClient.streamTool(request, { onEvent })`, which streams a call's progress and resolves with the final receipt, and export `streamCall` for any HTTP client.
- `o11 wait` is no longer needed. It still works for this release, prints a one-line notice on stderr and runs `o11 status ID --wait`.
- A call still running when the wait ends exits 2 with `nextCommand` set to `o11 status ID --wait`, not `o11 wait`. `o11 status ID` reads a call once.
- `ToolClient.callTool` resolves with the finished receipt by default. While the call runs, the client keeps reading the same call and returns as soon as it finishes, up to 10 minutes. Pass `{ waitMs: 0 }` for the old behavior, which returns the receipt at once, and `onPending` to get the invocation ID while it runs.

**New**
- `ToolClient.topUpStatus(requestId)` reads durable funding without contacting Stripe. `waitForTopUp(requestId, options)` polls that same request with a bounded deadline and optional abort signal; `topUp` still returns the checkout link immediately.
- Add `o11 batch TOOL_ID --rows FILE|INVOCATION_ID`: runs a route once per row of a CSV, JSON or JSONL file, or of an earlier list call. `--map FIELD=COLUMN` picks the row column for each field; a row missing one is skipped, not charged.
- `--run-max USD` with `--run-id` (or `O11_RUN_ID`) caps the whole run, settled charges plus holds. The batch stops at the cap; raise it and run the same command again.
- Progress is saved to a journal. After a stop or a kill, running the same command again skips finished rows and replays sent ones without a new charge. A row's key comes from its own fields, so the list can change between runs.
- The batch stops when the run maximum, the balance or the card refuses a call, and those rows stay pending. `--retry-failed` sends rows that ran and failed again under new keys. A list over 1,000 rows needs `--run-max`.
- `invoke` and `call` accept `runMaxMicros`, and `run-status` shows the run's ceiling, spent, held and remaining.
- `o11 quote` on a route (an `o11.*` tool) now prints `route`: the providers a call would try, in order (`route.order`), and one row per provider with its price, recorded calls, success rate, hit rate, median seconds and checks passed (`route.compare`). `maximumMicros` is printed too. Earlier versions dropped these fields.
- `ToolClient.quote` returns the same `route` and `maximumMicros`, typed as `QuoteRoute`. Both are absent on a quote for a single tool.
- Add `o11 rate ID useful|not-useful [--reason TEXT]` to rate a call result. Ratings rank providers for the same job and never change billing.
- `o11 ostack` 0.8.1: find, qualify and research go through o11 routes, so the outbound playbook no longer names providers.

## 0.1.37

- `o11 ostack` 0.8: files, presets and playbooks replace notes, packs and modules (the old commands still work). Audiences with their own templates and follow-ups, A/B testing across the templates in use, and per-template results on each run. Each CRM record keeps `o11_audience`, `o11_template` and `o11_follow_up`.
- New playbook: launch-videos (`o11 ostack playbooks add launch-videos`).

## 0.1.36

- Add `o11 ostack`: outbound workflows for coding agents, with the team's setup kept in your workspace. `o11 ostack skills install` adds the skills to Claude Code, Codex, Cursor or Gemini, and updates refresh them.

## 0.1.35

**Changed behavior: check scripts that call `o11` directly**
- `o11 call` now waits up to 60 s for the result and prints the finished receipt. A call still running at 60 s exits 2 with a `wait` command. Earlier versions exited 0 with the queued receipt. Use `--no-wait` for the old output. Older CLIs reject that flag.
- Results over 16 KB are written to `./o11-result-<id>.json`. The printed receipt then shows a preview and the file path in place of `result`. Use `-o FILE` to choose the path; `--overwrite` replaces an existing file.
- `history --limit` lists at most 25 rows and says so when you asked for more.
- The `find` alias for `discover` is removed.

**New**
- `history --since` and spend `totals`, and `run-status` with no ID for the current run. A `call` without `--run-id` or `O11_RUN_ID` returns a `runHint` with the run ID it used.
- `discover --providers` lists each provider's name and tool count.
- `--input FILE` works without `@`.
- `keys add` checks the key with the server before saving it.
- When a result is not ready, the client re-reads at 1 s, growing ×1.5 up to 10 s.

**Clearer output**
- `inspect` prints flat, runnable call examples with each field's location.
- Errors carry the server's message and the next step. `retryable` is set only when certain. An unavailable tool points to `o11 discover`. A write tool without `--allow-write` says to add it. A tool that needs your own account names `--credential-mode customer --connection ID`. BUSY shows `retryAfterSeconds`.
- A call held for approval shows its approval link and a `wait.resumeCommand` to run after approval, not a `nextCommand`.
- `nextCommand` uses `o11` when it is on PATH. Succeeded receipts omit a leftover `failure`. `search` is no longer listed in `--help --all`.
- Server messages keep long tool IDs, so a not-found error shows the closest IDs in full. Token-like strings are still redacted.
- A lost connection or timeout prints a short message and the next step, not the runtime's internal error text.

## 0.1.34

- Remove Bun’s stale Wallet alias symlink when the upgraded `o11` first runs.

## 0.1.33

- Preserve the newest verified Wallet runtime during upgrades and remove the old Wallet launcher.

## 0.1.32

- Install one wallet command, `o11`.

## 0.1.31

- Run wallet commands directly under `o11`. Accept the earlier `o11 wallet` prefix for compatibility.

## 0.1.30

- Use the primary `o11` command in help and call examples when available.

## 0.1.29

- Show short help at launch and suggest a command after a typo. Use `--help --all` for the command list.
- Return compact JSON. `inspect` includes a call example. Use `inspect --detailed` for the full contract.
- Pass the same provider input to `quote` and `call`.
- With `-o`, save the result privately and print a short receipt. Add `--detailed` for the full receipt.

## 0.1.28

- Show up to 10 discovery matches on the first page and up to 50 on later pages. Follow the returned cursor to continue the same search.
- Show the capability query in compact results when o11 rewrites a search.

## 0.1.27

- Accept the card flag before the command, as shown in the bulk example.

## 0.1.26

- Teach one CLI workflow with discover, inspect, call and wait. Older command and flag spellings remain callable.
- Return nextCommand for pending work and wait timeouts. Keep the output path and call scope when resuming. Completed waits and receipts that need action do not suggest another command.

## 0.1.24

- Return a bounded wait command for pending calls and timed-out waits. The command carries the run ID, selected card and profile.
- Start the bulk example with one session ID and use a fresh request key for each lead and operation.

## 0.1.23

- Check for verified updates before authenticated commands and new MCP bridges, with bounded checks and offline fallback.
- Preserve stdin, selected keys, profiles and invocation recovery when switching to the verified runtime before a request.
- Stage complete installations before publishing a version directory so interrupted updates remain retryable.

## 0.1.22

- Keep canonical invocation IDs in resume commands so short-ID collisions do not break timeout recovery; preserve the SDK-selected card.
- Bind CLI status and report recovery commands to the installed runtime, including when another program owns the `o11` command.
- Add focused help for discovery, inspection and reports.

## 0.1.21

- Use `o11` as the primary command and retain `o11-wallet` as a compatibility alias, including stable installer launchers.
- Synchronize versioned documentation releases with the public SDK repository and npm publishing workflow.

## 0.1.20

- Use eight-character invocation references for status, waiting, cancellation and report evidence; full IDs remain valid and ambiguous references require the full ID.
- Accept inline call JSON with `-i` or files with `-f`; filter history with flags and read focused command help.
- Refresh stale skill instructions and add inline execution, waiting, short-reference and key-management examples while preserving existing guidance.

## 0.1.19

- Include every current CLI module in the installer inventory and verify the shipped installer against its archive during packaging and publication.
- Normalize archive file permissions so builders with different umasks produce the same release bytes.

## 0.1.18

- File short reports with `report -t "symptom"`, attach a run with `-r` or calls with `--invocation`, and add an optional `--note` file. Save private diagnostic evidence automatically and retry the exact request with `report --retry`.
- Add inline `call` and `status --wait [SECONDS]` plus private final-result output files, preserving receipt recovery on timeout.
- Add filtered resource pages, safe resource details and oldest-first event pages; preserve legacy response shapes.
- Add local `keys add`, `list`, `activate` and `remove` commands with private profile storage and explicit active-key selection.
- Generate a task UUID without authentication using `generate_session_id` or `session-id`.
- Read funding limits with `topup`; accept `-a`/`--amount` and `--no-open`, round decimal USD to cents, and return a Billing link when checkout is unavailable.

## 0.1.16

- Check for published CLI updates with `update --check` and install a newer verified release with `update`, preserving the saved wallet profile.
- Include update status in setup and doctor output so agents can refresh their CLI after a deployment.

## 0.1.15

- Package the combined wallet CLI with current report contracts and the reviewed call, wallet and installer modules.

## 0.1.14

- Add `o11 wallet balance` to show wallet funds separately from card allowances.
- Add `o11 wallet topup 25` for a one-time Stripe-hosted checkout, with `--no-browser` and stable request IDs for retries. Payment completes in Stripe; saved payment methods and card allowances stay unchanged.

## 0.1.13

- Accept raw keyword relevance scores above 100 from compact discovery. Relevance uses weighted terms and capability vocabulary; shared-account reliability and price break relevance ties.

## 0.1.12

- Discovery defaults to compact results with relevance, shared-account reliability and sample counts. Use `--detailed` for the previous CLI output, or SDK `discoverCompact()` for the new shape. Existing SDK `discover()` stays compatible.

## 0.1.11

- Call tools with short IDs and plain provider inputs through `o11 call` or `client.callTool()`.
- Use existing card limits without supplying a budget for each call; return failures and retry keys without repeating paid work.

## 0.1.10

- Default to CLI access; setup no longer requires both CLI and MCP checks.
- Offer three "Try" prompts for lead enrichment, buying signals, and competitor ads.
- Keep explicit terminal email login in the terminal. If private input is unavailable, explain how to continue there before starting browser approval.

## 0.1.9

- Sign in with an email code in an interactive terminal, then approve the connection in the browser. Keep browser sign-in for Google accounts and terminals without a local browser.
- Add `setup` to check saved CLI access and the MCP bridge without spending, report what the current agent still needs to verify, and offer three starter prompts.

## 0.1.8

- Keep `wait` polling until generated files finish saving, and report failed or expired files as requiring attention.
- Preserve the invocation ID so a status check resumes delivery without repeating a paid generation.

## 0.1.7

- Add `o11-wallet --profile PROFILE mcp` so CLI and MCP share one login and refresh credentials together. MCP never opens a browser.
- Reuse saved access for login; add `--reauth` for fresh consent and release pending-login locks on cancellation.
- Prevent overlapping browser logins for the same profile and clarify when to use the printed approval link.

## 0.1.6

- Keep status reads waiting through transient failures, with bounded backoff and resumable deadlines.
- Add card-scoped invocation history and task cost summaries without repeating provider work.
- Carry task correlation, lifecycle advice and classified output evidence across SDK, CLI and MCP.
- Add task search shortlists and report/dispute commands with private credential handling.

## 0.1.5

- Add the `o11-wallet` command so an older workspace CLI named `o11` cannot be mistaken for the wallet client.
- Separate saved authentication from card readiness in `doctor`, and preserve the exact profile in login recovery commands.
- Report Exa per-page failures and make `wait` exit 2 for partial or failed retrieval, including historical server receipts.

- Read approved connection permissions and create or manage cards within backend-enforced allowances.
- Create tool-only delegated keys and save their secrets to private files from the CLI.
- Keep management access opt-in; refresh preserves grants and parent revocation stops delegated access.

## 0.1.4

- Publish reviewed SDK bundles through GitHub trusted publishing.
- Link npm releases to the dedicated public SDK repository.

## 0.1.3

- Scope connections to cards, wallets, or all wallets in a workspace.
- List permitted cards with `o11 cards` or `client.cards()`.
- Select a card with `--card ID` or `client.withCard(id)`.
- Browser login and doctor support connections with multiple cards.

## 0.1.2

- Keep agent credentials in separate named profiles without changing the default login.
- Bind browser approval to the selected card and connection name.
- Support `--profile` on every command and renew only that profile's credentials.

## 0.1.1

- Connect agents through browser approval without copying a card key.
- Renew saved card access automatically and preserve the requested task.
- Keep existing environment and key-stdin connections available.

## 0.1.0

- Publish the wallet SDK as `@o11/sdk`, including the `o11` terminal command.
- Support tool discovery, price quotes, spending balances, execution, receipts, cancellation, and service controls.
- Keep wallet card access in `~/.config/o11-wallet`, separate from retention profiles.

The earlier documentation download used `@o11/tool-sdk` and `o11-tools`. See https://docs.o11.ai/product-names/ for the new names.
