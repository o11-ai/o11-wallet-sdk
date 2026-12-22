// Bun up to 1.3.11 reports a failed connection as a TypeError with a code; 1.3.12 throws a plain Error with the same
// code, as proxy refusals and some TLS failures always were. File errors carry codes too, so only these names count.
const networkCode = /^(?:ERR_(?:PROXY|TLS|SSL|SOCKET)\w*|ECONN\w+|ENOTFOUND|EAI_\w+|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|EPIPE|UNABLE_TO_\w+|CERT_\w+|SELF_SIGNED_\w+|DEPTH_ZERO_\w+|Connection\w+|FailedToOpenSocket)$/;

/** A failed connection's code: a TypeError's own code, or a plain error's proxy, TLS or socket code. */
export function networkErrorCode(error: unknown) {
  const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
  if (!code || !/^[A-Za-z_]{1,40}$/.test(code)) return undefined;
  return error instanceof TypeError || networkCode.test(code) ? code : undefined;
}

/** The connection failed, so the request may or may not have reached the wallet. Use this instead of checking for TypeError. */
export const connectionFailed = (error: unknown) => error instanceof TypeError || networkErrorCode(error) !== undefined;
