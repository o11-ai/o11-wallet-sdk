import type { ToolClient } from './client.js';
import type { ToolConfig } from './config.js';
import { sandboxRequest, sandboxExitCode } from './cli-sandbox.js';
import { claudeTerminalStart, sandboxTerminal, sandboxBrowserTerminal, sandboxPrivatePreview } from './cli-sandbox-terminal.js';
import { prepareArguments, prepareCreated, shellOnlyArguments } from './cli-sandbox-prepare.js';
import { sandboxCopy } from './cli-sandbox-copy.js';
import { isSandboxComposite, sandboxComposite } from './cli-sandbox-run.js';
import { sandboxForward } from './cli-sandbox-forward.js';
import { executeSandboxCommand, sandboxCommandOutput } from './sandbox-execution.js';
import { walletOrigin } from './access-tokens.js';
import { sandboxFileOutput, sandboxFileOutputActions } from './cli-sandbox-file-output.js';
import { hostCreatedPorts, takeCreateHostPorts } from './cli-sandbox-create-host.js';
import type { DeliveredLogin, ProxyAgent } from './sandbox-login-proxy.js';

type SandboxCommandContext = { client: ToolClient; config: ToolConfig; cardId?: string; args: string[]; jsonOutput: boolean;
  tokenProvider?: { getAccessToken(): Promise<string | undefined> }; profile?: string;
  /** Starts the detached `o11 login AGENT --serve` helper (cli.ts), so create can start a missing sign-in itself. */
  spawnLoginHelper?: (args: string[]) => void;
  /** Tests replace the sign-in create starts; the default is sandbox-sign-in-first.ts signInFirst. */
  startSignIn?: (agent: ProxyAgent, rerun: string) => Promise<Record<string, unknown> | undefined> };

