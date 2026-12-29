import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { posix } from 'node:path';
// The public repository runs an exact copy of this file. Import only Node modules and files that export.ts also publishes.
import { assertPublicText } from './public-artifacts';
import { ostackContentFiles } from './ostack-content-files';

export const packageName = '@o11/sdk';
export const contractFiles = ['sandboxes', 'index', 'money', 'accounts', 'team', 'selling', 'seller-domain', 'seller-domain-mark', 'billing', 'billing-details', 'receipts', 'review-reminder', 'resource-plan', 'public-api', 'cli-version', 'cli-sign-in', 'card-access', 'agent-permissions', 'card-blocks', 'agent-release-pins',
  'execution-account', 'provider-authorization', 'supplier-capacity', 'supplier-price-reference', 'published-tariff', 'published-input', 'purchases', 'listings', 'product-search', 'agent-guidance', 'reports', 'report-facts', 'report-hint', 'report-values',
  'invocation-lifecycle', 'invocation-run', 'result-outcome', 'result-delivery', 'tool-replacement', 'call-first', 'json-path', 'record-output-contracts', 'email-confidence', 'health', 'decision-evidence', 'setup-code', 'install-consent', 'setup-sample', 'setup-reply', 'setup-example', 'onboarding', 'playbooks', 'ostack-videos', 'audio-seconds', 'kit-objects', 'kit-standard', 'kits', 'kit-actions', 'settings', 'avatars', 'top-up-limits'] as const;
export const sdkSourceFiles = ['cli-sandbox', 'cli-sandbox-command', 'cli-sandbox-telemetry', 'sandbox-sign-in-first', 'cli-sandbox-tar-safety', 'cli-sandbox-terminal', 'client-sandbox-download', 'sandbox-login-transfer', 'sandbox-login-proxy', 'ai-login-capture', 'cli-ai-login', 'device-link', 'login-links', 'sandbox-login-agent', 'sandbox-login-approval', 'sandbox-login-claude', 'sandbox-login-codex', 'sandbox-login-agent-cli', 'sandbox-login-cursor', 'sandbox-login-gemini', 'sandbox-login-opencode', 'sandbox-login-copilot', 'sandbox-login-amp', 'sandbox-login-goose', 'cli-sandbox-preview', 'cli-sandbox-forward', 'cli-sandbox-forward-refusal', 'cli-sandbox-ssh', 'cli-sandbox-ssh-keys', 'cli-sandbox-ssh-config', 'cli-sandbox-ssh-setup', 'cli-sandbox-ssh-proxy', 'cli-sandbox-snapshot-download', 'cli-sandbox-copy', 'cli-sandbox-run', 'sandbox-screen', 'sandbox-recovery', 'sandbox-kits', 'cli-sandbox-usage', 'cli-sandbox-providers', 'cli-sandbox-watch', 'sandbox-execution', 'sandbox-wallet-login', 'client', 'cli', 'cli-help', 'cli-inspect', 'cli-call', 'cli-wallet', 'cli-topup', 'topup-wait', 'cli-keys', 'cli-execution', 'cli-invocation', 'cli-result-file', 'cli-report', 'cli-report-store', 'cli-report-errors', 'cli-report-diagnosis', 'cli-report-pending', 'cli-report-signed-out', 'cli-report-hint', 'cli-report-arguments', 'cli-report-telemetry', 'cli-topup-telemetry', 'cli-resources', 'cli-search', 'invocation-wait', 'call-stream', 'call-streamed', 'client-errors', 'config', 'browser-login', 'access-tokens', 'token-provider', 'mcp', 'login-lock', 'login-terminal', 'email-login', 'email-code-login', 'mcp-login', 'cli-funding-links', 'setup', 'setup-arguments', 'setup-lookup', 'setup-summary', 'private-file', 'setup-finish', 'setup-context', 'setup-host', 'setup-key', 'cli-update', 'cli-auto-update', 'cli-ostack', 'cli-kit-actions', 'cli-kit-show', 'cli-command-names', 'cli-settings', 'cli-batch', 'cli-batch-rows', 'cli-install', 'cli-telemetry', 'cli-telemetry-context', 'cli-telemetry-events', 'cli-telemetry-spool', 'agent-host', 'default-instructions', 'login-errors', 'login-failure-details', 'sandbox-prepare', 'cli-sandbox-prepare', 'cli-sandbox-stdin', 'cli-sandbox-file-output', 'cli-sandbox-create-host', 'cli-sandbox-sizes',
  'cli-avatar', 'avatar-arguments', 'avatar-clone', 'avatar-steps', 'avatar-upload', 'avatar-audio', 'avatar-captions', 'avatar-heygen', 'avatar-runway', 'avatar-openrouter', 'cli-rate', 'cli-review', 'cli-card-blocks', 'cli-run-status', 'call-first', 'cli-first', 'cli-hit', 'raised-price', 'cli-providers', 'cli-purchases', 'cli-team', 'cli-selling', 'cli-billing', 'browser-only', 'cli-items', 'dry-run', 'network-error'] as const;
