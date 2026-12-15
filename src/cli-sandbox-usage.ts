const commands = `  operation REQUEST_UUID          Check a previous request before retrying after an uncertain result
  providers                      Which providers o11 runs. New sandboxes run on E2B
  create                         Start an E2B sandbox
    --shell-only                  Run commands and files from this session. Skip guest setup and sign-in.
                                  Existing tools and logins on reused VMs stay in place. Add --no-internet for offline work.
    --name NAME --connection ID   Name and connected provider account
    --repo OWNER/REPO [--branch REF]   Clone public GitHub into ~/workspaces/OWNER/REPO on first create.
                                  Read data.checkout for the commit. Reusing a VM leaves your changes alone.
    --ttl SECONDS                 Runtime limit on every provider. When it ends, E2B pauses the sandbox (memory kept)
                                  and Boat and Vercel stop it; resume brings it back, extend adds time
                                  Sign-in comes first: with no Claude or Codex login kept by o11 (o11 login claude|codex),
                                  create starts that login, prints the link for the person and makes nothing yet
    --sign-in-later               Create without a kept login; sign the agents in on the sandbox yourself. --agents none: no agents
    --size xs|small|medium|large|xl   1/2, 2/4, 4/8, 8/16 or 16/32 vCPU/GB. No --provider needed. E2B's largest is 8 vCPU / 8 GB
    --cpus N --memory-gb M [--disk-gb D]   At least this much. o11 picks the provider's smallest
                                  shape that fits, or the cheapest provider when --provider is left out
    --env KEY=VALUE --tag KEY=VALUE   Environment and tags (E2B metadata, Boat labels, Vercel tags)
    --no-prepare                  Skip installing the current o11, claude, codex, cursor-agent, gemini, opencode,
                                  Chrome and cron after create (create and get-or-create do it by default)
    --keep-running                On o11's account, E2B and Boat: renew from your wallet until you stop or delete it,
                                  or the wallet can't pay. E2B pauses and resumes it before its 24-hour cap (a few seconds).
                                  Set only at create. Not with --connection: use --ttl (and --auto-pause on E2B). info and usage show keepRunning
    --full-size                   With --template ostack on o11's account: always start the full 8 vCPU / 8 GB build,
                                  even when a low balance would start the small one. Refused if the wallet can't cover it
  E2B create options:
    --template NAME               Template to start from (default desktop, or base with --no-prepare). List them with templates
    --from SNAPSHOT_ID            Start from one of your E2B snapshots
    --timeout MS                  Runtime limit in milliseconds, as E2B's SDK takes it (or --ttl SECONDS)
    --cpu-count N                 Only for templates that can be resized
    --metadata KEY=VALUE          E2B metadata, filterable with list --tag
    --auto-pause                  Pause when time runs out (the default; --param onTimeout=kill deletes). --auto-resume wakes it on traffic
    --no-internet                 Disable outbound internet. Skip automatic CLI preparation and sign-in from this computer.
    --allow-out DOMAIN|IP|CIDR --deny-out IP|CIDR   Outbound rules; repeat each flag. Allow wins
    --egress-proxy CONNECTION_UUID  Personal sandbox-proxy account on this card. TLS SOCKS5 for permitted TCP only. Never pass a login here
    --allow-public-traffic=false  E2B requires a traffic token. Desktop, browser and preview links won't work
    --mask-request-host HOST      Host header E2B sends to your app
  Boat create options: --type small|default|large|xlarge --setup-file FILE --file REMOTE=LOCAL --fail-fast
    --host PORT[:public]          After create, host the port (same as host NAME --port PORT). Repeat for more ports
  Vercel create options: --vcpus N --ports [3000,8080] --image IMAGE --architecture arm64 --network-policy deny-all
    --non-persistent --mount DRIVE:/path[:read-write|snapshot]   DRIVE is an o11 drive name or ID. Up to 4 --tag (o11 uses the fifth)
    --allowed-domain D --allowed-cidr CIDR --denied-cidr CIDR   Vercel firewall rules (repeat each). Also on network-policy
  get-or-create --name NAME [create options] [--resume]   Reuse or create. On E2B, --ttl also sets the resumed run time.
  list [--provider P] [--name-prefix TEXT] [--state running|stopped|paused|failed] [--tag KEY=VALUE]   paused = stopped
    --sort-by created|name|statusUpdatedAt --order asc|desc --limit N --cursor ID
  templates [--public]            E2B: your account's templates, or E2B's public ones, with vCPUs and memory
  info NAME                       State, saved configuration and when it stops (E2B: endAt, lifecycle.onTimeout)
  exec NAME "shell command"       Run a shell command
  exec NAME -- COMMAND [ARG...]   Run a program with separate arguments
    --attach                      Print output live. --detached (E2B: --background) returns a command ID
    --cwd DIR                     Run in DIR
    --timeout-seconds N           Boat and E2B: stop it after N seconds with exit 124. E2B and Vercel: --timeout MS
    --stdin                       Keep input open (E2B, Vercel). Then command-stdin NAME --command-id ID --input TEXT|--close
  attach NAME --command-id ID     Print a running command's output live
  kill NAME --command-id ID       Stop a command (E2B also takes --pid PID). delete removes the sandbox
  run [--provider P] [create options] [--push DIR] [--workdir DIR] [--rm|--stop|--keep] -- COMMAND [ARG...]
                                  Create, run, then delete (default), stop or keep. No guest agents by default.
                                  --repo runs in the verified checkout. --push or --workdir changes the directory.
                                  Use --keep --name NAME to continue with exec NAME. --attach streams from launch.
  terminal|connect NAME [--browser]   Shell through o11
    --workdir DIR --env KEY=VALUE --sudo   Vercel
  ssh NAME [-- SSH_ARGS...]       Real OpenSSH through o11, e.g. ssh NAME -- -L 8080:localhost:3000
  ssh-config NAME [--install]     Print an ~/.ssh/config entry (o11-NAME) for scp, rsync, sftp,
                                  VS Code and Cursor Remote-SSH. --install adds it, --uninstall removes it
  ssh-key NAME --rotate           Replace this computer's key for the sandbox. Private keys stay here
  login NAME [--login o11,claude,codex,cursor,gemini,opencode,copilot,amp,goose] [--approve] [--renew] [--code CODE]   Write your saved Claude and Codex logins onto the sandbox again,
                                  and sign it in to o11 and other coding agents
  o11-key NAME --path PATH        Write an o11 key for this sandbox alone to PATH (ending in /.o11-login/o11-key) for its own o11
  ai-login-status|ai-login-save|ai-login-delete --provider claude|codex [--from-sandbox NAME]   The Claude or ChatGPT login o11 keeps for you (o11 login claude|codex).
                                  --from-sandbox saves one made on your own sandbox (ostack sandbox-setup) and deletes it there
  files read NAME --path PATH
  files write NAME --path PATH --content TEXT
  files upload NAME LOCAL --path REMOTE       File or folder. Use the full destination path
  files download NAME --path REMOTE --out NEW_LOCAL [-r]    Add -r for folders
    Up to 64 MiB per transfer (compressed for folders). Folders and uploads over 4 MiB need shell access.
    Git folders include tracked and unignored files. All folders omit .git.
  files list NAME --path DIR
  files info|stat|mkdir|delete NAME --path PATH
  files move NAME --source PATH --destination PATH [--overwrite]   (--path and --to also work)
  files search NAME --path DIR --pattern GLOB               Boat: file names, like '*.py'
  files find NAME --path DIR --pattern TEXT [--regex]       Boat: lines that contain TEXT
  files replace NAME --paths '["a.txt"]' --pattern OLD --new-value NEW   Boat
  files permissions NAME --path PATH --mode 600                  Boat (Vercel: files chmod)
  files watch NAME --path DIR [--recursive] [--seconds N]   E2B: print file changes until Ctrl-C
  copy LOCAL_FILE NAME:PATH       Or NAME:PATH LOCAL_FILE
  copy -r LOCAL_DIR NAME:PATH     Or NAME:PATH LOCAL_DIR [--force]. 64 MiB compressed, without .git
  push NAME DIR [--to PATH]       Copy a folder in. Git checkouts send tracked and unignored files
  preview NAME --port PORT [--open]   One-use browser link to a port
  forward NAME --remote PORT [--local PORT] [--bind ADDR]   Tunnel a sandbox port to this computer
  host NAME --port PORT           E2B: the port's public URL. Boat: its hosted link (--public, --rotate, --localhost)
  domain NAME [--port PORT]       Vercel: o11 link for an exposed port
  network-policy NAME             E2B: --allow-out/--deny-out, --egress-proxy CONNECTION_UUID or --clear-egress-proxy
                                  Omitted E2B fields stay unchanged. Supply full rules for unverified transforms.
                                  Boat: --network '{"mode":"deny"}'. Vercel: --network-policy replaces the full policy
  desktop NAME [--open]           One-use link to the sandbox's desktop
  browser NAME                   Show only a browser
    --url https://site/path --expect "Sign in"  On an E2B desktop, open a fresh Chrome window and verify the exact address
                                  and visible, enabled control. Works with desktop or browser. Use a public URL without secrets.
                                  Without both flags a plain viewer link has screenVerified=false. Check the screen before sharing.
                                  E2B needs --template desktop and public traffic enabled. The link requires owner sign-in.
    browser NAME --browser-profile /PATH   Boat: Chrome profile folder in the sandbox (--profile /PATH also works)
  stop|pause NAME                 Stop compute and keep the disk. E2B and Boat also keep memory when they can
    --memory false (--mode filesystem) --strict   E2B, your own account: filesystem-only pause; refuse rather than lose memory
  resume NAME [--ttl SECONDS]     Start a stopped sandbox. On o11's account the wallet holds the new run first
    --memory false (--on-resume reboot)   E2B: boot from disk, ignoring saved memory. Vercel: config NAME --timeout MS, then resume
  extend NAME --ttl SECONDS       Give it more time. Vercel adds SECONDS; E2B pauses it SECONDS from now.
                                  Boat: --hours N. At most 24 hours each time; auto-stop stays on.
                                  On o11's account the wallet holds each extra window before the auto-stop moves
  rename NAME --name NEW_NAME     Boat and E2B: rename it
  delete NAME                     Delete it. E2B and Vercel keep snapshots unless you pass --delete-snapshots
  fork NAME [--name NEW_NAME]     Copy a sandbox. Boat and Vercel copy its last snapshot, not unsaved changes.
                                  E2B forks a running sandbox only
  snapshot NAME | snapshots NAME  Save or list snapshots. Boat: snapshot NAME --name SNAPSHOT
  usage NAME | metrics NAME       Billing evidence | CPU, memory and disk over time (E2B)
  limits|pricing [--provider P]   Provider limits and billing meters
  sizes [--provider P] [--size S | --cpus N --memory-gb M] [--ttl S]   Every shape, its price and limits,
                                  and which provider o11 picks for a size. No provider has GPUs
  capabilities [--provider P] [--matrix]   What o11 runs on each provider. --matrix compares all three
  agents|agents-status NAME       Whether Claude Code and Codex are installed and signed in
  kits NAME --agent claude|codex [--probe]    Install and verify kit files, workspace, cron and agent login on E2B.
    Sign in with sandbox login NAME --login o11,claude or o11,codex first. --probe sends one model request and can use credits.
    Setup creates a local Git repository in ~/ostack if needed. Schedules stay unchanged.
  claude NAME [--resume SESSION_UUID]   Start Claude Code in the guest terminal or resume a conversation saved on that VM.
    For Claude web or mobile, Remote Control needs a separate full Claude sign-in.
  agent exec NAME --agent claude|codex -- ARGS...
  logs NAME --command-id ID       A command's output
  processes NAME                 List running commands
  command-status NAME --command-id ID   A command's state and exit code (E2B, Boat, Vercel)
  history NAME [--q TEXT] [--mode commands]   Boat: past commands
  command-logs|get-command NAME --command-id ID   Boat: one command's state and output
  Boat agent runs (Boat's own harness; o11 signs Codex in with --login codex):
    prompt NAME "TEXT" --agent codex|claude|... [--model M] [--reasoning-effort L] [--fast] [--new]
    prompt-status NAME --prompt-id ID | events|conversations NAME | steer NAME "TEXT" | interrupt NAME
    ai-usage NAME [--days N]       Boat: agent usage for the sandbox
  stop-status NAME --stop-id ID   Boat: progress of a stop
  artifact NAME --path PATH [--out FILE]   Boat: download a file the agent made. Text prints as is
  command-stdin NAME --command-id ID   Read the input byte offset on Vercel
    --offset BYTES --input TEXT   Send input at the expected offset
    --offset BYTES --close        Close input and deliver EOF
  private-preview NAME --port PORT [--path /PATH]    Fetch a private guest HTTP response
    --provision [--localhost=false]                   Set up a protected Boat port first
  config NAME --ports [3000] --vcpus 4   Change saved Vercel settings. A higher --timeout MS also extends the running session
  snapshot-restore NAME --snapshot-id ID [--name NEW]   Vercel: new sandbox from that snapshot. --in-place changes NAME instead
  account me|list-organizations|get-data-retention --connection ID   Read your Boat account (owners and admins). Manage it at boat.dev. account usage: your sandboxes' usage
  snapshots-get|snapshots-tree|snapshots-delete NAME --snapshot-id ID   Manage a tracked Vercel snapshot
  saved-snapshots --provider boat  List this card's saved Boat snapshots
  saved-snapshot-save NAME --name SNAPSHOT
  saved-snapshot-get|saved-snapshot-delete NAME --name SNAPSHOT
  saved-snapshot-share|saved-snapshot-shares NAME --name SNAPSHOT   Boat share codes
  saved-snapshot-unshare NAME --name SNAPSHOT --share-id ID
  snapshot-tree|snapshot-delete NAME --snapshot-id ID   Boat: files in, or delete, one of its snapshots
  snapshot-file NAME --snapshot-id ID [--path PATH] [--out FILE]   Boat: read a file (or folder tar) from a snapshot
  snapshots-latest|snapshots-purge NAME   Boat: newest snapshot | delete all of the sandbox's snapshots
  snapshot-download NAME --snapshot-id ID [--out DIR]   Boat: signed links to a whole snapshot; --out downloads and unpacks it
  files-download-url|files-upload-url NAME --path PATH [--ttl-seconds N]   Boat: signed file link. Anyone with it can use it until it expires
  create --provider boat --share-code bsh_... --type small   Boat: start from another account's share code
  drives NAME                     List tracked Vercel drives for this account and card
  drive-create NAME --name DRIVE   Create a Vercel drive under this sandbox's account
  drive-get|drive-delete NAME --drive-id ID
  drive-fork NAME --drive-id ID --name NEW_DRIVE
  drive-snapshot NAME --drive-id ID   Get a read-only Vercel mount descriptor
  user-create NAME --username USER   Create a Vercel sandbox user
  group-create NAME --groupname GROUP   Create a Vercel sandbox group
  user-exec NAME --username USER [--cwd DIR] -- COMMAND [ARG...]   Vercel also: --env K=V --sudo --detached
  user-files-read|user-files-mkdir NAME --username USER --path PATH
  user-files-write NAME --username USER --path PATH --content TEXT   Vercel: files as another user`;