/** `o11 sandbox ...`: returns what to print, and whether the command already wrote its own output. */
export async function runSandboxCommand({ client, config, cardId, tokenProvider, args, jsonOutput, profile, spawnLoginHelper, startSignIn }: SandboxCommandContext) {
  let result: unknown, sandboxPrinted = false;
  const done = () => ({ result, printed: sandboxPrinted });
    const shellArgs = shellOnlyArguments(args);
    if (shellArgs) {
      const input = await sandboxRequest(shellArgs);
      // Cover --param and --data too. Reusing an existing sandbox leaves its installed tools and logins alone.
      if (['agents', 'agent', 'signInLater', 'login', 'prepare', 'shellOnly', 'hostedPorts'].some(key => Object.hasOwn(input.params, key)))
        throw new Error('Use --shell-only without preparation, agent, login or hosting options');
      input.params.agents = { claude: { enabled: false }, codex: { enabled: false } };
      // Return the actual receipt, including uncertain outcomes. Never retry or wait for a guest agent.
      const output = await client.sandbox(input);
      process.exitCode = sandboxExitCode(output);
      result = output;
      return done();
    }
    if (args[0] === 'claude') {
      const { id, session } = claudeTerminalStart(args);
      const token = tokenProvider ? await tokenProvider.getAccessToken() : config.apiKey;
      if (!token || jsonOutput) throw new Error('Open Claude Code in an interactive terminal with a signed-in o11 CLI, without --json.');
      process.exitCode = await sandboxTerminal({ baseUrl: config.baseUrl, token, cardId }, id, {}, session);
      sandboxPrinted = true;
      return done();
    }
    if (args[0] === 'kits') {
      const kits = await (await import('./sandbox-kits.js')).sandboxKits(client, args, walletOrigin(config.baseUrl));
      if (!kits.ok) process.exitCode = 1;
      result = kits;
      return done();
    }
    if (args[0] === 'providers') {
      const { sandboxProviders, sandboxProvidersText } = await import('./cli-sandbox-providers.js');
      if (jsonOutput) result = sandboxProviders(); else { process.stdout.write(`${sandboxProvidersText()}\n`); sandboxPrinted = true; }
      return done();
    }
    if (args[0] === 'files' && args[1] === 'watch') {
      ({ result, printed: sandboxPrinted } = await (await import('./cli-sandbox-watch.js')).sandboxWatch(client, args));
      return done();
    }
    if (args[0] === "preview") {
      const token = tokenProvider ? await tokenProvider.getAccessToken() : config.apiKey;
      if (!token) throw new Error('Connect to o11 to open a sandbox preview');
      result = await (await import('./cli-sandbox-preview.js')).sandboxPreviewLink({ baseUrl: config.baseUrl, token, cardId }, args);
      return done();
    }
    if (args[0] === "forward") {
      const token = tokenProvider ? await tokenProvider.getAccessToken() : config.apiKey;
      if (!token) throw new Error('Connect to o11 to forward a sandbox port');
      const forwarded = await sandboxForward({ baseUrl: config.baseUrl, token, cardId }, args);
      result = forwarded; if (forwarded.connections > 0 && forwarded.opened === 0) process.exitCode = 1;
      return done();
    }
    if (args[0] === "snapshot-download") {
      result = await (await import('./cli-sandbox-snapshot-download.js')).sandboxSnapshotDownload(client, await sandboxRequest(args));
      return done();
    }
    if (sandboxFileOutputActions.includes(args[0] ?? '')) {
      ({ result, printed: sandboxPrinted } = await sandboxFileOutput(client, await sandboxRequest(args), jsonOutput));
      return done();
    }
    if (args[0] === "private-preview") {
      const input = await sandboxRequest(args);
      const token = tokenProvider ? await tokenProvider.getAccessToken() : config.apiKey;
      if (!token) throw new Error('Connect to o11 to open a private sandbox preview');
      result = await sandboxPrivatePreview({ baseUrl: config.baseUrl, token, cardId }, input);
      sandboxPrinted = result === undefined;
      return done();
    }
    if (['ssh', 'ssh-config', 'ssh-proxy', 'ssh-key'].includes(args[0] ?? '')) {
      // Real OpenSSH through o11's forward: ssh, scp, rsync, sftp and editors' Remote-SSH (cli-sandbox-ssh.ts).
      const connection = async () => {
        const token = tokenProvider ? await tokenProvider.getAccessToken() : config.apiKey;
        if (!token) throw new Error('Connect to o11 to reach the sandbox over SSH');
        return { baseUrl: config.baseUrl, token, cardId };
      };
      const ssh = await (await import('./cli-sandbox-ssh.js')).sandboxSsh({ client, connection, profile, cardId, jsonOutput }, args);
      process.exitCode = ssh.exitCode; result = ssh.result; sandboxPrinted = ssh.result === undefined;
      return done();
    }
    if (['terminal', 'connect', 'shell', 'sh'].includes(args[0] ?? '')) {
      const input = await sandboxRequest(args);
      if (!input.id || Object.keys(input.params).some(key => !["browser", "workdir", "env", "sudo", "keep", "pid"].includes(key)) || input.connectionId || input.provider || input.requestId
        || input.params.browser === true && (input.params.keep !== undefined || input.params.pid !== undefined))
        throw new Error('Use o11 sandbox terminal NAME [--workdir DIR] [--env KEY=VALUE] [--sudo] [--browser], or on E2B --keep to leave the shell running and --pid PID to reattach');
      const token = tokenProvider ? await tokenProvider.getAccessToken() : config.apiKey;
      if (!token) throw new Error('Connect to o11 to open a sandbox terminal');
      if (input.params.browser === true) {
        result = await sandboxBrowserTerminal({ baseUrl: config.baseUrl, token, cardId }, input.id, input.params);
        return done();
      }
      process.exitCode = await sandboxTerminal({ baseUrl: config.baseUrl, token, cardId }, input.id, input.params);
      sandboxPrinted = true;
      return done();
    }
    if (isSandboxComposite(args)) {
      const token = tokenProvider ? await tokenProvider.getAccessToken() : config.apiKey;
      if (!token) throw new Error('Connect to o11 to use the sandbox');
      const composite = await sandboxComposite(client, { baseUrl: config.baseUrl, token, cardId }, args, sandboxRequest);
      process.exitCode = composite!.exitCode; result = composite!.result; sandboxPrinted = composite!.result === undefined; return done();
    }
    if (["copy", "cp", "scp"].includes(args[0] ?? "")) { const copied = await sandboxCopy(client, args); result = copied; process.exitCode = sandboxExitCode({ ...copied, data: "data" in copied ? copied.data : copied }); return done(); }
    const { splitLoginArguments, readSandboxSignIns } = await import('./sandbox-login-transfer.js');
    const { isProxyAgent, proxyAgents, deliverSandboxLogins } = await import('./sandbox-login-proxy.js');
    const login = splitLoginArguments(args);
    // Claude Code and Codex get the login o11 keeps (o11 login claude|codex, written by o11), never one read here, unless
    // a token file or the sandbox's own sign-in (--approve, --code: the opt-in for callers that can't run o11 login) asks.
    const ownSignIn = (agent: string) => Boolean(login.approve || login.code !== undefined || agent === 'claude' && login.claudeTokenFile);
    const kept = (login.login ?? []).filter(agent => isProxyAgent(agent) && !ownSignIn(agent)).filter(isProxyAgent);
    const copied = login.login?.filter(agent => !kept.some(name => name === agent));
    // Other agents' sign-ins are read here and written only into the caller's own sandbox; o11 never stores them.
    const signIns = () => readSandboxSignIns(copied, login.keyFiles, { claudeTokenFile: login.claudeTokenFile });
    const deliver = (id: string, agents: typeof kept): Promise<DeliveredLogin[]> => deliverSandboxLogins(client, id, agents)
      .catch((error: unknown) => agents.map(agent => ({ agent, status: 'failed', error: error instanceof Error ? error.message.slice(0, 300) : 'Sign-in failed' })));
    // A failed o11 sign-in is reported next to the others; it never loses a paid-for sandbox or a sign-in link.
    const o11SignIn = async (id: string, wanted = login.o11) => wanted
      ? (await import('./sandbox-wallet-login.js')).signInSandboxToO11(client, id, walletOrigin(config.baseUrl))
        .catch((error: unknown) => ({ agent: 'o11', error: error instanceof Error ? error.message.slice(0, 300) : 'o11 sign-in failed' }))
      : undefined;
    // The agents named with --login or a key file, each copied and with its CLI set up (sandbox-login-approval.ts).
    const signInNamed = async (id: string) => (await import('./sandbox-login-approval.js')).signInSandboxAgents(client, id,
      { agents: copied ?? [], keyFiles: login.keyFiles, sources: { claudeTokenFile: login.claudeTokenFile } })
      .catch((error: unknown) => [{ agent: 'login', error: error instanceof Error ? error.message.slice(0, 300) : 'Sign-in failed' }]);
    const keyed = Object.values(login.keyFiles).some(Boolean);
    if (login.args[0] === 'login') {
      const id = login.args[1];
      if (!id) throw new Error('Use o11 sandbox login NAME [--login o11,claude,codex] [--approve] [--renew] [--code CODE] (or --claude-key-file/--codex-key-file FILE)');
      // No --login: o11, every login o11 keeps, and any other agent running this command. --approve starts the
      // sandbox's own long-lived sign-in instead.
      const { defaultLoginAgents, signInSandboxAgents } = await import('./sandbox-login-approval.js');
      const named = keyed && !login.login ? [] : defaultLoginAgents(login.login);
      const wanted = login.login ? kept : keyed || login.approve || login.code !== undefined ? [] : [...proxyAgents];
      const others = login.login ? copied ?? [] : named.filter(agent => !isProxyAgent(agent) || ownSignIn(agent));
      const delivered = wanted.length ? await deliver(id, wanted) : [];
      const agents = others.length || keyed ? await signInSandboxAgents(client, id, { agents: others,
        keyFiles: login.keyFiles, sources: { claudeTokenFile: login.claudeTokenFile }, approve: login.approve, renew: login.renew, code: login.code }) : [];
      const o11 = login.o11 || login.login === undefined && !keyed ? await o11SignIn(id, true) : undefined;
      const installed = [...delivered, ...agents, ...o11 ? [o11] : []];
      result = { installed };
      // A login o11 doesn't keep fails only when it was asked for by name.
      const failed = delivered.filter(entry => entry.status === 'failed' || login.login && entry.status !== 'added');
      if (failed.length || agents.length && agents.every(agent => agent.error) || o11 && 'error' in o11) process.exitCode = 1;
      return done();
    }
    // --sign-in-later is read here, like --no-prepare: it never reaches the provider's own flags.
    const own = login.args.includes('--') ? login.args.indexOf('--') : login.args.length;
    const signInLater = login.args.slice(0, own).includes('--sign-in-later');
    const prepare = prepareArguments(login.args.filter((word, index) => index >= own || word !== '--sign-in-later'));
    const input = await sandboxRequest(prepare.args);
    const creates = ['create', 'get-or-create'].includes(input.action);
    if (creates && prepare.prepare) prepare.defaults(input);
    if (signInLater && !creates) throw new Error('Use --sign-in-later with create or get-or-create');
    if (!creates && input.action !== 'agent-exec' && (login.login?.length || login.o11 || Object.keys(login.keyFiles).length))
      throw new Error('Use --login or a key file with create, login or agent exec');
    // Sign-in comes first: a create with no login o11 keeps starts that login and answers with the link (sandbox-sign-in-first.ts).
    let signInBefore = async (_needed?: ProxyAgent[]): Promise<Record<string, unknown> | undefined> => undefined;
    if (creates) {
      // --login claude,codex asks for the agent by name, so o11 installs it and writes its kept login on.
      const configured: Record<string, typeof input.params[string]> = input.params.agents && typeof input.params.agents === 'object' && !Array.isArray(input.params.agents) ? { ...input.params.agents } : {};
      for (const agent of kept) {
        const entry = configured[agent];
        configured[agent] = { ...(entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {}), enabled: true };
      }
      // --sign-in-later, a key file or a token file: the caller signs the sandbox in itself, so no kept login is asked for.
      const later = signInLater || keyed || Boolean(login.claudeTokenFile);
      if (later) configured.signIn = 'later';
      if (kept.length || later) input.params.agents = configured;
      const { detectOrchestratorAgents } = await import('./sandbox-login-transfer.js');
      const { loginsNeededFirst, signInFirst } = await import('./sandbox-sign-in-first.js');
      const on = (agent: string) => Reflect.get(Object(configured[agent]), 'enabled');
      const enabled = proxyAgents.filter(agent => on(agent) !== false);
      const wanted = { asked: proxyAgents.filter(agent => !ownSignIn(agent) && on(agent) === true), enabled,
        host: detectOrchestratorAgents().filter(isProxyAgent).filter(agent => enabled.includes(agent)) };
      const rerun = `o11 sandbox ${args.map(word => /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`).join(' ')}`;
      signInBefore = async (needed?: ProxyAgent[]) => {
        if (later) return undefined;
        for (const agent of needed ?? await loginsNeededFirst(client, wanted)) {
          const stop = startSignIn ? await startSignIn(agent, rerun) : await signInFirst(agent, { client, sources: { profile },
            spawnHelper: helperArgs => spawnLoginHelper?.(helperArgs), // An agent can run this under a terminal of its own; it must get the link back at once, never wait on an approval.
            interactive: Boolean(process.stdin.isTTY && process.stderr.isTTY) && !jsonOutput && !detectOrchestratorAgents().length }, rerun);
          if (stop) return stop;
        }
        return undefined;
      };
      // Stop before a paid create. get-or-create may only read an existing sandbox, so the wallet decides there (below).
      const stop = input.action === 'create' ? await signInBefore() : undefined;
      if (stop) { (await import('./cli-sandbox-telemetry.js')).noteSandboxOutcome('sign_in_first'); result = stop; process.exitCode = 1; return done(); }
    }
    // Read sign-ins (and check --host) before create so a mistake fails before compute is paid for.
    // On create, a login that can't be copied (a ChatGPT or live Claude session) never stops the create: the sandbox is
    // made and that agent is reported with the approve command. A missing key file still fails here.
    const logins = creates && !keyed ? await signIns().catch(() => []) : await signIns(), hostPorts = takeCreateHostPorts(input);
    if (input.action === 'agent-exec' && (logins.length || kept.length)) {
      // The agent would run signed out, so a failed sign-in stops here, before the run.
      const delivered = kept.length ? await deliver(input.id!, kept) : [];
      const failed = [...delivered.filter(entry => entry.status !== 'added').map(entry => ({ agent: entry.agent, error: entry.error ?? entry.hint ?? entry.status })),
        ...(logins.length ? await signInNamed(input.id!) : []).filter(agent => agent.error)];
      if (failed.length) throw new Error(failed.map(agent => `${agent.agent}: ${agent.error}`).join('; '));
    }
    let output: Awaited<ReturnType<typeof executeSandboxCommand>>;
    const creation = input.action === 'create' && input.params.template === 'desktop' && login.o11 && !input.requestId
      ? (await import('./sandbox-recovery.js')).desktopRecovery(client) : undefined;
    try { output = await executeSandboxCommand(creation ?? client, input); }
    catch (error) {
      // The wallet refused for want of a login (get-or-create, or a login that ended since the check): start it, then try once more.
      const { signInFirstPrefix } = await import('./sandbox-sign-in-first.js');
      if (!creates || !(error instanceof Error) || !error.message.includes(signInFirstPrefix)) throw error;
      const host = (await import('./sandbox-login-transfer.js')).detectOrchestratorAgents().filter(isProxyAgent);
      const stop = await signInBefore(host.length ? host.slice(0, 1) : undefined);
      if (stop) { (await import('./cli-sandbox-telemetry.js')).noteSandboxOutcome('sign_in_first'); result = stop; process.exitCode = 1; return done(); }
      output = await executeSandboxCommand(client, input);
    }
    result = output; process.exitCode = sandboxExitCode(output);
    // Every new sandbox gets the current o11, the coding-agent CLIs, Chrome and cron before any sign-in (--no-prepare skips it).
    // A replayed request ID or an existing get-or-create sandbox was prepared the first time; preparing again would block it.
    const repeat = Reflect.get(Object(output.data), 'replayed') === true || Reflect.get(Object(output.data), 'created') === false;
    const prepared = creates && prepare.prepare && !repeat ? await prepareCreated(client, input, output, walletOrigin(config.baseUrl)) : undefined;
    if (prepared) { result = { ...output, prepared }; (await import('./cli-sandbox-telemetry.js')).notePrepared(prepared); }
    // Claude Code and Codex: o11 writes the kept login on once they are installed; the reply's agents status says so.
    const agentsStatus = creates ? Reflect.get(Object(output.data), 'agents') : undefined;
    if (creates && (copied?.length || kept.length || keyed || login.o11) && output.sandbox && !['failed', 'attention'].includes(output.status ?? '')) {
      const id = output.sandbox.id;
      const agents = copied?.length || keyed ? await signInNamed(id) : [], o11 = await o11SignIn(id);
      const installed = o11 ? [...agents, o11] : agents;
      result = { ...output, ...(creation?.retries ? { createRetries: creation.retries } : {}), ...(prepared ? { prepared } : {}), login: { installed, ...(agentsStatus !== undefined ? { agents: agentsStatus } : {}) } };
      if (installed.some(agent => 'error' in agent && agent.error)) process.exitCode = 1;
    } else if (creates && input.params.allowInternetAccess !== false && login.login === undefined && !login.o11 && !keyed && output.sandbox && !['failed', 'attention'].includes(output.status ?? '')
      && !repeat && (input.action === 'create' || Reflect.get(Object(output.data), 'created') === true)) {
      // Like preparation, automatic installs and sign-in require network access. Explicit requests use the branch above.
      // Failures are reported, not fatal.
      const id = output.sandbox.id, { defaultLoginAgents, signInSandboxAgents } = await import('./sandbox-login-approval.js');
      const others = defaultLoginAgents(undefined).filter(agent => !isProxyAgent(agent));
      const agents = others.length ? await signInSandboxAgents(client, id, { agents: others }).catch(() => []) : [];
      const o11 = await o11SignIn(id, true);
      result = { ...output, ...(prepared ? { prepared } : {}), login: { installed: [...agents, o11], ...(agentsStatus !== undefined ? { agents: agentsStatus } : {}) } };
    }
    if (hostPorts.length) { const hosted = await hostCreatedPorts(client, output, hostPorts); result = { ...(result as object), hosted: hosted.hosted }; if (hosted.failed) process.exitCode = 1; }
    if (input.action === 'domain') result = absoluteSandboxLinks(result, config.baseUrl);
    if (input.action === 'capabilities' && input.params.matrix === true && !jsonOutput) {
      const { isSandboxMatrix, sandboxMatrixText } = await import('./cli-sandbox-providers.js');
      if (isSandboxMatrix(output.data)) { process.stdout.write(`${sandboxMatrixText(output.data)}\n`); sandboxPrinted = true; }
    }
    if (input.action === 'sizes' && !jsonOutput) {
      const { isSandboxSizes, sandboxSizesText } = await import('./cli-sandbox-sizes.js');
      if (isSandboxSizes(output.data)) { process.stdout.write(`${sandboxSizesText(output.data)}\n`); sandboxPrinted = true; }
    }
    // exec and user-exec print the command's own output; --json keeps the full record.
    // E2B answers a short command in the exec call itself (status succeeded with an exit code), like user-exec.
    const finished = output.status === "completed" || !["failed", "unknown", "pending", "attention"].includes(output.status ?? "")
      && typeof Reflect.get(Object(output.data), "exitCode") === "number";
    if (["exec", "agent-exec", "user-exec"].includes(input.action) && input.params.detached !== true && !jsonOutput && finished) {
      const streams = sandboxCommandOutput(output), notice = Reflect.get(Object(output.data), "notice");
      process.stdout.write(streams.stdout); process.stderr.write(streams.stderr);
      if (Reflect.get(Object(output.data), "timedOut") === true && typeof notice === "string") process.stderr.write(`${notice}\n`);
      sandboxPrinted = true;
    }
  return done();
}

/** Relay links come back relative to the o11 server; print them as full URLs. */
function absoluteSandboxLinks<T>(value: T, baseUrl: string): T {
  if (Array.isArray(value)) return value.map(item => absoluteSandboxLinks(item, baseUrl)) as T;
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) =>
    [key, key === 'url' && typeof item === 'string' && item.startsWith('/') ? new URL(item, baseUrl).toString() : absoluteSandboxLinks(item, baseUrl)])) as T;
}
