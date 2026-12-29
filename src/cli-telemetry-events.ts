import { z } from "zod";
import { CallStreamError } from "./call-stream.js";
import { SandboxRequestError, ToolCallError, ToolClientError, TopUpRequestError } from "./client-errors.js";
import { UnknownCommandError } from "./cli-command-names.js";
import { purchaseActions, PurchaseRequestError } from "./cli-purchases.js";
import { InvocationWaitTimeoutError } from "./invocation-wait.js";
import { TokenNotRenewableError } from "./token-provider.js";
import { EmailLoginError } from "./email-login.js";
import { AccessEndedError, CredentialSourceError, LoginFailedError, NotLoggedInError, type LoginFailureReason } from "./login-errors.js";
import { loginFailureDetails } from "./login-failure-details.js";
import { networkErrorCode } from "./network-error.js";
import { ciProviderFrom, isSet, type AgentHost } from "./agent-host.js";
import { isReportCommand, reportCodeForClass, reportFailureProperties } from "./cli-report-telemetry.js";

/**
 * cli_command and cli_login_* events, built from the command line, environment and error only. Pure: the spool
 * (cli-telemetry-spool.ts) stores them and the wallet's /v1/cli/events checks the same rules again. Nothing here is
 * free text: names are allow-listed or pattern-checked, IDs are UUIDs, and arguments and flag values are never read.
 */
export const telemetrySchemaVersion = 1;
export type CliErrorClass = "network" | "auth" | "not_logged_in" | "update_required" | "validation" | "server_4xx" | "server_5xx"
  | "insufficient_balance" | "not_configured" | "not_found" | "cancelled" | "wait_timeout" | "unknown";
export type LoginMethod = "browser" | "no_browser" | "key_stdin" | "reused";
export type ProfileKind = "oauth" | "key" | "env";
export type SpooledEvent = { id: string; event: string; timestamp: string; properties: Record<string, string | number | boolean | string[]>;
  /** The wallet origin the command used; the sender posts each event there and strips this field. Absent: the default. */
  origin?: string };

type Env = Record<string, string | undefined>;
const word = /^[a-z][a-z0-9_-]{0,39}$/;
const flagName = /^--?[a-z][a-z0-9-]{0,39}$/;
const uuid = z.uuid();

/** Commands outside the help table that the CLI still answers. */
const extraCommands = new Set(["help", "version", "wallet", "generate_session_id", "session-id", "run-status", "rate", "invoke", "reports",
  "report", "report-status", "report-info", "configure-service", "retry", "events", "release", "resources", "history", "wait", "status"]);
/** Subcommands that are fixed words. sandbox and kit (or ostack) take an action word, checked by pattern only. */
const fixedSubcommands: Record<string, ReadonlySet<string>> = {
  keys: new Set(["add", "list", "remove", "activate"]), avatar: new Set(["clone", "status", "video"]),
  login: new Set(["claude", "codex"]), logout: new Set(["claude", "codex"]), resources: new Set(["list", "get", "events", "release"]),
  purchases: new Set(purchaseActions),
};
const actionWord = /^[a-z][a-z0-9-]{0,31}$/;

/** The command name when the CLI knows it, else "other"; never the text someone typed. */
export function commandName(command: string | undefined, known: (name: string) => boolean) {
  if (!command || command === "--help" || command === "-h") return "help";
  if (command === "--version") return "version";
  return known(command) || extraCommands.has(command) ? command : "other";
}
export function subcommandName(command: string, first: string | undefined) {
  if (!first) return undefined;
  if (command === "sandbox" || command === "kit" || command === "ostack") return actionWord.test(first) ? first : undefined;
  return fixedSubcommands[command]?.has(first) ? first : undefined;
}
/** Flag names before `--`, without `=value`; values and positional arguments are never kept. */
export function flagNames(argv: string[]) {
  const names = new Set<string>();
  for (const value of argv) {
    if (value === "--") break;
    const name = value.split("=", 1)[0]!;
    if (flagName.test(name)) names.add(name);
  }
  return [...names].sort().slice(0, 30);
}