/** ostack ships inside the CLI. Its sources and bundled markdown are mirrored under src/ostack/ at their package paths. */
export const ostackSourceFiles = [
  'src/cli', 'src/commands/customize', 'src/commands/doctor', 'src/commands/files', 'src/commands/schedule-cron', 'src/lib/sandbox-setup', 'src/lib/sandbox-setup-cli', 'src/lib/sandbox-setup-browser', 'src/lib/sandbox-o11-login', 'src/lib/sandbox-ai-login', 'src/lib/ai-login-output', 'src/lib/sandbox-status', 'src/lib/headless-agent', 'src/lib/command-registry', 'src/lib/command-registry-core', 'src/lib/command-registry-playbooks', 'src/lib/needs', 'src/commands/run',
  'src/commands/schedule', 'src/commands/setup', 'src/commands/setup-import', 'src/commands/skills',
  'src/commands/workspace', 'src/core', 'src/index', 'src/lib/access', 'src/lib/args', 'src/lib/codex-effort', 'src/lib/content', 'src/lib/csv', 'src/lib/errors',
  'src/lib/layers', 'src/lib/mcp-guide', 'src/lib/o11-path', 'src/lib/output', 'src/lib/paths', 'src/lib/playbooks', 'src/lib/remote',
  'src/lib/schedule', 'src/lib/setup-progress', 'src/lib/skill-catalog', 'src/lib/state', 'src/lib/steps', 'src/lib/team-context', 'src/lib/kit-sync', 'src/lib/skill-integrity', 'src/lib/kit-tree', 'src/lib/kit-skills',
  'src/lib/team-view', 'src/lib/time', 'src/lib/version', 'src/lib/workflow-schedules', 'src/lib/workspace',
  'src/playbooks/gtm/audience-settings', 'src/playbooks/gtm/audiences-command', 'src/playbooks/gtm/homepage-check',
  'src/playbooks/gtm/index', 'src/playbooks/gtm/ledger-command', 'src/playbooks/gtm/settings',
  'src/playbooks/gtm/tam-command', 'src/playbooks/index', 'src/playbooks/launch-videos/download',
  'src/playbooks/launch-videos/index', 'src/playbooks/launch-videos/starters', 'src/playbooks/launch-videos/library',
  'src/playbooks/launch-videos/links', 'src/playbooks/launch-videos/media', 'src/playbooks/launch-videos/trending', 'src/playbooks/launch-videos/videos', 'src/playbooks/settings-views', 'src/playbooks/types', 'content/index', 'content/starters', 'content/markdown.d'
] as const;
export { ostackContentFiles };
/** Data files ostack's sources import, such as the launch-videos film library. */
export const ostackDataFiles = ['content/playbooks/launch-videos/library.json'] as const;
export const ostackFiles = [...ostackSourceFiles.map(name => `src/ostack/${name}.ts`), ...[...ostackContentFiles, ...ostackDataFiles].map(path => `src/ostack/${path}`)];
export const reviewedFiles = ['client.js', 'cli.js', 'wallet-cli.js', 'package.json', 'LICENSE', 'README.md', 'CHANGELOG.md',
  ...sdkSourceFiles.map(name => `src/${name}.ts`),
  ...contractFiles.map(name => `src/contracts/${name}.ts`),
  ...ostackFiles];
