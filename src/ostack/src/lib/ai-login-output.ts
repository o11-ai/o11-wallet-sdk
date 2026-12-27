/**
 * What the agents' own sign-in commands print (`claude setup-token`, `codex login --device-auth`), read as text: the
 * link and code to show the person, and Claude's one-year token. Shared by `o11 login claude|codex` on a computer and
 * the wallet's browser sign-in. Pure: no node: or Bun imports.
 */
export type AiLoginLink = { url: string; code?: string };
export type SetupTokenLogin = { accessToken: string; expiresAt: string; scopes: string[] };

const YEAR = 365 * 86_400_000;

/** Terminal output as plain text: cursor moves become spaces, other escapes go. */
export function plainTerminalText(raw: string) {
  return raw.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[(\d*)C/g, (_m, count: string) => " ".repeat(Number(count) || 1))
    // Claude Code draws the gap between words as a jump to a column.
    .replace(/\x1b\[\d*G/g, " ")
    .replace(/\x1b\[[0-9;?<>]*[A-Za-z]/g, "");
}

/**
 * The token `claude setup-token` prints after a sign-in, as a login to save: no refresh token, one year (or the
 * lifetime it states), inference only. A token counts once the line after it shows, so a half-written one never does;
 * `ended` (the command exited) accepts it without that line.
 */
export function setupTokenLogin(output: string, ended = false, now = Date.now()): SetupTokenLogin | undefined {
  const plain = plainTerminalText(output);
  const token = /(sk-ant-oat01-[A-Za-z0-9_-]{60,})\s+Store\s+this\s+token/.exec(plain)?.[1]
    ?? (ended ? /sk-ant-oat01-[A-Za-z0-9_-]{60,}(?![A-Za-z0-9_-])/.exec(plain)?.[0] : undefined);
  if (!token) return undefined;
  const valid = /valid\s+for\s+(\d+)\s*(years?|y\b|days?|d\b)/i.exec(plain);
  const lifetime = !valid ? YEAR : /^y/i.test(valid[2]!) ? Number(valid[1]) * YEAR : Number(valid[1]) * 86_400_000;
  return { accessToken: token, expiresAt: new Date(now + (lifetime > 0 ? lifetime : YEAR)).toISOString(), scopes: ["user:inference"] };
}

/** The link to show: Claude's paste-code page (any browser), or Codex's device page and its code. */
export function loginLink(provider: "claude" | "codex", output: string): AiLoginLink | undefined {
  const plain = plainTerminalText(output);
  if (provider === "claude") { const url = /https:\/\/\S+\/oauth\/authorize\?\S+/.exec(plain)?.[0]; return url ? { url } : undefined; }
  const link = /https:\/\/auth\.openai\.com\/\S+/.exec(plain);
  // The code comes after the link; earlier lines can hold a path that looks like one.
  const code = link ? /\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/.exec(plain.slice(link.index + link[0].length))?.[0] : undefined;
  return link && code ? { url: link[0], code } : undefined;
}
