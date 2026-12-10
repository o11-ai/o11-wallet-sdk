/**
 * The exact Claude Code and Codex release files o11 installs on sandboxes, with the SHA-256 each vendor publishes for
 * them. Versioned release files never change once published, unlike the vendors' install.sh, which they edit in place
 * (OpenAI's https://chatgpt.com/codex/install.sh changed under its pin in late November 2026, and every sandbox setup
 * that installed Codex failed from then on). The wallet's agent setup and the CLI's sandbox prepare both install from
 * here, with the same steps (pinnedAgentInstallSteps), so a sandbox never takes these two from an unpinned installer.
 *
 * Where the checksums come from (re-read them from these files when moving a pin):
 * - Claude Code: https://downloads.claude.ai/claude-code-releases/<version>/manifest.json, `platforms.<platform>.checksum`.
 *   The binary is .../<version>/<platform>/claude; `claude install <version>` puts it at ~/.local/bin/claude.
 * - Codex: https://releases.openai.com/codex/releases/<version>/codex-package_SHA256SUMS (the same assets and digests are
 *   on https://github.com/openai/codex/releases/tag/rust-v<version>). The package unpacks to bin/codex plus the
 *   codex-resources and codex-path folders it needs, laid out as install.sh does under ~/.codex/packages/standalone.
 * Pin general releases only: Claude Code's npm `latest` (not `next`), Codex's GitHub release that is not a prerelease.
 *
 * The wallet's scheduled `agent-installer-pins` job re-reads both published lists once a day and emails the wallet
 * operators when a pinned file or checksum no longer matches. After changing a pin, rebuild the ostack E2B template so
 * its preinstalled copies match again.
 */
export const agentReleasePins = {
  checkedAt: "2026-12-10",
  claude: {
    version: "2.1.341",
    manifest: "https://downloads.claude.ai/claude-code-releases/2.1.341/manifest.json",
    file: (platform: string) => `https://downloads.claude.ai/claude-code-releases/2.1.341/${platform}/claude`,
    sha256: {
      "linux-x64": "7ed575937424744e244f16560d71438c1f4e77f3d1487b24d153d2750eb4baaa",
      "linux-arm64": "b406fb810df10643416b6699bcab0c64a4bb6c7a766b5c09a591ae0f7d3f6b91",
      "linux-x64-musl": "bd00dbb28f91edc146c12fd09b42ec88b6349acabd66c84af3716574504ddc34",
      "linux-arm64-musl": "56adde4a2258329a7bc9693e44075277d64236a6c5becf6202adc5cd51728494",
    },
  },
  codex: {
    version: "0.176.0",
    manifest: "https://releases.openai.com/codex/releases/0.176.0/codex-package_SHA256SUMS",
    file: (target: string) => `https://releases.openai.com/codex/releases/0.176.0/codex-package-${target}.tar.gz`,
    mirror: (target: string) => `https://github.com/openai/codex/releases/download/rust-v0.176.0/codex-package-${target}.tar.gz`,
    sha256: {
      "x86_64-unknown-linux-musl": "e8f305734e438d802d01acf23e05583025c0469b83816fb7012a26fb2bf83c1e",
      "aarch64-unknown-linux-musl": "82936ea0fba969859d5e8f44573317f893891aa11d6ee7334116400d4f9b3807",
    },
  },
} as const;

export type PinnedAgent = "claude" | "codex";
/** What `<agent> --version` prints for the pinned release. */
export const pinnedVersionLine = {
  claude: `${agentReleasePins.claude.version} (Claude Code)`,
  codex: `codex-cli ${agentReleasePins.codex.version}`,
} as const satisfies Record<PinnedAgent, string>;
/** Exit codes of the install steps: 73 installer or unpack failed, 74 wrong version after install, 75 download failed, 76 checksum mismatch. */
export const pinnedInstallExit = { installerFailed: 73, versionMismatch: 74, downloadFailed: 75, checksumMismatch: 76, unsupportedPlatform: 71 } as const;

const shellLiteral = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const download = "curl -fsSL --proto '=https' --tlsv1.2 --retry 3 --connect-timeout 20 --max-time 900";
const fail = (code: number, reason: string) => `{ printf '%s\\n' "${reason}" >&2; exit ${code}; }`;
const checksum = (agent: PinnedAgent, file: string) =>
  `printf '%s  %s\\n' "$o11_sum" "${file}" | sha256sum -c - >/dev/null 2>&1 || ${fail(pinnedInstallExit.checksumMismatch, `o11_agent_checksum_mismatch:${agent}`)}`;

