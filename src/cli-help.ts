import { discoveryFirstPageSize, discoveryPageSize, resultRatingIssues } from './contracts/public-api.js';
import { setupGoalHelp } from './contracts/setup-sample.js';
import { printedMessageShape } from './contracts/setup-reply.js';
import { productionWalletOrigin } from './access-tokens.js';
import { purchaseHelp } from './cli-purchases.js';
import { sellingHelp } from './cli-selling.js';
import { billingHelp } from './cli-billing.js';
import { itemsHelp } from './cli-items.js';
import { browserOnlyActions } from './browser-only.js';

const optionalServer = `--server URL is optional and defaults to ${productionWalletOrigin}`;

const providerInput = '[--input JSON|@FILE|@-]';
const executionInput = `TOOL_ID ${providerInput}`;
const commands = {
  sandbox: ['COMMAND [NAME|ID]', 'Run E2B (default), Boat and Vercel sandboxes through o11'],
  login: ['[--server URL] [--email EMAIL | --code-stdin | --mcp]', 'Connect a wallet'],
  logout: ['', 'End saved access'],
  doctor: ['[--fix]', 'Check access and readiness; --fix updates the CLI and checks o11 mcp'],
  setup: ['[--verify-mcp] | --offline --message FILE|-', 'Check access and optionally MCP, or print the finished welcome message'],
  keys: ['add|list|activate|remove', 'Manage saved keys'],
  cards: ['[--cursor CURSOR]', 'List available cards'],
  permissions: ['', 'Read approved permissions'],
  'create-card': ['--input FILE|- [--block PROVIDER|TOOL_ID ...]', 'Create an authorized card, optionally blocking providers or tools'],
  'update-card': ['--input FILE|- [--block PROVIDER|TOOL_ID ...]', 'Update an authorized card or its blocked providers and tools'],
  'api-keys': ['[--cursor CURSOR]', 'List delegated keys'],
  'create-api-key': ['--input FILE|- --output NEW_FILE', 'Save a delegated key privately'],
  'revoke-api-key': ['ID', 'Revoke a delegated key'],
  'create-backend-key': ['--input FILE|- --output NEW_FILE', "Save a backend key for your product's server privately"],
  'card-usage': ['[--month YYYY-MM] [--limit 1-1000] [--cursor CURSOR]', 'Spend and calls per card this key created, for billing'],
  update: ['[--check]', 'Check or install a verified update'],
  mcp: ['', 'Serve MCP using this profile'],
  kit: ['COMMAND', 'Kits for your coding agent, such as outbound (o11 kit help)'],
  // Same command as kit; hidden from the list, still answered.
  ostack: ['COMMAND', 'Kits for your coding agent, such as outbound (o11 ostack help)'],
  discover: ['[QUERY]', 'Find tools'],
  search: ['TASK', 'Rank tools where task search is enabled; otherwise use discover'],
  inspect: ['TOOL_ID [--detailed]', 'Get inputs and a call example'],
  quote: [executionInput, 'Estimate a call price'],
  providers: ['CAPABILITY | --query "WORDS" [--sort tool|price|hit_rate|speed]', 'Compare the provider tools for one job'],
  call: [`${executionInput} [--hit RULE] [-o NEW_FILE [--overwrite]] [--receipt FILE]`, 'Run a tool'],
  first: ['--step TOOL_ID --input JSON [--hit RULE] [--step ...] | --steps FILE|JSON|-', 'Run your ordered list of tools and stop at the first hit'],
  batch: ['TOOL_ID --rows FILE|INVOCATION_ID [--map FIELD=COLUMN] [--run-max USD] [--concurrency N]', 'Run one tool across rows with optional parallelism and a shared budget'],
  invoke: ['--input FILE|- | JSON', 'Submit a full request with your own key and spending cap'],
  status: ['ID [ID ...] [--wait [SECONDS]] [--hit RULE] [--result-path PATH] [--result-find TEXT] [--result-offset N] [-o NEW_FILE [--overwrite]] [--receipt FILE]', 'Read or search up to four previous calls without paying again'],
  // Hidden alias for one release: receipts from 0.1.35 to 0.1.37 print o11 wait.
  wait: ['ID [--timeout MS] [-o NEW_FILE [--overwrite]]', 'No longer needed: call returns the result'],
  cancel: ['ID', 'Request cancellation'],
  review: ['TOOL achieved|missed --stars 1-5 --use-case TEXT [--review TEXT] [TOOL ...] | --input FILE|-', 'Review each tool you paid for once, when your task is done'],
  rate: ['ID useful|not-useful [--issue ISSUE] [--fields A,B] [--reason TEXT] [ID useful|not-useful ...] | --input FILE|-',
    (program: string) => `Flag a result with ${program} rate ID not-useful --issue ISSUE. Choose ${resultRatingIssues.join('|')}`],
  history: ['[--limit 1-25] [--since 30m|2h|1d] [--parent ID] [--cursor CURSOR]', 'List running and past calls with totals'],
  'session-id': ['[-j]', 'Generate a task UUID'],
  generate_session_id: ['[-j]', 'Alias for session-id'],
  'run-status': ['[RUN_UUID] [--wait SECONDS]', 'Total a task\'s calls, charges and holds'],
  wallet: ['balance|topup', 'Read or fund the wallet'],
  balance: ['[--share-setup ROLE:AGENT:USUAL:GOAL[:OUTPUT:STAGE:CADENCE:SOURCE]]', 'Read wallet funds and card allowance. Share setup labels only after approval for analytics and personalized email. See /skill.md.'],
  topup: ['[AMOUNT] [--no-open] [--no-wait|--wait-ms MS] [--request-id UUID] | status REQUEST_UUID',
    (program: string) => `Deposit $10 to $1,000 USD, including cents. Read limits with ${program} topup.`
      + ` Get a link now with ${program} topup AMOUNT --no-open --no-wait. Check payment with ${program} topup status REQUEST_UUID.`],
  connections: ['[PROVIDER | --provider PROVIDER]', 'List connected accounts'],
  accounts: ['connect PROVIDER [--wait] | status REQUEST_ID [--wait] | reconnect ID [--wait] | check ID | restore ID | update ID | remove ID', 'Connect, fix, change or remove your own provider accounts'],
  settings: ['[security|oauth-apps] | name|picture|username|email|balance-alert|tool|delivery|appeal ...', 'Read or change your profile, notifications and tool settings'],
  billing: ['wallets|activity|methods|add-method|pay|move|set-auto-reload|allowances|approve|issue-card|close-card|...', 'Wallets, funding, saved cards, allowances and cards'],
  team: ['members|workspace|join-requests|agents|request|invite|cancel-invite|rename|approve|deny|role|remove|revoke-agent|lower-agent|pause-agent|close-agent', 'Manage workspace members, invitations and agent connections'],
  avatar: ['clone|status|video [--name NAME] [--provider P] [--connection ID] [--capture-id ID]', 'Turn a short talking video into an avatar and voice'],
  configuration: ['TOOL_ID', 'Read saved tool choices'],
  purchases: ['search|price|buy|get|list|update|cancel', 'Buy from sellers on o11 and manage purchases'],
  selling: ['list|show|orders|payouts|create|update|test|submit|...', 'Sell on o11: products, orders, buyers and payouts. API listings use o11-provider'],
  items: ['list|get|events|note|configure|retry|end', 'What this card owns: inboxes, numbers, sandboxes, subscriptions and their notes'],
  resources: ['list|get|events|release', 'Manage provisioned services'],
  events: ['RESOURCE_ID', 'Read service events'],
  release: ['RESOURCE_ID', 'Request service release'],
  retry: ['RESOURCE_ID', 'Retry service review'],
  'configure-service': ['JSON', 'Set service renewal controls'],
  report: ['"what went wrong" [--fix] | --retry REQUEST_UUID | --input FILE|-',
    (program: string) => `File a complaint directly with ${program} report "what went wrong". No ID needed. A formal dispute requires --kind dispute --invocation ID.`],
  feedback: ['"what went wrong"', 'Same as report'],
  reports: ['[--input FILE|-]', 'List reports'],
  'report-status': ['ID [--history-cursor CURSOR]', (program: string) => `Read ticket updates with ${program} report-status ID`],
  'report-info': ['--input FILE|-', 'Add report context'],
  'request-tool': ['NAME [--website URL] [--use-case TEXT]', 'Ask o11 to add a tool it does not list'],
  'retry-file': ['CALL_ID FILE_ID', 'Save a call\'s generated file again when its copy failed. Never runs or charges the call again'],
  links: ['[ACTION] [ID]', 'Pages for what only the person can do, with why and how to read the result'],
  version: ['', 'Show the installed version'],
  '--version': ['', 'Show the installed version'],
} as const;

