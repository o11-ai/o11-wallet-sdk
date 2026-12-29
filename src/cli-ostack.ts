import { z } from 'zod';
import { OstackError, runOstack, type PlaybookRemote, type VideoRemote } from './ostack/src/index.js';
import {
  playbookFileSchema, playbookFileVersionSchema, playbookSettingsSchema, playbookSetupSchema, runEndedSchema, runStartedSchema, skillsInstalledSchema, workflowScheduleSchema,
} from './contracts/playbooks.js';
import {
  videoDetailSchema, videoListSchema, videoUploadPartSchema, videoVersionStartedSchema,
} from './contracts/ostack-videos.js';
import { DryRunStop } from './dry-run.js';
import { profileTokenProvider, readConfig } from './config.js';
import { walletOrigin } from './access-tokens.js';
import { version } from '../package.json';
import { cliVersionHeader } from './contracts/cli-version.js';
import { noteWalletResponse, taskHeaders, telemetryHeaders } from './cli-telemetry-context.js';

type Method = 'GET' | 'PUT' | 'PATCH' | 'POST' | 'DELETE';

/** GET /v1/ostack/kits: every kit the workspace added, with the team's and the member's files; binary files as signed links. */
const installedKitsSchema = z.object({
  kits: z.array(z.object({
    kit: z.string(), title: z.string(), release: z.string(), seller: z.string(), reviewed: z.boolean(), retired: z.boolean(),
    files: z.array(z.object({
      path: z.string().min(1).max(512), layer: z.enum(['kit', 'team', 'mine']), content: z.string(),
      binary: z.object({
        sha256: z.string().regex(/^[a-f0-9]{64}$/), sizeBytes: z.number().int().nonnegative(), contentType: z.string(), url: z.url(), expiresAt: z.string(),
      }).optional(),
    })),
  })),
});

/** Wallet failures become ostack's stable codes, which its skills branch on. Bodies are never echoed. */
export function failure(status: number, body: unknown): OstackError {
  const code = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : '';
  const message = typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string' ? body.message.slice(0, 300) : '';
  const reason = typeof body === 'object' && body !== null && 'reason' in body && typeof body.reason === 'string' ? body.reason : '';
  const details = code || reason ? { ...(code ? { wallet: code } : {}), ...(reason ? { reason } : {}) } : undefined;
  if (status === 401) return new OstackError('not_signed_in', 'Your wallet sign-in expired or was revoked. Run "o11 login" and try again.');
  if (status === 409) return new OstackError('file_changed', message || 'Someone changed this since you read it. Read it again, merge, and retry.', details);
  if (status === 403 && reason === 'FEATURE_NOT_AVAILABLE') return new OstackError('feature_not_available', message || 'This Ostack feature is in beta and this workspace does not have access yet.');
  if (status === 403) return new OstackError('forbidden', message || 'Your role in this workspace cannot make that change.');
  if (status === 404) return new OstackError('not_found', message || 'Not found in this workspace.');
  // Other 4xx answers (413 body too large, 422, 410) are final: retrying the same request cannot succeed.
  if (status >= 400 && status < 500 && status !== 408 && status !== 429)
    return new OstackError('invalid_input', message || `The wallet rejected the request (HTTP ${status}).`, details);
  return new OstackError('offline', `The wallet answered HTTP ${status}. Try again shortly.`);
}

/**
 * Requests to the wallet with the signed-in key. Reads the saved login lazily, so commands that never touch the team
 * (help, init, skills) work before signing in. OAuth logins refresh once on a 401, like every wallet call.
 */
