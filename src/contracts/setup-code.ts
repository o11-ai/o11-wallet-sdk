/**
 * Setup codes: a short random code carried in each copied o11.ai setup prompt (`https://o11.ai/skill.md?s=CODE`), so
 * analytics can follow one copy to its skill fetch, install and sign-in. Attribution only: never a secret, never a person
 * ID on its own. Bad or missing codes are dropped quietly. The query name is `s`, not `code` (the wallet scrubs `code`).
 */
const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
export const SETUP_CODE_PARAM = "s";
export const SETUP_CODE_HEADER = "x-o11-setup-code";
export const SETUP_CODE_ENV = "O11_SETUP_CODE";

/** Six base32 characters (30 bits) from the platform's secure random source. */
export function newSetupCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => alphabet[byte & 31]).join("");
}

/**
 * The code at the start of a value, or undefined. Lenient about what agents append when they copy the URL out of a
 * sentence ("…?s=abcdef." or "ABCDEF)"); strict about the code itself.
 */
export function parseSetupCode(value: string | null | undefined) {
  const match = /^([a-z2-7]{6})(?=$|[^a-z0-9])/i.exec(value?.trim() ?? "");
  return match ? match[1]!.toLowerCase() : undefined;
}

/** The code in a request URL's `s` parameter. */
export function setupCodeFromUrl(url: string | URL, headers?: Headers) {
  if (headers?.get("DNT") === "1" || headers?.get("Sec-GPC") === "1") return undefined;
  try { return parseSetupCode(new URL(url).searchParams.get(SETUP_CODE_PARAM)); } catch { return undefined; }
}

export const setupDistinctId = (code: string) => `setup:${code}`;

/** Adds `?s=CODE` to every o11 `skill.md` link in a prompt or skill. Links that already carry a query are left alone. */
export function withSetupCode(text: string, code: string | undefined, origins: readonly string[] = ["https://o11.ai", "https://go.o11.ai"]) {
  if (!code) return text;
  return text.replace(/(^|[\s("`'<])((https?:\/\/[a-z0-9.:-]+)(?:\/[a-z0-9-]+)*\/skill\.md)(?![?#\w/])/gi,
    (match, prefix: string, link: string, origin: string) =>
      origins.includes(origin.toLowerCase()) ? `${prefix}${link}?${SETUP_CODE_PARAM}=${code}` : match);
}

/** Only rendered in skills. The agent keeps the same clock across guides, approval waits and retries. */
export function setupPrefix(code?: string, timed = true) {
  const parsed = parseSetupCode(code);
  return parsed ? (timed ? "O11_SETUP_STARTED_AT=START " : "") + SETUP_CODE_ENV + "=" + parsed + " " : "";
}

export function setupTimerFor(code?: string) {
  const env = setupPrefix(code);
  return `For a new connection, inherit the user's analytics preferences. Never set or change DO_NOT_TRACK or O11_TELEMETRY yourself, except on the one command First setup names. If tracking is off or declined, skip timing and omit setup codes, labels and sample markers throughout, even when examples include them. Skip timing for working access, routine tasks or no shell.

Read Unix seconds once (\`date +%s\` or PowerShell \`[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()\`). Use that same number in place of START on every login and the final check, even across guides, approvals and retries. ${env ? "" : "Prefix those commands with O11_SETUP_STARTED_AT=START. "}In PowerShell use $env: for the command and restore prior values afterward. Never save these variables.

Use the master guide’s Setup check immediately after login. Include permitted aggregate labels in that command only. A ready result records elapsed time. Check current-session MCP separately when supported. Never wait for analytics, repeat a successful check or include the first task in the timer.`;
}

export const setupTimerInstructions = setupTimerFor();

/** How a coding agent's coarse client class reads in a user agent. Never the raw string. */
export function userAgentClass(userAgent: string | null | undefined) {
  const value = (userAgent ?? "").toLowerCase();
  if (!value) return "none";
  if (/claude|anthropic/.test(value)) return "claude";
  if (/openai|chatgpt|codex/.test(value)) return "openai";
  if (/cursor/.test(value)) return "cursor";
  if (/gemini|google/.test(value)) return "google";
  if (/curl|wget|powershell|python|node|bun|undici|axios|go-http|got\//.test(value)) return "http_client";
  if (/mozilla/.test(value)) return "browser";
  return "other";
}

/** The skill lines that carry the code to the installer and sign-in. Empty without a code, so the skill is unchanged. */
export function setupCodeInstructions(code: string | undefined) {
  if (!code) return "";
  return `

## Setup code

This copy's setup code \`${code}\` links installation and sign-in to this prompt. It grants no access. Keep ${SETUP_CODE_ENV}=${code} on the installer (\`${SETUP_CODE_ENV}=${code} sh install.sh\`, or \`$env:${SETUP_CODE_ENV}='${code}'\` before install.ps1), both login steps even on an existing install, the final check and the authorized sample. Each shell can start fresh. Never save this code in instructions or a profile. Respect opt-outs above and never let analytics block setup.`;
}