const quickCommands = ['login', 'discover', 'providers', 'inspect', 'quote', 'call', 'first', 'batch', 'status', 'session-id', 'run-status', 'history',
  'sandbox', 'avatar', 'resources', 'connections', 'balance', 'topup', 'rate', 'report', 'report-status'] as const;
const hiddenCommands: readonly string[] = ['wallet', 'search', 'wait', 'ostack', 'feedback'];
const inputFlags = '  --query KEY=VALUE, --path KEY=VALUE, --header "NAME: VALUE"\n  --credential-mode customer --connection ID, --max-cost-micros N';
const details: Partial<Record<keyof typeof commands, string>> = {
  setup: `  --finish --code-stdin --host codex|claude [--save-preference] [--server URL] [--setup-labels LABELS]
    Finish a new email sign-in with the code on stdin, register MCP with that agent and check that both work.
    --save-preference also tells that agent to use o11 for outside tools. Pass it only if the person asked for it.
  --verify-mcp  Also check that o11 mcp answers with this sign-in.
  --message FILE|-  Print the finished welcome message. The agent sends that text as its whole final message, word for word.
    Names, emails, phone numbers and links are checked against the last --setup-sample lookup. JSON in this shape:
    ${printedMessageShape.replaceAll('\n', '\n    ')}
  --setup-labels LABELS  Permitted setup categories only.
  --setup-goal "SENTENCE"  ${setupGoalHelp}
  Example: o11 setup --offline --message welcome.json`,
  login: `  ${optionalServer}\n  --auth email|browser, --no-browser, --key-stdin, --reauth\n  --client APP, --name NAME, --card ID, --email EMAIL, --task TEXT\n  --email EMAIL sends a sign-in code and exits; --code-stdin then reads the six-digit code from stdin and connects, with no browser.\n  Both use the named profile or the default, also with --client, --card or --name\n  --mcp signs in through an o11 MCP your agent already has: it prints a challenge for the MCP tool connect_cli;\n    --mcp --code CODE then connects for up to 24 hours, with no browser or email\n  --key-stdin reads a setup key from stdin and takes only --server and --card\n  login links [claude|codex] [--local] prepares provider links using this o11 login. Use --local only for a browser on this computer\n  login claude [--status|--no-browser|--wait|--code CODE] signs Claude in for every sandbox\n  login codex [--status|--wait] signs Codex in for every sandbox; logout claude|codex removes one`,
  discover: `  --provider KEY, --cursor CURSOR, --limit N, --detailed\n  --providers lists provider keys for --provider.
  Search one capability at a time. Use short terms for the input, action and desired output.
  Leading matches show up to six flat --input keys in requiredInputs. Use inspect for types and constraints,
  especially when inspectForInputs is true.
  Compare evidence quality first. For similar options compare total cost, including follow-up calls.
  price_text may show a unit rate. For variable prices usd_per_call is null. Quote the input with o11 quote TOOL_ID --input JSON.
  Compact results[] vs --detailed items[]: id and endpoint_id = id; name, provider and score match. works, samples, usable_rate, usable_samples
    and no_key_needed appear only in compact rows.\n  Up to ${discoveryFirstPageSize} results on the first page and ${discoveryPageSize} with a cursor.`,
  search: '  --preference 0-10, --max-effective-price-micros N, --limit N',
  mcp: `  A tool result over 16 KB is saved to a new private file in ~/.cache/o11/results ($XDG_CACHE_HOME/o11/results
  when set), never the working directory. The reply shows a preview and the file's absolute path.`,
  connections: '  -p, --provider PROVIDER  Only that provider\'s accounts. Pass an id to a tool or sandbox as --connection ID.',
  accounts: '  connect PROVIDER  Get a link for the person to sign in or paste a key; --wait holds until they finish.\n'
    + '    --scope personal|team, --permission read|manage, --task TEXT, --credentials FILE|- (a JSON object of key fields)\n'
    + '  status REQUEST_ID [--wait]  Check a link. update ID  --resource ID, --scope personal|team, --add-card ID, --remove-card ID\n'
    + '  reconnect ID [--wait]  Get a link to sign in again or paste a new key for the same account; --permission ID, --task TEXT,\n'
    + '    --credentials FILE|- replaces a key directly with Manage accounts. check ID  Check it with its provider now.\n'
    + '  restore ID  Turn a disconnected account back on. remove ID  Disconnect the account from the workspace.',
  settings: '  (none) Read profile, email topics, balance alerts, delivery details and whether this login may change them.\n'
    + '  security  Password, email, sign-in and account deletion pages. oauth-apps [PROVIDER]  Your OAuth apps and where to add one.\n'
    + '  name NAME, picture NUMBER (1-1200, as in the wallet\'s picker; 1 is the default), username NAME, email TOPIC on|off, balance-alert on|off --threshold MICROS [--wallet ID],\n'
    + '  tool TOOL_ID on|off, tool TOOL_ID --defaults FILE|-, delivery NAME --details FILE|- [--id ID] [--wallet ID],\n'
    + '  appeal RESTRICTION_ID MESSAGE  Changes need Manage settings.\n'
    + '  developer on|off  Your developer mode. developer-everyone on|off  For the whole workspace (owners and admins).',
  team: '  members, workspace, join-requests, agents [--cursor C]  Read the team. request PERMISSION...  Get a link to approve more permissions.\n'
    + '  invite EMAIL [--role member|admin|owner], cancel-invite ID, rename NAME, approve|deny REQUEST_ID,\n'
    + '  role MEMBER_ID ROLE, remove MEMBER_ID, revoke-agent ID, lower-agent [ID] --off PERMISSION  Need Manage team and an owner or admin role.\n'
    + '  pause-agent ID  An agent that holds cards (cardAgents in team agents). Its cards stop until a person resumes it in o11 (Manage team;\n'
    + '    you are responsible for it, or an owner or admin). close-agent ID --yes  Owners and admins.',
  items: itemsHelp,
  links: `  Actions: ${Object.keys(browserOnlyActions).join(', ')}\n  Without one, lists them all.`,
  inspect: '  --detailed  Show the full tool contract.',
  quote: `${inputFlags}\n  Accepts the same provider input as call. Positional JSON and --input FILE|- also accept the legacy input envelope.`,
  providers: `  One row per provider tool: price, whether a miss is billed, hit rate, median seconds, calls, days since the
  last success, whether this card can run it, the fields it accepts, and hit: a ready rule for its answer. Paste
  that rule after --hit, in single quotes when it is JSON.
  o11 does not pick. Choose the tools and their order yourself, then run them with o11 first or o11 call --hit.
  --query "WORDS" lists matching jobs. A single match includes its tools. Use a capability or --query.
  --sort tool (default), price, hit_rate or speed.
  Prints JSON; a terminal gets a table unless --json is passed.
  Example: o11 providers people.email.find --sort price`,
  first: `  You choose the tools and their order; o11 runs them in that order and stops at the first hit. Each step is an
  ordinary call with its own tool ID and its own provider fields, billed and recorded on its own.
  --step TOOL_ID  Starts a step. The call flags after it belong to that step: --input JSON|@FILE, --hit RULE,
    --query, --path, --header, --max-cost-micros, --credential-mode, --connection, --allow-write, --accept-recurring.
  --hit RULE  What a hit is for that step. o11 providers prints a ready rule for each tool. A rule is a field path
    (people[0].id or [0].name: the field has a value), or JSON for a condition
    {"path","equals","in","contains","minItems","exists"} or a list of them. For an email use
    '{"path":"data.email","contains":"@"}', so a placeholder such as "not found" is a miss. Without --hit, any
    succeeded call whose output o11 does not classify as empty or failed is a hit.
  --steps FILE|JSON|-  The whole list as a JSON array, up to 10 steps: [{"tool":"ID","params":{},"hit":{"path":"data.email","contains":"@"}}].
  --run-max USD caps the whole list, settled charges plus holds, under --run-id or O11_RUN_ID.
  --idempotency-key KEY  One key for the list. Running the same list with it again replays finished steps
    without a new charge. --wait SECONDS (default 600), --no-wait, --detailed for full step receipts.
  Prints {exit, outcome, hitStep, hitValue, result, steps, notRun, billedMicros, key, runId}; one line per step goes
  to stderr. hitValue is the value at the hit step's rule path, when that rule is one path or one condition:
  o11 first ... | jq -r .hitValue. It is left out for a list of conditions, an exists:false rule and a value over
  4 KB. result is the hit step's whole result. Over 16 KB it is saved instead, and outputFile.path is the file's
  absolute path, with resultPreview inline.
  Exit codes, with the JSON's exit field:
    0  hit           A step hit; the list stopped there.
    3  no_hit        Every step ran and missed.
    2  pending       A step is still running or held for approval: run nextCommand.
    2  stopped       The wallet ended the list early; stopped.reason says why. nextCommand is given when a retry helps.
    2  step_failed, step_refused, step_not_run   A step failed, was refused or did not run, so the list has no answer.
    1  A usage error before anything ran (stderr, no JSON).
  Example: o11 first --step tomba.people.email.find --input '{"full_name":"Jane Doe","domain":"example.com"}' --hit '{"path":"data.email","contains":"@"}' \\
    --step findymail.search.name --input '{"name":"Jane Doe","domain":"example.com"}' --hit '{"path":"contact.email","contains":"@"}' \\
    --step blitzapi.people.email.find --input '{"person_linkedin_url":"https://www.linkedin.com/in/janedoe"}' --hit '{"path":"email","contains":"@"}'`,
  call: `  export O11_RUN_ID=$(o11 session-id)  # Group this task's calls. Use o11 run-status to see totals.
  --setup-sample INTENT:SOURCE[,SOURCE]  The one lookup a first setup is about, capped at $0.05 without --signup-gift.
  --signup-gift  With explicit permission and --setup-sample, pay for one lookup of up to $0.50 from an untouched
                 signup gift. The CLI quotes it first and never pays more. The same command again picks up the same call.
    Intent is contacts, companies, web, seo, social, media or other. Sources are request, project, conversation, memory or answer.
  --share-setup-intent "SENTENCE"  With --setup-sample, up to 160 characters.
    ${setupGoalHelp}
  Wait for required checks before starting dependent calls. Run only independent calls in parallel.
  Cite each claim from the returned evidence. Keep exact URLs, dates and units. Flag missing details.
  --input JSON|@FILE|@-  Provider fields, flat: --input '{"per_page":5,"person_titles[]":["Founder"]}'.
    o11 puts each field in the query, path or body, as inspect's fields[].in shows. Do not nest them under queryParams or body.
  --query KEY=VALUE  One query field. Repeat it to build a list: --query 'tags[]=a' --query 'tags[]=b'.
${inputFlags.split('\n')[0]!.replace('--query KEY=VALUE, ', '')}\n${inputFlags.split('\n')[1]}
  call prints the result when it is ready. A long call shows one progress line on stderr.
  --wait SECONDS  Longest wait for the result (default 600). A provider answer already on its way can arrive later.
  --no-wait  Print the receipt at once. o11 status ID --wait picks the call up later.
  --idempotency-key KEY, --allow-write (tools inspect marks effect: write), --accept-recurring
  --hit RULE  What a hit is. o11 providers prints a ready rule for each tool: a field path such as people[0].id, or
    JSON such as '{"path":"data.email","contains":"@"}'. The receipt carries hit {hit, basis, reason} and, on a hit,
    hitValue: the value at the rule's path (o11 call ... | jq -r .hitValue). hitValue is left out for a list of
    conditions, an exists:false rule and a value over 4 KB.
    Exit code 0 is a hit and 3 a call that succeeded and missed. Move on only after a miss:
    o11 call A --hit RULE_A; [ $? -eq 3 ] && o11 call B --hit RULE_B. 2 is a call that failed or has not settled (--no-wait,
    still running, held): nextCommand is o11 status ID --wait --hit RULE, which exits the same way. 1 is a usage error.
  --run-max USD  Maximum for the whole run, settled charges plus holds. Pass the same --run-id (or O11_RUN_ID)
    on every call that shares it.
  --brief prints a list as short rows: each ID, then who or what it is and how to reach it. o11 status ID has every field.
  -o NEW_FILE saves the result and prints a short receipt. Add --detailed for the full receipt.
  -o refuses an existing file before submitting; --overwrite replaces it once the result is saved.
  --receipt FILE  Also save the printed receipt (id, shortId, state, billedMicros, nextCommand) to FILE, replacing it,
    whatever the outcome: a scheduler reads the charge and ID there while -o holds only the result. A call still
    running when the wait ends exits 2 with wait.outcome timed_out; its nextCommand (o11 status ID --wait, same files)
    finishes it without paying again.
  For overlapping searches try one first. Check saved results before buying extra details.
  Results over 16 KB go to outputFile.path. Read that file or search with o11 status ID --result-find TEXT.
  Use paths from resultPreview or resultLists[].more, e.g. o11 status ID --result-path 'items[0]' --result-path 'items[2]'.
  If a call is stopped before it answers, do not call again: o11 history --since 10m finds it, then o11 status ID --wait.
  Example: o11 call crustdata.companies.identify --input '{"domains":["stripe.com"]}'`,
  batch: `  --rows  A CSV, JSON or JSONL file, or the ID of an earlier list call (its rows, such as a people.search result).
  Runs one tool once per row. Any tool ID works.
  --map FIELD=COLUMN  The tool's input field takes this row column; repeat for each field: --map email=work_email.
    Without --map every row field is sent. A row missing a mapped column is skipped, not charged.
  --input JSON|@FILE  Fields every row shares, sent with each row's own.
  --run-id UUID (or O11_RUN_ID) groups the calls; --run-max USD caps the whole run, settled charges plus holds.
    The batch stops when the run reaches it. Raise --run-max and run the same command again to go on.
    A list over 1,000 rows needs --run-max.
  --journal FILE  Where progress is saved (default o11-batch-HASH.jsonl here). Run the same command again after
    a stop or a kill: finished rows are not sent again and sent rows replay their receipt without a new charge.
    Rows may be added, removed or reordered between runs; keep --map, --input and --max-cost-micros the same.
  The batch also stops when the balance or the card refuses a call. Those rows stay pending for the next run.
  --retry-failed  Send rows that ran and failed, or were cancelled, again under new keys, without the providers
    a failed call already paid. Exit code 0 means every row succeeded or was skipped.
  --concurrency 1-8 (default 1), --max-cost-micros N per call.
  --setup-sample INTENT:SOURCE --signup-gift  With explicit permission, pay for a whole first-setup list from an untouched
    signup gift, $0.50 at most for all rows together. People and companies take ten rows or $0.20 of them. Quoted first.
    Example: o11 batch apollo.people.enrich --rows people.json --map id=id --setup-sample contacts:project --signup-gift
  Example: o11 batch tomba.people.email.find.linkedin --rows people.csv --map url=profile --run-max 0.50 --concurrency 4`,
  invoke: `  The request is JSON (inline, a file, or - for stdin) with these fields:
    toolId          Tool ID from o11 discover.
    idempotencyKey  Your key, 1-200 characters. Reuse it to retry the same call without paying twice.
    input           {"queryParams":{},"pathParams":{},"headers":{},"body":...}, as o11 inspect --detailed shows.
    maxCostMicros   Spending cap in integer USD micros ("50000" is $0.05).
    allowWrite, acceptRecurring  true only for tools that write or renew. Both default to false.
    credentialMode, connectionId  "customer" with a connection ID uses your own provider account.
    runId           Optional task UUID; o11 run-status totals it. searchId and quoteContext are optional.
    runMaxMicros    Optional maximum for the whole run, settled charges plus holds. Needs runId.
  Example: o11 invoke '{"toolId":"crustdata.companies.identify","idempotencyKey":"lead-42",
    "input":{"body":{"domains":["stripe.com"]}},"maxCostMicros":"50000"}'
  A result over 16 KB is saved to o11-result-ID.json. The receipt shows a preview so one read of the output is JSON.
  Most calls are simpler with o11 call, which takes flat fields and sets the key and cap for you.`,
  status: `  Works on running and finished calls: request shows the inputs (secrets redacted), state the progress,
  result the output once it finishes. Generated files are in result.media; fetch a ready one from its downloadUrl.
  Read up to four IDs in parallel with o11 status ID1 ID2 --wait or o11 status ID1 ID2 --result-find TEXT.
    results follows input order. Exit 2 preserves successful reads alongside errors. Use one ID for -o, --receipt or --hit.
  --result-path 'items[2].title'  Read only this field from the saved result, without a new purchase.
    Read up to four fields across all IDs. For example, --result-path 'items[1]' --result-path 'items[7]' returns resultPages.
  --result-find TEXT  Search compact JSON for literal text, ignoring case. Optionally select one path.
    Repeat --result-find for up to four searches across all IDs. resultPages follows the order of the search terms.
    For more matches, repeat one term with its nextOffset as --result-offset. Read the fragment in resultPage.json.
  --result-offset 0  Page through the full result or one path. Without --result-find, join resultPage.json
    chunks in order and parse once. Keep the same ID and path until nextOffset is null.
  --wait [SECONDS]  Wait for a running call to finish (default 600).
  --hit RULE  Judge the call with your rule, as on call: the receipt carries hit and hitValue, and the exit code is
    0 for a hit, 3 for a call that succeeded and missed, 2 while it has not settled or when it failed.
  --brief for short rows, --detailed with -o, --overwrite to replace an existing -o file, --receipt FILE to save the printed receipt
  Results over 16 KB are saved to a file, including with --detailed.`,
  wait: '  call returns the result, so wait is no longer needed and leaves in the next release.\n  It runs status ID --wait. --timeout MS defaults to 600000.',
  history: `  Lists running and finished calls, newest first. Pass a row's shortId or id to status.
  --limit 1-25 (default 10), --state STATE (queued, executing or waiting for running calls), --tool TOOL_ID, --run-id UUID, --input FILE|-
  --since 30m, 2h, 1d, or a timestamp such as 2026-01-01T00:00:00Z. Only calls from that time on.
  --parent ID lists the calls another call made for you (its full id), which history otherwise leaves out.
  --cursor is the {"at","id"} value printed by the previous history command, not a page number.
  totals sums the listed calls; complete is false when another page remains.
  --limit above 25 lists 25 and says so; pass that cursor for more.
  History covers the whole card. With O11_RUN_ID or --run-id set, it lists only that task's calls.`,
  'run-status': `  Defaults to --run-id or O11_RUN_ID. Each o11 command makes a new run ID unless given one,
  so pass the same one to every call in a task: O11_RUN_ID=UUID o11 call ...
  Take it from o11 session-id or from your first call's runId.
  --wait SECONDS (up to 45) answers once the run's calls finish or one needs action; use it instead of polling.`,
  keys: `  add -l LABEL [--server URL] --key-stdin\n  ${optionalServer}\n  list\n  activate -l LABEL\n  remove -l LABEL [-f]`,
  purchases: purchaseHelp,
  selling: sellingHelp,
  billing: billingHelp,
  resources: '  list [-p PROVIDER] [-t TYPE] [-s STATE] [-l LIMIT] [--cursor CURSOR]\n  get RESOURCE_ID\n  events RESOURCE_ID [-l LIMIT] [--cursor CURSOR]\n  release RESOURCE_ID [-y]',
  report: `  When asked to notify o11, file once with the facts given. Skip history unless you need it. Omit secrets.
  If the user wants a draft, keep it local. If unsure, ask before sending. o11 feedback also files a report.
  Signed in, o11 checks the CLI and attaches recent calls and refusals (last 30 minutes by default).
  Signed out, it sends the text and CLI checks only. --fix also updates the CLI and checks MCP when signed in.
  Optional context includes --since 2h (minutes or hours, up to 24h), --run UUID, --invocation ID and --note FILE.
  An unsupported flag is ignored with a note. A dispute without a call ID becomes ordinary feedback.
  --retry REQUEST_UUID resends the saved report. Use o11 report-status ID to read ticket updates.`,
  rate: '  Use the call ID or short ID. For missing_fields, list the missing names with --fields A,B. Put free text in --reason.',
  avatar: `  clone --name NAME [--provider captions|heygen|runway] [--connection ID] [--no-open] [--no-wait]
    Prints a link to record a talking video (90 seconds by default), opens it and waits for the take.
    --script TEXT, --seconds 5-120. --collect video|voice|photos (repeat or comma-separate) and --photos 1-5
    choose what the link asks for; the default is a talking video. --collect voice records a voice
    sample only: the person reads the script aloud, with no camera.
  Files instead of the link: --video FILE (mp4, webm, under 32 MB), --audio FILE (mp3, wav, under 10 MB),
    --image FILE (jpg, png, under 5 MB; up to 5), --portrait FILE. With --video, only one photo is kept:
    --portrait, else the first --image. Without --video the images are photos and the first is the portrait.
    The files are uploaded and saved as the take, with no browser. Running the same command again resumes
    an unfinished upload. --audio alone saves a voice sample. With --video, add a photo unless
    --provider heygen; Runway needs a photo and --audio; HeyGen needs --video.
  Without --provider nothing is trained: the capture is ready at once and video makes each video from
    its portrait and speech, with HeyGen Avatar 6 Turbo unless you name another model.
  --provider and --connection, your account there (o11 connections PROVIDER), for a trained avatar:
    heygen   Trains from the video and prints a consent link for the person in it (it lasts 24 hours).
    runway   Clones the voice from the audio, then makes the avatar from the portrait. --personality TEXT.
    captions The same as no --provider. With --connection, video then uses that Captions key.
    HeyGen and Runway stop after the recording without --connection. Waits up to 30 minutes.
  clone --capture-id ID [--provider P] [--connection ID]  Resume a capture, or attach files to one still
    waiting for its recording. A capture never trains twice on one provider.
  clone --capture-id ID --provider heygen|runway --connection ID --retry  After a failed create with a
    fixable cause (credits, access, a rate limit), send it again. If the first create did succeed after all,
    this starts a second training.
  status --capture-id ID [--provider P --connection ID]  Show the capture and what each provider made of it;
    with --connection, that provider's live state.
  video --capture-id ID | --avatar-id ID [--model avatar-6-turbo|avatar-6] [--resolution 1080p|2K] [--expressiveness default|less]
      [--prompt TEXT] [--audio FILE] [--audio-seconds N] [--yes]
    Makes one video and prints its download link. The default is HeyGen Avatar 6 Turbo through OpenRouter,
    on o11's account; --model avatar-6 is the standard model at about twice the price. Nothing is trained:
    each video sends the capture's portrait (and its MP4 take, when under 50 MB) and speech audio. --avatar-id
    uses a saved reference avatar (o11.avatar.create) instead: its first photo, clip and voice sample.
    Without --audio it uses the recording's own audio. Avatar 6 Turbo costs $0.05275/s at 1080p and
    $0.0923125/s at 2K. Avatar 6 costs $0.1055/s and $0.152975/s respectively. These rates include the
    5.5% top-up fee. The wallet measures the audio before sending and refuses longer clips at no charge.
    Use --audio-seconds N if the length cannot be read. Save speech in o11 with --audio FILE.
    --expressiveness less gives calmer gestures; --prompt TEXT directs gestures, expression and camera.
    Up to 300 seconds of speech; above $1, video asks for --yes first. Running the same command again
    returns the same video instead of a new charge. --audio FILE is uploaded again on every run, as a
    new voice capture.
  video --capture-id ID --model avatar-x [--connection ID] [--audio-url URL | --audio FILE] [--yes]
    Makes the video with Captions instead. --connection ID alone also selects Captions, on your own key.
    Captions has no text-to-speech and takes at most 60 seconds of speech. The video is as long as the
    audio and costs $1.25 from your o11 wallet for each started 6 seconds: 5 seconds is $1.25, 14 seconds
    is $3.75, 30 seconds is $6.25. With --connection, Captions bills your own key instead (about $0.90
    per 6 seconds) and the wallet is not charged. A video takes about 2.5 minutes.
  --json: clone prints only capture_id, provider, status, avatar_id, avatar_group_id, voice_id and
    consent_url. status and video print the same object with or without it: status the capture with its
    avatars (and live states), video capture_id, provider, invocation_id, download_url and message.
    Progress lines go to stderr. --no-wait stops once training has started.
  Exit code 0 means ready (or training started with --no-wait), 2 means waiting on a recording, consent,
    --connection, --yes or a step still running, and 1 means the capture, training or video failed.
  Example: o11 avatar clone --name "Presenter" --provider runway --connection ID --video take.mp4 --audio take.wav --image face.jpg`,
  topup: `  Ask for the amount if missing or outside the range. Enter decimal dollars without a currency symbol or commas.
  The person pays on Stripe. By default the CLI opens checkout and waits up to 10 minutes for credit.
  --no-open skips the browser. --no-wait returns the link immediately. --wait-ms MS sets the wait (1–3600000).
  For a lost link retry the same amount with --request-id UUID. To check credit use status, which never opens checkout.
  Status exits 0 for confirmed credit, 2 while pending and 1 for a failure or reversal.`,
};