export const sandboxUsage = `o11 sandbox <command> [NAME|ID] [options]
  On an existing machine, use its name or ID in every command.
    o11 sandbox info NAME
    o11 sandbox files read NAME --path PATH
    o11 sandbox command-status NAME --command-id ID
    o11 sandbox desktop NAME

${commands}

Claude Code and Codex install by default. Use --agents none to opt out.
To have them signed in, run o11 login claude and o11 login codex on this computer before create (--status shows
whether one is saved). Claude takes one Authorize click, Codex a short code. o11 keeps that login, apart from this
computer's own, and writes it onto every sandbox you create, so nobody signs in inside the sandbox.
  create --agents claude,codex or --login claude,codex with no saved login stops before anything is created or charged.
  login NAME writes your saved logins onto a running sandbox again. o11 logout claude|codex deletes one and removes it
  from your running sandboxes.
  --login o11 installs o11 in the sandbox and signs it in with a key o11 issues for that sandbox alone.
  It runs tools on your card, and o11 revokes it when you sign the sandbox in again or delete it.
  --login cursor,gemini,opencode,copilot,amp,goose signs in other agents from this computer.
  --claude-key-file FILE or --codex-key-file FILE (on create, login or agent exec) copies an API key instead.
  Only when o11 login can't run (no shell): login NAME --approve has the sandbox sign in on its own.
  It returns a link (and for Codex a code) for you to approve once; finish Claude with --code CODE. --renew replaces a sign-in that stopped working.
Anyone with shell access to the sandbox can read a login or key written onto it.
Compute is billed to the connected provider account, or to your wallet where o11 funds it.

Unknown --kebab-case flags go to the provider as camelCase parameters.
Use --param KEY=JSON for exact provider keys, arrays or objects, and --data JSON|@FILE|@- for a native request.
Use --request-id UUID to recover the same operation after an uncertain result. Run info before retrying.
Use --json for structured output. Provider keys stay on o11; every request goes through your o11 server.`;

