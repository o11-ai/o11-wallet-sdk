import { INTENT_HEADER, INTENT_MAX_LENGTH, isTaskSummary } from "./contracts/cli-version.js";
import { withMcpClient, type AgentHost } from "./agent-host.js";
/**
 * What the o11 CLI adds to its wallet requests when usage telemetry is on (cli-telemetry.ts). The SDK client reads it;
 * nothing here touches the file system, so a program that uses `@o11/sdk` as a library sends no install ID and records
 * nothing unless it is the CLI and telemetry is enabled.
 */
export const installIdHeader = "x-o11-install-id";
/** The operating system, as Node names it (darwin, linux, win32): the same command fails differently on each. */
export const systemHeader = "x-o11-cli-os";

let enabled: boolean | undefined, installId: string | undefined, setupCode: string | undefined;
/** Tell the wallet to omit intent even when a caller explicitly tags a sample. SDK library use leaves this unset. */
export function disableCliTelemetry() { enabled = false; }
/** The last wallet answer this process saw: cli_command reports its status and IDs, never its body. */
export const lastWalletResponse: { status?: number; requestId?: string; callId?: string } = {};

/** Called once by the CLI when telemetry is on, with its install ID (undefined when the ID file cannot be written). */
export function useInstallId(id: string | undefined, code?: string) {
  enabled = true;
  installId = id;
  setupCode = code;
}

export const mcpClientHeader = "x-o11-mcp-client", mcpSessionHeader = "x-o11-mcp-session", agentHostHeader = "x-o11-agent-host",
  agentHostRawHeader = "x-o11-agent-host-raw";
let mcpClient: string | undefined, agentHost: AgentHost | undefined;
/** `o11 mcp` only. pending: connected, agent silent. start: the agent has asked for something. sending: that request is on its way. */
let bridge: "pending" | "start" | "sending" | "open" | undefined;
/** Who runs this CLI (agent-host.ts), kept only when telemetry is on. */
export function noteAgentHost(host: AgentHost | undefined) {
  if (enabled) agentHost = host;
}
/** The same agent, for a file sent by a later command that another agent may run (setup-summary.ts). */
export const notedAgentHost = () => agentHost;
/** `o11 mcp` is about to connect to the wallet for an agent that has not spoken yet. */
export function noteMcpBridge() {
  if (enabled) bridge = "pending";
}
/**
 * A request from the agent that started `o11 mcp`, with the name it gave (its initialize clientInfo, or the clientInfo
 * the request carries) if it gave one. Kept only when telemetry is on.
 */
export function noteMcpClient(client: { name?: unknown; version?: unknown } | undefined) {
  if (!enabled) return;
  if (bridge === "pending") bridge = "start";
  if (typeof client?.name !== "string") return;
  const name = client.name.replace(/[^A-Za-z0-9 ._@()-]/g, "").replace(/^[^A-Za-z0-9]+/, "").slice(0, 100);
  const version = typeof client.version === "string" ? client.version.replace(/[^A-Za-z0-9._+-]/g, "").replace(/^[^A-Za-z0-9]+/, "").slice(0, 50) : "";
  if (name) mcpClient = version ? `${name}/${version}` : name;
  if (name && agentHost) agentHost = withMcpClient(agentHost, { name, ...(version ? { version } : {}) });
}
/** The bridge's agent as `cli_command` reports it. */
export function notedMcpClient() {
  if (!mcpClient) return undefined;
  const slash = mcpClient.lastIndexOf("/");
  return slash > 0 ? { name: mcpClient.slice(0, slash), version: mcpClient.slice(slash + 1) } : { name: mcpClient, version: undefined };
}

/**
 * The mark one bridge request to the wallet carries (x-o11-mcp-session), and what to call once it is answered. The
 * wallet records the session on the request marked `start`: the first one sent after the agent has asked for something,
 * so it can carry the agent's name. The bridge's own handshake before that is `pending`. A `start` that was not
 * accepted is sent again with the next request.
 */
export function mcpSessionMark(): { value?: "pending" | "start"; settle(accepted: boolean): void } {
  if (bridge === "pending") return { value: "pending", settle() {} };
  if (bridge !== "start") return { settle() {} };
  bridge = "sending";
  return { value: "start", settle(accepted) { if (bridge === "sending") bridge = accepted ? "open" : "start"; } };
}

let intent: string | undefined;
export function useIntent(input: string | undefined) {
  if (intent !== undefined) throw new Error("Supply --intent only once.");
  const summary = input?.trim();
  if (!summary || summary.startsWith("-") || !isTaskSummary(summary)) {
    throw new Error(`Use --intent with a short task summary (up to ${INTENT_MAX_LENGTH} characters). Omit private details, links, keys and prompts.`);
  }
  intent = encodeURIComponent(summary);
}

/** Only signed-in API requests opt in here. Login, telemetry and third-party URLs never receive a task summary. */
export function taskHeaders(wallet: URL, operation?: string, input?: unknown): Record<string, string> {
  if (!enabled || wallet.origin !== "https://go.o11.ai") return {};
  // Only a marked check or sample belongs to the prompt, even if the shell kept O11_SETUP_CODE.
  const setup = !!input && typeof input === "object" && (
    (operation === "cards" && "setupObservation" in input && !!input.setupObservation) ||
    (operation === "call" && "setupSample" in input && !!input.setupSample));
  return { ...(intent ? { [INTENT_HEADER]: intent } : {}), ...(setup && setupCode ? { "x-o11-setup-code": setupCode } : {}) };
}

/** `x-o11-install-id`, the agent host and, under `o11 mcp`, the agent's name for a wallet request, or nothing when telemetry is off. */
export function telemetryHeaders(): Record<string, string> {
  if (enabled === false) return { DNT: "1" };
  return { ...(installId ? { [installIdHeader]: installId } : {}), ...(enabled ? { [systemHeader]: process.platform } : {}),
    ...(agentHost ? { [agentHostHeader]: agentHost.host, [agentHostRawHeader]: agentHost.raw } : {}),
    ...(mcpClient ? { [mcpClientHeader]: mcpClient } : {}) };
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Notes a wallet response's status, X-Request-Id and the client's call ID. Does nothing when telemetry is off. */
export function noteWalletResponse(status: number, requestId: string | null, callId?: string) {
  if (!enabled) return;
  lastWalletResponse.status = status;
  lastWalletResponse.requestId = requestId && uuid.test(requestId) ? requestId.toLowerCase() : undefined;
  lastWalletResponse.callId = callId;
}