export function isWalletCommand(value: string): value is keyof typeof commands {
  return Object.hasOwn(commands, value);
}

export function commandSynopsis(program: string, command: string) {
  return isWalletCommand(command) ? `${program} ${command} ${commands[command][0]}`.trimEnd() : `${program} COMMAND`;
}

export function unknownCommand(program: string, value: string) {
  if (value.startsWith('-'))
    return `Unknown command "${value}". Put flags after the command, for example ${program} history --limit 25. Run ${program} history --help.`;
  if (!/^[a-z0-9_-]{1,40}$/i.test(value)) return `Unknown command. Run ${program} --help.`;
  const alternatives = Object.keys(commands).filter(name => name !== 'wait' && name.startsWith(value.toLowerCase()));
  const suggestion = value === 'list' || value === 'ls' || value === 'find' ? 'discover' : value === 'run' ? 'call'
    : alternatives.length === 1 ? alternatives[0] : undefined;
  return `Unknown command "${value}". ${suggestion ? `Try ${program} ${suggestion}.` : `Run ${program} --help.`}`;
}

export function commandHelp(program: string, command: string | undefined, args: string[]): string {
  const summary = (name: keyof typeof commands) => {
    const text = commands[name][1];
    return typeof text === 'function' ? text(program) : text;
  };
  const walletCommand = command === 'wallet' ? args.find(arg => arg === 'balance' || arg === 'topup') : undefined;
  if (walletCommand) return commandHelp(program, walletCommand, []);
  if (command && isWalletCommand(command))
    return [commandSynopsis(program, command), summary(command), details[command]].filter(Boolean).join('\n');

  const all = args.includes('--all');
  // search works only where task search is enabled; discover is the dependable entry point.
  const names = all ? Object.keys(commands).filter(isWalletCommand).filter(name => !hiddenCommands.includes(name)) : quickCommands;
  const heading = `${program} [--profile PROFILE] [--card ID] [--intent TEXT] COMMAND`;
  const rows = names.map(name => `  ${name.padEnd(all ? 19 : 11)} ${summary(name)}`);
  const footer = all ? `Use ${program} COMMAND --help for flags.` : `Use ${program} COMMAND --help for flags or ${program} --help --all for all commands.`;
  const start = `Start with ${program} providers CAPABILITY or ${program} providers --query "job", then ${program} first (your list, stops at the first hit) or ${program} call --hit (one step at a time).`;
  const intent = '--intent shares a short task summary with o11 for analytics on this signed-in command only. Optional. Omit private details and prompts. Telemetry opt-outs apply.';
  return [heading, ...rows, start, intent, footer].join('\n');
}

export function inspectArguments(args: string[]) {
  if (!args[0] || args[0].startsWith('-') || args.length > 2 || args[1] !== undefined && args[1] !== '--detailed')
    throw new Error('Use o11 inspect TOOL_ID [--detailed].');
  return { id: args[0], detailed: args[1] === '--detailed' };
}

export { compactInspection } from './cli-inspect.js';
