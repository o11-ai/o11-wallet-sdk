import { z } from "zod";

/**
 * Signing in the o11 CLI through a connected o11 MCP, with no browser:
 *   1. `o11 login --mcp` keeps a random verifier in a private file and prints its S256 challenge (RFC 7636).
 *   2. The MCP tool `connect_cli` returns a one-use code bound to that challenge. Alone, the code is worthless.
 *   3. `o11 login --mcp --code CODE` trades the code and verifier at /oauth/token for the CLI's own key.
 */
export const cliSignInTool = "connect_cli";
/** An extension grant, so it is named by an absolute URI (RFC 6749 section 4.5). Only the o11 CLI uses it. */
export const cliSignInGrantType = "urn:o11:oauth:grant-type:cli-sign-in";
/** 32 random bytes or a SHA-256 digest, as unpadded base64url. */
export const cliSignInValue = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
/** The prefix keeps a code from starting with `-`, which a command line would read as an option. */
export const cliSignInCodePrefix = "cli_";
export const cliSignInCode = z.string().regex(/^cli_[A-Za-z0-9_-]{43}$/);

/**
 * A copied setup prompt carries a setup key: a pending key that the CLI trades once at /oauth/token for its own secret
 * on the same key record. The copied text stops working on that trade, so the agent never holds the working key.
 */
export const setupKeyGrantType = "urn:o11:oauth:grant-type:setup-key";