export function walletRequester(profile: string | undefined, dryRun = false) {
  let config: Awaited<ReturnType<typeof readConfig>> | undefined;
  const load = async () => {
    if (config) return config;
    try {
      config = await readConfig(profile);
    } catch (error) {
      throw new OstackError('not_signed_in', `Sign in first: run "o11 login". (${error instanceof Error ? error.message : 'No saved login'})`);
    }
    return config;
  };
  // JSON bodies, or raw bytes for one part of a video upload, which gets longer to arrive.
  const request = async (method: Method, path: string, body?: unknown): Promise<unknown> => {
    if (dryRun && method !== 'GET') throw new OstackError('dry_run', 'Dry run: nothing was sent.', { ...new DryRunStop(`${method} ${path}`, body ?? {}).preview });
    const saved = await load();
    const tokens = profileTokenProvider(profile, saved);
    let token = await tokens.getAccessToken();
    const bytes = body instanceof Uint8Array;
    const target = new URL(path, walletOrigin(saved.baseUrl));
    const send = () => fetch(target, {
      method, redirect: 'error', signal: AbortSignal.timeout(bytes ? 300_000 : 20_000),
      headers: {
        Authorization: `Bearer ${token}`, [cliVersionHeader]: version, ...telemetryHeaders(), ...taskHeaders(target), ...(saved.customer ? { 'X-Customer': saved.customer } : {}),
        ...(body === undefined ? {} : { 'Content-Type': bytes ? 'application/octet-stream' : 'application/json' }),
      },
      ...(body === undefined ? {} : { body: bytes ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }),
    });
    // Only an unreachable wallet counts as offline. A login that ended or was revoked never falls back to the saved copy.
    const reach = async () => {
      try { return await send(); } catch { throw new OstackError('offline', 'The wallet could not be reached.'); }
    };
    let response = await reach();
    if (response.status === 401 && tokens.refreshAccessToken) {
      await response.body?.cancel();
      try { token = await tokens.refreshAccessToken(token); } catch (error) {
        throw new OstackError('not_signed_in', `Your wallet sign-in ended. Run "o11 login" again. (${error instanceof Error ? error.message.slice(0, 200) : 'Refresh failed'})`);
      }
      response = await reach();
    }
    noteWalletResponse(response.status, response.headers.get('X-Request-Id'));
    const parsed: unknown = await response.json().catch(() => null);
    if (!response.ok) throw failure(response.status, parsed);
    return parsed;
  };
  return { dryRun, request, origin: () => (config ? walletOrigin(config.baseUrl) : 'unknown') };
}

/** The team's setup through the signed-in wallet key (walletRequester). */
export function walletRemote(profile: string | undefined, dryRun = false): PlaybookRemote {
  const { request, origin } = walletRequester(profile, dryRun);
  return {
    cliVersion: version,
    get origin() {
      return origin();
    },
    async setup() {
      const raw = await request('GET', '/v1/ostack/setup?tree=1');
      const setup = playbookSetupSchema.parse(raw);
      // The schema defaults an absent field to an empty array. Strict installs must distinguish
      // an old wallet from an explicit revocation before changing any managed skill files.
      return Object.hasOwn(Object(raw), 'access') ? setup : { ...setup, access: undefined };
    },
    async saveFile(input) {
      return playbookFileSchema.parse(await request('PUT', '/v1/ostack/files', input));
    },
    async deleteFile(input) {
      await request('DELETE', '/v1/ostack/files', input);
    },
    async fileVersion(id) {
      return playbookFileVersionSchema.parse(await request('GET', `/v1/ostack/files/versions/${z.uuid().parse(id)}`));
    },
    async saveSettings(input) {
      return playbookSettingsSchema.parse(await request('PATCH', '/v1/ostack/settings', input));
    },
    async startRun(input) {
      return runStartedSchema.parse(await request('POST', '/v1/ostack/runs', input));
    },
    async endRun({ id, ...input }) {
      return runEndedSchema.parse(await request('POST', `/v1/ostack/runs/${z.uuid().parse(id)}/end`, input));
    },
    async saveSchedule(input) {
      return workflowScheduleSchema.parse(await request('PUT', '/v1/ostack/schedules', input));
    },
    async deleteSchedule(input) {
      await request('DELETE', '/v1/ostack/schedules', input);
    },
    async installedKits() {
      return installedKitsSchema.parse(await request('GET', '/v1/ostack/kits')).kits;
    },
    async reportInstall(input) {
      await request('POST', '/v1/ostack/installs', skillsInstalledSchema.parse(input));
    },
    videos: videoRemote(request),
  };
}