/** Where the CLI runs: platform, CI, terminal and coding-agent host. */
export function runEnvironment(env: Env, tty: { stdin: boolean; stdout: boolean }, cli: { version: string; standalone: boolean }, agent?: AgentHost) {
  const set = (name: string) => isSet(env, name);
  const ciProvider = ciProviderFrom(env);
  const ci = Boolean(ciProvider) || set("CI");
  return {
    schema_version: telemetrySchemaVersion, cli_version: cli.version, standalone: cli.standalone,
    os: ["darwin", "linux", "win32"].includes(process.platform) ? process.platform : "other",
    arch: ["arm64", "x64"].includes(process.arch) ? process.arch : "other",
    ci, ...(ciProvider ? { ci_provider: ciProvider } : {}), is_tty: tty.stdin && tty.stdout, stdout_tty: tty.stdout,
    ...(agent ? { agent_host: agent.host, agent_host_raw: agent.raw, agent_host_source: agent.source } : {}),
    ...(set("O11_CLI_UPDATE_REEXEC") ? { auto_update: env.O11_CLI_UPDATE_REEXEC === "helper" ? "helper" : "child" } : {}),
  };
}

/** The ToolClientError behind a wrapped failure, or the error itself. An abort with a typed reason (Ctrl-C during
 * sign-in rejects the poll's delay with an AbortError whose cause is that reason) counts as the reason. */
function walletError(error: unknown): unknown {
  if (error instanceof ToolCallError || error instanceof TopUpRequestError || error instanceof PurchaseRequestError || error instanceof SandboxRequestError)
    return walletError(error.cause);
  if (error instanceof Error && error.name === "AbortError" && error.cause instanceof LoginFailedError) return error.cause;
  return error;
}
const errorCode = (body: unknown) => typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
  && /^[A-Z_]{1,80}$/.test(body.error) ? body.error : undefined;

const loginErrorClass: Record<LoginFailureReason, CliErrorClass> = { timeout: "network", denied: "auth", expired: "auth", network: "network",
  invalid_key: "auth", card_not_found: "not_found", cancelled: "cancelled", rate_limited: "server_4xx", unexpected_address: "unknown",
  check_failed: "network", browser_required: "auth" };
/**
 * Error class and the wallet's own status, code and request IDs. `phase` is where it was thrown: parsing input or running.
 * A failed `report` or `feedback` always carries one of a few fixed codes (cli-report-telemetry.ts), so its cause can be counted.
 */
