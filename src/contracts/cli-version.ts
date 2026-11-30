/**
 * The oldest o11 CLI this wallet serves: the API refuses an older CLI with update steps. The CLI names itself in
 * `cliVersionHeader` on every request; a client without the header is not a CLI. Raise it only after the newer CLI is
 * published where `o11 update` reads it, or the CLIs it refuses have nothing to update to.
 */
export const minimumCliVersion = "0.1.33";
/**
 * The oldest CLI the setup skill and the Ostack skills accept: 0.1.64 added `providers`, `first` and `call --hit`,
 * which they teach. Not an API gate: the skill tells the agent to update an older CLI.
 */
export const skillMinimumCliVersion = "0.1.64";
export const ostackMinimumCliVersion = skillMinimumCliVersion;
export const cliVersionHeader = "x-o11-cli-version";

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
