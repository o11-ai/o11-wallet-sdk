/**
 * The oldest o11 CLI this wallet serves: the API refuses an older CLI with update steps. The CLI names itself in
 * `cliVersionHeader` on every request; a client without the header is not a CLI. Raise it only after the newer CLI is
 * published where `o11 update` reads it, or the CLIs it refuses have nothing to update to.
 */
export const minimumCliVersion = "0.1.33";
/**
 * The oldest CLI the setup skill accepts: 0.1.142 reads `about` and `skill` in the setup message, which older ones
 * refuse. Not an API gate: the skill tells the agent to update an older CLI, so publish that CLI before the skill.
 */
export const skillMinimumCliVersion = "0.1.142";
/** The Ostack skills need `providers`, `first` and `call --hit`, added in 0.1.64. */
export const ostackMinimumCliVersion = "0.1.64";
export const cliVersionHeader = "x-o11-cli-version";

/** Optional, single-command task summary. Keep the same constraints at both ends of the wire. */
export const INTENT_HEADER = "x-o11-intent";
export const INTENT_MAX_LENGTH = 160;
export function isTaskSummary(value: string) {
  return value.length > 0 && value.length <= INTENT_MAX_LENGTH && /\p{L}/u.test(value)
    && /^[\p{L}\p{M}\p{N} ,&’'()–—-]+[.?!]?$/u.test(value)
    && !/\d{6}|[a-zA-Z0-9]{32,}|\b(?:bearer|password|secret|token|api[ -]?key)\b/i.test(value);
}

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
/** True when `version` is a valid release older than the minimum; anything unparsable is left to the caller's other checks. */
export function cliTooOld(version: string | undefined | null, minimum = minimumCliVersion) {
  if (!version || !semver.test(version)) return false;
  const left = version.split(".").map(Number), right = minimum.split(".").map(Number);
  for (let index = 0; index < 3; index++) if (left[index] !== right[index]) return left[index]! < right[index]!;
  return false;
}

export function cliUpdateSteps(version: string, origin: string) {
  return `This o11 CLI (${version}) is older than this wallet supports (${minimumCliVersion} or newer). Run \`o11 update\`. `
    + `If that fails, reinstall: download ${origin}/downloads/install.sh (install.ps1 on Windows), check it against ${origin}/downloads/checksums.json, `
    + `and run it with O11_WALLET_ORIGIN=${origin}. Nothing was sent or charged.`;
}