const sha256 = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex');
export const integrity = (value: Uint8Array) => `sha512-${createHash('sha512').update(value).digest('base64')}`;
export function standaloneSource(source: string) {
  return source
    .replace(/(["'])@o11\/tool-contracts(?:\/([a-z-]+))?\1/g, (_match: string, quote: string, contract: string | undefined) => `${quote}./contracts/${contract ?? 'index'}${quote}`)
    .replace(/(["'])@o11\/ostack\1/g, (_match: string, quote: string) => `${quote}./ostack/src/index${quote}`)
    .replace(/((?:from\s*|import\s*\(\s*|import\s*)["'])(\.\.?\/[^"']+)(["'])/g, (_match: string, prefix: string, specifier: string, suffix: string) => {
      const extension = posix.extname(specifier);
      return `${prefix}${extension === '.ts' ? specifier.slice(0, -3) + '.js' : extension ? specifier : specifier + '.js'}${suffix}`;
    });
}
export function inspectSourceImports(files: Map<string, Uint8Array>) {
  for (const [path, content] of files) {
    if (!path.startsWith('src/') || !path.endsWith('.ts')) continue;
    const source = Buffer.from(content).toString('utf8');
    for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)["']([^"']+)["']/g)) {
      const specifier = match[1]!;
      if (specifier.startsWith('@o11/') || specifier.startsWith('workspace:')) throw new Error(`Unresolved wallet workspace import: ${path}: ${specifier}`);
      if (!specifier.startsWith('.')) continue;
      if (!posix.extname(specifier)) throw new Error(`Wallet source requires an explicit module extension: ${path}: ${specifier}`);
      const target = posix.normalize(posix.join(posix.dirname(path), specifier));
      const candidates = target.endsWith('.js') ? [target, target.slice(0, -3) + '.ts'] : [target];
      if (!candidates.some(candidate => files.has(candidate)))
        throw new Error(`Missing wallet source dependency: ${path}: ${specifier}`);
    }
  }
}
/** Reads an npm package archive. Every file must be on the allowlist, public, and there exactly once. */
export function readArchive(bytes: Uint8Array, expectedFiles: readonly string[]) {
  const tar = gunzipSync(bytes, { maxOutputLength: 16 * 1024 * 1024 });
  const files = new Map<string, Buffer>();
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) {
      if (!tar.subarray(offset).every(byte => byte === 0)) throw new Error('Unexpected archive tail.');
      break;
    }
    const field = (start: number, end: number) => header.subarray(start, end).toString().replace(/\0.*$/, '');
    // Paths over 100 bytes keep their leading directories in the ustar prefix field.
    const prefix = field(345, 500), name = field(0, 100), rawSize = field(124, 136).trim();
    const path = prefix ? `${prefix}/${name}` : name;
    const size = /^[0-7]+$/.test(rawSize) ? parseInt(rawSize, 8) : NaN;
    if ((prefix && field(257, 263) !== 'ustar') || !Number.isSafeInteger(size) || size < 0 || offset + 512 + size > tar.length
      || ![0, 48].includes(header[156] ?? -1) || !path.startsWith('package/')) throw new Error('Unsafe wallet package entry.');
    const relative = path.slice(8);
    if (!expectedFiles.includes(relative) || files.has(relative)) throw new Error(`Unreviewed wallet file: ${relative}`);
    const content = tar.subarray(offset + 512, offset + 512 + size);
    assertPublicText(content.toString('utf8'), relative);
    files.set(relative, content);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  if (expectedFiles.some(path => !files.has(path))) throw new Error('Incomplete wallet archive.');
  return files;
}
/** What npm must serve: each file's path and SHA-256. Archive timestamps and order don't count. */
export const archiveDigest = (files: Map<string, Uint8Array>) =>
  sha256(JSON.stringify([...files].sort(([a], [b]) => a.localeCompare(b)).map(([path, content]) => [path, sha256(content)])));
export function inspectArchive(bytes: Uint8Array, version: string, expectedFiles: readonly string[] = reviewedFiles) {
  const files = readArchive(bytes, expectedFiles);
  inspectSourceImports(files);
  const manifest = JSON.parse(files.get('package.json')!.toString()) as {
    name?: string; version?: string; private?: boolean; bin?: Record<string, string>; dependencies?: Record<string, string>;
  };
  if (manifest.name !== packageName || manifest.version !== version || manifest.private === true
    || manifest.bin?.o11 !== './cli.js' || Object.keys(manifest.bin ?? {}).length !== 1 || manifest.dependencies?.zod !== '4.6.6'
    || Object.values(manifest.dependencies).some(value => value.startsWith('workspace:'))) throw new Error('Wallet package identity mismatch.');
  return { files, digest: archiveDigest(files) };
}