const reference = 'Use o11 sandbox COMMAND --help for options or o11 sandbox --help --all for the full reference.';
const overview = `o11 sandbox <command> [NAME|ID] [options] [--json]
E2B VMs.
  run -- COMMAND [ARG...]           Run once. Add --push DIR for a project
  run --name NAME --keep -- pwd     Keep the VM for exec NAME
  create --name NAME --shell-only   Skip guest setup

  list                              Find VMs
  info NAME                         State, configuration and expiry
  create --name NAME [--ttl SECONDS]   Start a VM (desktop by default)
  create --name NAME --repo OWNER/REPO
  get-or-create --name NAME [--resume]   Reuse or create a VM
  desktop NAME [--open]             One-use viewer link
    --url https://site/path --expect "Sign in"   Verify page and control
  login NAME --login o11            Verify a scoped child login
  kits NAME --agent claude|codex    Check kits
  claude NAME [--resume UUID]       Claude Code
  terminal NAME                     Interactive shell
  ssh NAME                          OpenSSH through o11
  exec NAME "shell command"         Run now. Add --detached for a command ID
  exec NAME -- COMMAND [ARG...]     Pass separate arguments
  attach NAME --command-id ID       Follow live output
  processes NAME                    Active commands
  command-status NAME --command-id ID   State and exit code
  logs NAME --command-id ID         Command output
  files list NAME --path DIR
  files read NAME --path PATH
  files write NAME --path PATH --content TEXT
  files upload NAME LOCAL --path REMOTE   File or folder
  files download NAME --path REMOTE --out NEW_LOCAL [-r]
  copy LOCAL_FILE NAME:PATH         Reverse to download
  pause NAME                        Stop compute and keep state
  resume NAME                       Restart a paused VM
  extend NAME --ttl SECONDS         Reset the E2B runtime from now
  delete NAME                       Remove the VM
  usage NAME                        Billing details
  operation REQUEST_UUID            Check an uncertain request before retrying

Create checks for a saved Claude or Codex login. Defer with --sign-in-later.
Your wallet or connected account pays. E2B pauses after 1800s by default.
${reference}`;

// A command starts at indent two. Keep its flags and continuation lines with the same reference entry.
export function sandboxHelp(args: readonly string[]) {
  if (args.includes('--all') || args.includes('--provider')) return sandboxUsage;
  const topic = args.find(word => !word.startsWith('-'));
  if (!topic || topic === 'help') return overview;
  const related = [
    ['files', 'upload', 'download', 'copy', 'push'],
    ['create', 'get-or-create', 'E2B'],
    ['exec', 'processes', 'command-status', 'logs', 'attach', 'kill'],
    ['desktop', 'browser'],
    ['stop', 'pause', 'resume', 'extend'],
  ].find(group => group.includes(topic)) ?? [topic];
  const entries = commands.trimStart().split(/\n  (?=\S)/);
  const matched = entries.filter(entry => entry.split(' ', 1)[0]!.split('|').some(name => related.includes(name))
    && !entry.startsWith('create --provider '));
  if (!matched.length) return sandboxUsage;
  return `o11 sandbox <command> [NAME|ID] [options] [--json]\n  ${matched.join('\n  ')}\n${reference}`;
}