/** The workspace's videos and the three-step version upload: start, one request per part of each file, complete. */
function videoRemote(request: (method: Method, path: string, body?: unknown) => Promise<unknown>): VideoRemote {
  const id = (value: string) => z.uuid().parse(value);
  return {
    async list() {
      return videoListSchema.parse(await request('GET', '/v1/ostack/videos')).videos;
    },
    async get(videoId) {
      return videoDetailSchema.parse(await request('GET', `/v1/ostack/videos/${id(videoId)}`));
    },
    async create(input) {
      return videoDetailSchema.parse(await request('POST', '/v1/ostack/videos', input));
    },
    async update(videoId, patch) {
      return videoDetailSchema.parse(await request('PATCH', `/v1/ostack/videos/${id(videoId)}`, patch));
    },
    async archive(videoId) {
      await request('DELETE', `/v1/ostack/videos/${id(videoId)}`);
    },
    async startVersion(videoId, input) {
      return videoVersionStartedSchema.parse(await request('POST', `/v1/ostack/videos/${id(videoId)}/versions`, input));
    },
    async uploadPart(versionId, fileId, partNumber, bytes) {
      return videoUploadPartSchema.parse(await request('PUT', `/v1/ostack/videos/versions/${id(versionId)}/files/${id(fileId)}/parts/${partNumber}`, bytes));
    },
    async completeVersion(versionId, parts) {
      return z.object({ id: z.uuid(), number: z.number().int() }).parse(await request('POST', `/v1/ostack/videos/versions/${id(versionId)}/complete`, { parts }));
    },
    async abandonVersion(versionId) {
      await request('POST', `/v1/ostack/videos/versions/${id(versionId)}/abandon`);
    },
  };
}

/** Commands whose only effect is a change in the wallet, so --dry-run can show it. Others write files on this computer. */
const dryRunCommands = new Set(['files write', 'files delete', 'settings set', 'settings unset', 'setup answer', 'setup reset',
  'schedule set', 'schedule on', 'schedule off', 'launch-videos create', 'launch-videos update', 'launch-videos archive']);

/** `o11 ostack ...`: ostack's own commands, with the team's playbook setup read through this login. */
/** `onFailure` hears the stable code of a failed command (OstackError.code, or internal_error). */
export async function ostackCommand(args: string[], profile: string | undefined, onFailure?: (code: string) => void, dryRun = false): Promise<number> {
  const { isKitCommand, kitCommand, KIT_COMMAND_HELP } = await import('./cli-kit-actions.js');
  if (isKitCommand(args)) return kitCommand(args, walletRequester(profile, dryRun), onFailure);
  const { isKitShow, kitShowCommand, KIT_SHOW_HELP } = await import('./cli-kit-show.js');
  if (isKitShow(args) && !dryRun) return kitShowCommand(args, () => walletRemote(profile).installedKits!(), onFailure);
  if (dryRun && !dryRunCommands.has(args.slice(0, 2).join(' '))) {
    process.stderr.write(`${JSON.stringify({ error: { code: 'unknown_flag', message: `o11 kit ${args.slice(0, 2).join(' ')} does not take --dry-run. Nothing was changed.`, details: { commands: [...dryRunCommands] } } }, null, 2)}\n`);
    onFailure?.('unknown_flag');
    return 1;
  }
  const code = await runOstack(args, walletRemote(profile, dryRun), onFailure);
  // `o11 kit help` lists the kit commands after ostack's own.
  if (args.length === 0 || (args.length === 1 && args[0] === 'help'))
    process.stdout.write(`\nKits: find, add and publish kits (the MCP tool kit_manage runs the same actions)\n${KIT_SHOW_HELP}\n${KIT_COMMAND_HELP}\n`);
  return code;
}