export function classifyError(error: unknown, phase: "parse" | "run", command?: string) {
  const report = reportFailureProperties(error);
  if (report) return report;
  const classified = classifyCause(error, phase);
  return command && isReportCommand(command) && !("error_code" in classified)
    ? { ...classified, error_code: reportCodeForClass(classified.error_class) } : classified;
}
const unknownCommandFailure: { error_class: CliErrorClass; error_code: string } = { error_class: "validation", error_code: "UNKNOWN_COMMAND" };
function classifyCause(error: unknown, phase: "parse" | "run") {
  const cause = walletError(error);
  if (cause instanceof UnknownCommandError) return unknownCommandFailure;
  if (cause instanceof ToolClientError || cause instanceof CallStreamError && cause.status !== undefined) {
    const status = cause instanceof ToolClientError ? cause.status : cause.status!;
    const code = errorCode(cause instanceof ToolClientError ? cause.response : cause.body);
    const errorClass: CliErrorClass = status === 426 || code === "UPDATE_REQUIRED" ? "update_required"
      : status === 401 ? "auth" : code === "INSUFFICIENT_BALANCE" ? "insufficient_balance" : code === "NOT_CONFIGURED" || code === "TOOL_REPLACED" ? "not_configured"
      : status === 404 || code === "NOT_FOUND" ? "not_found" : code === "INVALID_INPUT" ? "validation"
      : status >= 500 ? "server_5xx" : "server_4xx";
    const trace = cause instanceof ToolClientError ? cause.trace : undefined;
    return { error_class: errorClass, http_status: status, ...(code ? { error_code: code } : {}),
      ...(trace?.requestId && uuid.safeParse(trace.requestId).success ? { request_id: trace.requestId.toLowerCase() } : {}),
      ...(trace?.callId ? { call_id: trace.callId } : {}) };
  }
  const signIn = cause instanceof NotLoggedInError || cause instanceof CredentialSourceError || cause instanceof AccessEndedError;
  const errorClass: CliErrorClass = cause instanceof z.ZodError || phase === "parse" && cause instanceof Error && !signIn ? "validation"
    : cause instanceof NotLoggedInError || cause instanceof CredentialSourceError ? "not_logged_in"
    // Saved access the wallet refused or that stopped renewing: `o11 login --reauth` is the way back.
    : cause instanceof TokenNotRenewableError || cause instanceof AccessEndedError ? "auth"
    : cause instanceof InvocationWaitTimeoutError ? "wait_timeout"
    : cause instanceof LoginFailedError ? loginErrorClass[cause.reason]
    : cause instanceof DOMException && cause.name === "AbortError" ? "cancelled"
    : cause instanceof DOMException && cause.name === "TimeoutError" || cause instanceof TypeError && "code" in cause && typeof cause.code === "string"
      || networkErrorCode(cause) || cause instanceof CallStreamError ? "network"
    : "unknown";
  const network = networkErrorCode(cause) ?? (cause instanceof DOMException && cause.name === "TimeoutError" ? "timeout" : undefined);
  return { error_class: errorClass, ...(network ? { network_error: network } : {}) };
}

/** ostack and kit failures: their stable code (OstackError.code), upper-cased to the wallet's code shape, and a class. */
const ostackClasses: Record<string, CliErrorClass> = { not_signed_in: "not_logged_in", offline: "network", update_cli: "update_required",
  not_found: "not_found", file_not_found: "not_found", invalid_flag: "validation", invalid_input: "validation", invalid_argument: "validation",
  missing_flag: "validation", missing_argument: "validation", unknown_flag: "validation", unknown_command: "validation", feature_not_available: "not_configured" };
export function ostackFailureProperties(code: string): { error_class: CliErrorClass; error_code?: string } {
  const upper = code.toUpperCase();
  return { error_class: ostackClasses[code] ?? "unknown", ...(/^[A-Z_]{1,80}$/.test(upper) ? { error_code: upper } : {}) };
}

const credentialCode = (response: unknown) => typeof response === "object" && response !== null && "code" in response
  && typeof response.code === "string" ? response.code : undefined;

/** A login failure's reason, from typed errors only. */
export function loginFailureReason(failure: unknown, method: LoginMethod): LoginFailureReason | "invalid_code" | "unknown" {
  const error = walletError(failure);
  if (error instanceof LoginFailedError) return error.reason;
  if (error instanceof EmailLoginError) return error.status === 429 ? "rate_limited" : error.code === "invalid_otp" ? "invalid_code" : "network";
  // A setup key past its 15 unused minutes answers KEY_EXPIRED, which is not a bad key: counted apart, so expiries show.
  if (error instanceof ToolClientError) return error.status === 401 || error.status === 403
    ? (method === "key_stdin" && credentialCode(error.response) !== "KEY_EXPIRED" ? "invalid_key" : "expired") : "network";
  if (error instanceof DOMException) return error.name === "TimeoutError" ? "timeout" : "cancelled";
  if (error instanceof TypeError && "code" in error || networkErrorCode(error)) return "network";
  return "unknown";
}

/** The failure's type and machine codes (login-failure-details.ts), read through the same wrappers as the reason. */
export function loginFailureProperties(failure: unknown) {
  return loginFailureDetails(walletError(failure));
}

export function telemetryEvent(event: string, properties: SpooledEvent["properties"], now = new Date()): SpooledEvent {
  return { id: crypto.randomUUID(), event, timestamp: now.toISOString(), properties };
}