/** Claude Code's native build for this machine, checked against the pinned checksum, then `claude install <version>`. */
function claudeSteps() {
  const pin = agentReleasePins.claude, [prefix] = pin.file("PLATFORM").split("PLATFORM"), line = shellLiteral(pinnedVersionLine.claude);
  return [
    "case \"$(uname -m)\" in x86_64|amd64) o11_arch=x64 ;; *) o11_arch=arm64 ;; esac",
    "o11_platform=\"linux-$o11_arch\"",
    "if [ -f /lib/libc.musl-x86_64.so.1 ] || [ -f /lib/libc.musl-aarch64.so.1 ] || { ldd /bin/ls 2>&1 || true; } | grep -q musl; then o11_platform=\"linux-$o11_arch-musl\"; fi",
    `case "$o11_platform" in ${Object.entries(pin.sha256).map(([platform, sum]) => `${platform}) o11_sum=${shellLiteral(sum)} ;;`).join(" ")} *) ${fail(pinnedInstallExit.unsupportedPlatform, "o11_agent_unsupported_platform:claude")} ;; esac`,
    `if [ "$("$HOME/.local/bin/claude" --version 2>/dev/null || true)" != ${line} ]; then`,
    `${download} ${shellLiteral(prefix!)}"$o11_platform"/claude -o "$o11_bootstrap_tmp/claude" || ${fail(pinnedInstallExit.downloadFailed, "o11_agent_download_failed:claude")}`,
    checksum("claude", "$o11_bootstrap_tmp/claude"),
    "chmod 700 \"$o11_bootstrap_tmp/claude\"", "unset DISABLE_UPDATES",
    `( cd "$o11_bootstrap_tmp" && DISABLE_AUTOUPDATER=1 "$o11_bootstrap_tmp/claude" install ${shellLiteral(pin.version)} >/dev/null ) || { o11_code=$?; printf '%s\\n' "o11_agent_installer_failed:claude:$o11_code" >&2; exit ${pinnedInstallExit.installerFailed}; }`,
    "fi",
    "o11_reported=\"$(\"$HOME/.local/bin/claude\" --version 2>/dev/null || true)\"",
    `test "$o11_reported" = ${line} || { printf '%s\\n' "o11_agent_version_mismatch:claude:$o11_reported" >&2; exit ${pinnedInstallExit.versionMismatch}; }`,
  ];
}
/** The Codex package for this machine, checked against the pinned checksum, unpacked where install.sh puts it. */
function codexSteps() {
  const pin = agentReleasePins.codex, version = pin.version, targets = Object.entries(pin.sha256), line = shellLiteral(pinnedVersionLine.codex);
  const [primary] = pin.file("TARGET").split("TARGET"), [mirror] = pin.mirror("TARGET").split("TARGET");
  const url = (base: string) => `${shellLiteral(base)}"$o11_target".tar.gz`;
  return [
    `case "$(uname -m)" in x86_64|amd64) o11_target=${targets[0]![0]}; o11_sum=${shellLiteral(targets[0]![1])} ;; *) o11_target=${targets[1]![0]}; o11_sum=${shellLiteral(targets[1]![1])} ;; esac`,
    "o11_root=\"$HOME/.codex/packages/standalone\"", `o11_release="$o11_root/releases/${version}-$o11_target"`,
    `if [ "$("$HOME/.local/bin/codex" --version 2>/dev/null || true)" != ${line} ]; then`,
    `${download} ${url(primary!)} -o "$o11_bootstrap_tmp/codex.tar.gz" || ${download} ${url(mirror!)} -o "$o11_bootstrap_tmp/codex.tar.gz" || ${fail(pinnedInstallExit.downloadFailed, "o11_agent_download_failed:codex")}`,
    checksum("codex", "$o11_bootstrap_tmp/codex.tar.gz"),
    "mkdir -p \"$o11_root/releases\" \"$HOME/.local/bin\"", "rm -rf -- \"$o11_release.o11-staging\"", "mkdir \"$o11_release.o11-staging\"",
    `tar -xzf "$o11_bootstrap_tmp/codex.tar.gz" -C "$o11_release.o11-staging" || ${fail(pinnedInstallExit.installerFailed, "o11_agent_installer_failed:codex:unpack")}`,
    `test -x "$o11_release.o11-staging/bin/codex" || ${fail(pinnedInstallExit.installerFailed, "o11_agent_installer_failed:codex:layout")}`,
    "rm -rf -- \"$o11_release\"", "mv \"$o11_release.o11-staging\" \"$o11_release\"",
    "ln -sfn \"$o11_release\" \"$o11_root/current\"", "ln -sfn \"$o11_root/current/bin/codex\" \"$HOME/.local/bin/codex\"",
    "fi",
    "o11_reported=\"$(\"$HOME/.local/bin/codex\" --version 2>/dev/null || true)\"",
    `test "$o11_reported" = ${line} || { printf '%s\\n' "o11_agent_version_mismatch:codex:$o11_reported" >&2; exit ${pinnedInstallExit.versionMismatch}; }`,
  ];
}

/**
 * POSIX shell that installs the pinned release of one agent at ~/.local/bin/<agent>, or does nothing when that copy is
 * already the pinned version. Run it under `set -eu` with `o11_bootstrap_tmp` naming an empty scratch folder; it needs
 * curl, sha256sum, tar and gzip, and installs nothing unless the download matches the pinned checksum.
 */
export function pinnedAgentInstallSteps(agent: PinnedAgent): string[] {
  return agent === "claude" ? claudeSteps() : codexSteps();
}
