import { replacedTool, type ToolReplacement } from "./contracts/tool-replacement.js";
import { authorizationRemediationSchema, type AuthorizationRemediation } from "./contracts/provider-authorization.js";

/** IDs that name a wallet request: the server's X-Request-Id and the client's x-o11-call-id. */
export type WalletRequestTrace = { requestId?: string; callId?: string };
export class ToolClientError extends Error {
  readonly authorization?: AuthorizationRemediation;
  /** Set on TOOL_REPLACED: the tool to call instead of the one asked for, with its price and how the request changes. Nothing ran. */
  readonly replacement?: ToolReplacement;
  constructor(
    public readonly status: number,
    public readonly response: unknown,
    public readonly retryAfterMs?: number,
    public readonly trace?: WalletRequestTrace,
  ) {
    super(`o11 returned HTTP ${status}`);
    this.name = "ToolClientError";
    const parsed = typeof response === "object" && response !== null && "authorization" in response
      ? authorizationRemediationSchema.safeParse(response.authorization) : undefined;
    if (parsed?.success) this.authorization = parsed.data;
    const replaced = replacedTool(response);
    if (replaced) this.replacement = replaced.replacement;
  }
}
/** The wallet accepted the request, but its answer could not be read, so a change may have been made. */
export class UnreadableAnswerError extends Error {
  constructor() { super("The wallet returned invalid JSON"); this.name = "UnreadableAnswerError"; }
}
/** A sandbox request whose answer did not confirm it; `cause` is the wallet's answer or the transport failure. */
export class SandboxRequestError extends Error {
  constructor(public readonly requestId: string, public readonly cause: unknown) {
    super('Sandbox request was not confirmed. Inspect the operation using its request ID before issuing another mutation.');
    this.name = 'SandboxRequestError';
  }
}
export class ToolCallError extends Error {
  constructor(public readonly idempotencyKey: string, public readonly cause: unknown) {
    super('Tool call failed. Reuse the idempotency key if the submission outcome is uncertain.');
    this.name = 'ToolCallError';
  }
}
export type TopUpFailureReason = "HTTP_ERROR" | "TIMEOUT" | "NETWORK_ERROR" | "INVALID_CHECKOUT_RESPONSE" | "CHECKOUT_MISMATCH" | "REQUEST_FAILED";
export type TopUpFailureField = "requestId" | "walletId" | "cardId" | "amountMicros" | "currency" | "status" | "url";
export class TopUpRequestError extends Error {
  readonly reason: TopUpFailureReason;
  readonly fields?: TopUpFailureField[];
  constructor(public readonly requestId: string, public readonly cause: unknown,
    details: { reason: TopUpFailureReason; fields?: TopUpFailureField[] } = { reason: "REQUEST_FAILED" }) {
    super("Checkout request failed. Reuse this request ID and amount to retry.");
    this.name = "TopUpRequestError";
    this.reason = details.reason;
    this.fields = details.fields;
  }
}
