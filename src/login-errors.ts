/** Why a wallet sign-in ended without access. cli_login_failed reports the reason; the message is unchanged. */
export type LoginFailureReason = "timeout" | "denied" | "expired" | "network" | "invalid_key" | "card_not_found" | "cancelled"
  | "rate_limited" | "unexpected_address" | "check_failed" | "browser_required";

/** What the wallet answered, when it answered: its HTTP status and OAuth `error` code, never a message or a token. */
export type LoginFailureDetails = { status?: number; oauthError?: string };

export class LoginFailedError extends Error {
  constructor(readonly reason: LoginFailureReason, message: string, readonly details: LoginFailureDetails = {}) {
    super(message);
    this.name = "LoginFailedError";
  }
}

/** Another login for the same profile holds its lock (login-lock.ts). */
export class LoginPendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LoginPendingError";
  }
}

/** No saved access and no environment key: the command needs `o11 login` first. */
export class NotLoggedInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotLoggedInError";
  }
}

/** Saved access stopped renewing (ended, or its last refresh is unknown): `o11 login --reauth` is the way back. */
export class AccessEndedError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AccessEndedError";
  }
}

/** O11_TOOLS_URL and O11_API_KEY were not set together, so no credential source is usable. */
export class CredentialSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CredentialSourceError";
  }
}
