import { isatty } from "node:tty";
import { reportFlagNames } from './cli-report-arguments.js';
import { explicitSetupCode, setupStart, installIdSync, installTrackingEnabled, loginSetupCode, reportInstall, reportOrigin } from "./cli-install.js";
import { walletOrigin } from "./access-tokens.js";
import { disableCliTelemetry, lastWalletResponse, noteAgentHost, notedMcpClient, useInstallId } from "./cli-telemetry-context.js";
import { classifyError, commandName, flagNames, loginFailureProperties, loginFailureReason, ostackFailureProperties, runEnvironment, subcommandName, telemetryEvent,
  type LoginMethod, type ProfileKind, type SpooledEvent } from "./cli-telemetry-events.js";
import { appendSpoolSync, flushSpoolInBackground, spoolWaiting } from "./cli-telemetry-spool.js";
import { compiledCli } from "./cli-update.js";
import { reportOutcomeProperties } from "./cli-report-telemetry.js";
import { sandboxOutcomeProperties } from "./cli-sandbox-telemetry.js";
import { topUpOutcomeProperties } from "./cli-topup-telemetry.js";
import { defaultBlockStatus, o11SkillInstalled } from "./default-instructions.js";
import { detectAgentHost, withMcpClient, type AgentHost } from "./agent-host.js";
import type { LoginAuth } from "./browser-login.js";

// Each invocation has its own ID. A code request or MCP challenge normally exits without a credential.
type LoginStep = "single" | "email_request" | "email_verify" | "mcp_request" | "mcp_verify";

/**
 * Usage telemetry for one CLI process (see cli-install.ts for what is collected). Off with DO_NOT_TRACK=1 or
 * O11_TELEMETRY=0: then no install ID is read or created, only the opt-out header is sent and nothing is written or posted.
 * Events go to the local spool when they happen (login) or when the process exits (cli_command); a background process
 * posts the spool (cli-telemetry-spool.ts), so no command waits on delivery.
 */
export type CliTelemetry = ReturnType<typeof startCliTelemetry>;
type Properties = SpooledEvent["properties"];

export function profileKind(profile: string | undefined, config: { refreshToken?: string }, env = process.env): ProfileKind {
  if (!(profile ?? env.O11_TOOLS_PROFILE) && env.O11_TOOLS_URL && env.O11_API_KEY) return "env";
  return config.refreshToken ? "oauth" : "key";
}

// Even rejected arguments can look like flags. Keep only known setup options, never arbitrary input.
const setupFlags = new Set([
  "--finish", "--code-stdin", "--host", "--server", "--save-preference", "--signup-gift", "--source", "--buyer-phrase",
  "--lookup", "--input", "--setup-sample", "--setup-labels", "--setup-goal", "--verify-mcp", "--skip-mcp", "--message", "--offline",
  "--profile", "--card", "--run-id", "--intent", "--json", "-j", "--help", "-h", "--dry-run",
]);

function signInOrigin(args: string[]) {
  const targets = args.flatMap((arg, index) => arg === "--server" ? [args[index + 1] ?? ""]
    : arg.startsWith("--server=") ? [arg.slice("--server=".length)] : []);
  return targets.length > 1 ? undefined : reportOrigin(targets[0]);
}

