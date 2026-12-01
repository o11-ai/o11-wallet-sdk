import { z } from "zod";
import { ToolClientError } from "./client-errors.js";
import { EmailLoginError } from "./email-login.js";
import { LoginFailedError, LoginPendingError } from "./login-errors.js";

/**
 * What kind of error ended a sign-in, for cli_login_failed: the error's type and its machine codes only (HTTP status,
 * the wallet's OAuth `error`, a network or file-system code), never its message, so no address, email or key can leak.
 * The wallet's /v1/cli/events checks the same patterns (apps/o11-wallet-backend/src/modules/analytics/cli-events.ts).
 */
export type LoginErrorKind = "login" | "email_login" | "wallet_http" | "login_pending" | "schema" | "invalid_json" | "timeout"
  | "aborted" | "network" | "filesystem" | "system" | "message" | "other";

const oauthCode = /^[a-z][a-z0-9_]{0,39}$/;
const systemCode = /^[A-Z][A-Z0-9_]{1,39}$/;
// Bun reports most connection failures as a TypeError with a code; proxy refusals and some TLS failures are plain
// errors with a code instead (ERR_PROXY_TUNNEL), which used to fall through to "unknown".
const networkCode = /^(?:ERR_(?:PROXY|TLS|SSL|SOCKET)\w*|ECONN\w+|ENOTFOUND|EAI_\w+|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|EPIPE|UNABLE_TO_\w+|CERT_\w+|SELF_SIGNED_\w+|DEPTH_ZERO_\w+|Connection\w+|FailedToOpenSocket)$/;
const fileCode = /^E(?:ACCES|PERM|NOSPC|ROFS|EXIST|NOENT|ISDIR|NOTDIR|LOOP|MFILE|NFILE|BUSY|DQUOT|NAMETOOLONG|XDEV)$/;

function errorCode(error: unknown) {
  return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
}

/** A failed connection's code: Bun's TypeError codes, or a plain error's proxy, TLS or socket code. */
export function networkErrorCode(error: unknown) {
  const code = errorCode(error);
  if (!code || !/^[A-Za-z_]{1,40}$/.test(code)) return undefined;
  return error instanceof TypeError || networkCode.test(code) ? code : undefined;
}

export function loginFailureDetails(error: unknown): { error_kind: LoginErrorKind; http_status?: number; oauth_error?: string;
  network_error?: string; system_error?: string } {
  const status = (value: number | undefined) => value !== undefined && Number.isInteger(value) && value >= 100 && value <= 599 ? { http_status: value } : {};
  const oauth = (value: string | undefined) => value && oauthCode.test(value) ? { oauth_error: value } : {};
  if (error instanceof LoginFailedError) return { error_kind: "login", ...status(error.details.status), ...oauth(error.details.oauthError) };
  if (error instanceof EmailLoginError) return { error_kind: "email_login", ...status(error.status), ...oauth(error.code) };
  if (error instanceof ToolClientError) return { error_kind: "wallet_http", ...status(error.status) };
  if (error instanceof LoginPendingError) return { error_kind: "login_pending" };
  if (error instanceof z.ZodError) return { error_kind: "schema" };
  if (error instanceof SyntaxError) return { error_kind: "invalid_json" };
  if (error instanceof DOMException) return { error_kind: error.name === "TimeoutError" ? "timeout" : "aborted" };
  const network = networkErrorCode(error);
  if (network) return { error_kind: "network", network_error: network };
  const code = errorCode(error);
  if (code && systemCode.test(code)) return { error_kind: fileCode.test(code) ? "filesystem" : "system", system_error: code };
  // A message the CLI wrote itself: a usage error, or a refusal such as terminal email sign-in without a terminal.
  if (error instanceof Error && Object.getPrototypeOf(error) === Error.prototype) return { error_kind: "message" };
  return { error_kind: "other" };
}