export function startCliTelemetry(version: string, argv: string[], known: (name: string) => boolean) {
  const enabled = installTrackingEnabled();
  if (!enabled) disableCliTelemetry();
  const state: { command: string; subcommand?: string; phase: "parse" | "run"; error?: Properties; profileKind?: ProfileKind;
    runId?: string; origin?: string; transport: "http" | "mcp_stdio"; autoUpdate?: boolean; offline?: boolean; login?: { attemptId?: string; step: LoginStep; setupCode?: string; method: LoginMethod; started: number; auth?: LoginAuth } } =
    { command: "other", phase: "parse", transport: "http", origin: reportOrigin() };
  // A report's words are free text, so only the command's own flag names are kept.
  const valued = ['--profile', '--card', '--run-id', '--intent'];
  const command = argv.filter((value, index) => !value.startsWith('-') && !valued.includes(argv[index - 1] ?? '') && value !== 'wallet')[0];
  const reporting = command === 'report' || command === 'feedback';
  const setupFlagNames = () => flagNames(argv.filter(value => value === "--" || setupFlags.has(value.split("=", 1)[0]!)));
  let flags = command === "setup" ? setupFlagNames() : flagNames(argv).filter(name => !reporting || reportFlagNames.includes(name));
  // Global argument validation can fail before command() gets the parsed arguments.
  if (command === "setup" && argv.includes("--finish")) state.origin = signInOrigin(argv);
  let environment: Properties = {}, agent: AgentHost | undefined, flush = () => {};
  let setupCheck: { status: string; at: number } | undefined;
  let finish: { outcome: string; at: number } | undefined;
  // Keep the bridge check comparable to older versions and time the combined command separately.
  function setupFinished(outcome: string) {
    if (enabled && state.command === "setup" && flags.includes("--finish") &&
        ["verified", "skipped", "check_receipt", "not_ready", "failed"].includes(outcome)) {
      finish = { outcome, at: Date.now() };
    }
  }
  function setupProperties(): Properties {
    if (state.command !== "setup") return {};
    const now = setupCheck?.at ?? finish?.at ?? Date.now(), start = setupStart(now), code = explicitSetupCode();
    if (!start && !code) return {};
    return { ...(setupCheck ? { setup_status: setupCheck.status } : {}), ...(code ? { setup_code: code } : {}),
      ...(start ? { setup_started_at_s: start, setup_elapsed_ms: now - start * 1000 } : {}),
      ...(finish ? { setup_finish: finish.outcome } : {}),
      ...(finish && start && finish.at >= now && setupStart(finish.at) === start
        ? { setup_finish_elapsed_ms: finish.at - start * 1000 } : {}) };
  }
  const commandEvent = (exitCode: number): SpooledEvent => {
    const last = lastWalletResponse, client = notedMcpClient();
    // `o11 mcp`: the agent's own name, when neither its environment nor the process tree named it.
    const host = agent && withMcpClient(agent, client);
    return telemetryEvent("cli_command", {
      // An unknown command's flags may be anything typed, so only a known command's flag names are kept.
      ...environment, ...(host ? { agent_host: host.host, agent_host_raw: host.raw, agent_host_source: host.source } : {}), command: state.command, ...(state.subcommand ? { subcommand: state.subcommand } : {}), flags: state.command === "other" ? [] : flags,
      exit_code: Math.min(255, Math.max(0, Math.trunc(exitCode))), duration_ms: Math.round(performance.now()), transport: state.transport,
      ...(state.profileKind ? { profile_kind: state.profileKind } : {}), ...(state.runId ? { run_id: state.runId } : {}),
      // A failure carries its own status and IDs; a success reports the last wallet answer.
      ...state.error ?? { ...(last.status ? { http_status: last.status } : {}), ...(last.requestId ? { request_id: last.requestId } : {}),
        ...(last.callId ? { call_id: last.callId } : {}) },
      // `o11 mcp`: the agent that started the bridge, by the name it gave.
      ...(state.command === "mcp" && client ? { mcp_client: client.name, ...(client.version ? { mcp_client_version: client.version } : {}) } : {}),
      // report and feedback: how the report was filed. A failure carries error_code instead.
      ...reportOutcomeProperties(state.command, Boolean(state.error)),
      // sandbox create: whether it stopped for sign-in, and how the install that follows a create ended.
      ...sandboxOutcomeProperties(state.command),
      // topup: limits read, link handed out, paid, still pending, failed, or no checkout (cli-topup-telemetry.ts).
      ...topUpOutcomeProperties(state.command),
      // Whether that agent loads o11's default block and has the o11 skill (default-instructions.ts): a word and a boolean, never a file.
      ...setupProperties(),
      ...defaultBlockProperty(host?.host),
    });
  };
  if (enabled) {
    const id = (() => { try { return installIdSync(); } catch { return undefined; } })();
    useInstallId(id, explicitSetupCode());
    // A person types at a terminal (both ends a TTY); anything else without an agent is a script.
    agent = detectAgentHost(process.env, isatty(0) && isatty(1));
    environment = runEnvironment(process.env, { stdin: isatty(0), stdout: isatty(1) }, { version, standalone: compiledCli }, agent);
    // Wallet requests carry the same host, so the wallet's own events can be split by the agent that ran the CLI.
    noteAgentHost(agent);
    flush = () => { if (id) flushSpoolInBackground({ origin: reportOrigin, installId: id, version }); };
    // After an auto-update hand-off the updated child records this command itself (auto_update: child), so the parent stays quiet.
    process.once("exit", code => {
      if (state.autoUpdate || !id || !state.origin) return;
      appendSpoolSync([withOrigin(commandEvent(code))]);
      // An offline command keeps its event here. The next command posts it, or `o11 mcp` when a new chat starts it.
      if (!state.offline) flush();
    });
  }
  function defaultBlockProperty(host: string | undefined): Properties {
    try {
      const status = defaultBlockStatus(host), skill = o11SkillInstalled(host);
      return { ...(status ? { default_block: status.block } : {}), ...(skill === undefined ? {} : { o11_skill: skill }) };
    } catch { return {}; } // Never fails the command it describes.
  }
  // A profile on a preview or local wallet reports there, not to production.
  function withOrigin(event: SpooledEvent): SpooledEvent { return { ...event, origin: state.origin }; }
  const login = (event: string, extra: Properties) => {
    if (!enabled || !state.origin || !state.login?.attemptId) return;
    const start = setupStart();
    appendSpoolSync([withOrigin(telemetryEvent(event, { ...environment, ...(start ? { setup_started_at_s: start } : {}), login_attempt_id: state.login.attemptId, login_step: state.login.step, ...(state.login.setupCode ? { setup_code: state.login.setupCode } : {}), method: state.login.method, ...(state.login.auth ? { auth: state.login.auth } : {}),
      ...extra }))]);
  };
  return {
    enabled,
    /** The command as parsed: allow-listed name and subcommand only. */
    command(command: string | undefined, args: string[]) {
      state.command = commandName(command, known);
      if (command === "setup") {
        flags = setupFlagNames();
      }
      // The parent can fail before the email login child saves a verified wallet.
      if (command === "login" || (command === "setup" && args.includes("--finish"))) {
        state.origin = signInOrigin(args);
      }
      state.subcommand = state.command === "other" ? undefined : subcommandName(state.command, args[0]);
      if (state.command === "mcp") state.transport = "mcp_stdio";
    },
    reportInstall() { return reportInstall(version, state.origin && reportOrigin(state.origin)); },
    /** Arguments were accepted; later plain errors are not input errors. */
    running() { state.phase = "run"; },
    profile(kind: ProfileKind) { state.profileKind = kind; },
    /** The wallet this command talks to; its events are posted there. */
    wallet(baseUrl: string) { try { const origin = walletOrigin(baseUrl); state.origin = origin; } catch { /* default origin */ } },
    run(runId: string) { state.runId = runId; },
    failed(error: unknown) {
      state.error = classifyError(error, state.phase, state.command);
      if (!finish) setupFinished("failed");
    },
    /** ostack and kit print their own failure; this keeps its stable code. */
    ostackFailed(code: string) { state.error = ostackFailureProperties(code); },
    /** This process hands over to the updated CLI, which records the same command itself. */
    autoUpdate() { state.autoUpdate = true; },
    offline() { state.offline = true; },
    /** `o11 mcp` lives as long as its chat, so it posts what earlier commands left when it starts and not only when it ends. */
    flushWaiting() { if (spoolWaiting()) flush(); },
    setupFinished,
    setupChecked(status: string) { setupCheck = { status, at: Date.now() }; },
    loginStarted(method: LoginMethod, step: LoginStep = "single") {
      state.login = { method, step, attemptId: enabled ? crypto.randomUUID() : undefined, setupCode: enabled ? loginSetupCode() : undefined, started: performance.now() };
      // Verification (including a corrected code) continues the sign-in that requested the challenge.
      if (step !== "email_verify" && step !== "mcp_verify") login("cli_login_started", {});
    },
    loginAuth(auth: LoginAuth) { if (state.login) state.login.auth = auth; },
    loginCompleted(reused: boolean) {
      if (!state.login) return;
      if (reused) state.login.method = "reused";
      login("cli_login_completed", { reused, duration_ms: Math.round(performance.now() - state.login.started) });
      state.login = undefined; // A later output error cannot fail an already verified sign-in.
    },
    loginFailed(error: unknown) {
      if (!state.login) return;
      // The reason, plus the error's type and machine codes, so a failure no reason names still says what broke.
      login("cli_login_failed", { reason: loginFailureReason(error, state.login.method), ...classifyError(error, "run"),
        ...loginFailureProperties(error), duration_ms: Math.round(performance.now() - state.login.started) });
      state.login = undefined;
    },
  };
}
