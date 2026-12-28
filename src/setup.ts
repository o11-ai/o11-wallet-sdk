import type { SetupObservation } from './contracts/setup-sample.js';
import { claimProblems, doubtfulClaims, kitProblems, omittedResult, priceNotes, reachCounts, replyRule, resultRows, runNotes, setupReply, type SetupMessage } from './contracts/setup-reply.js';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { ToolClient } from './client.js';
import type { LookupOwner } from './setup-lookup.js';
import { productionWalletOrigin } from './access-tokens.js';
import { credentialDirectory, setupFiles } from './config.js';
import { freeLookupStep, lookupStep, noGiftStep, noLookupStep, pendingLookupStep, setupMessageStep } from './setup-arguments.js';

/** A clean install can explain its next step without starting a login or choosing a different profile. */
export function signedOutSetup(cli: string, profile?: string, cardId?: string, verifyMcp = false) {
  const verifyCommand = `${cli} setup${verifyMcp ? ' --verify-mcp' : ''}${cardId ? ' --card ' + cardId : ''}`;
  const status = { schemaVersion: 1, status: 'action_required', connected: false, ready: false,
    ...(profile ? { profile } : {}), verifyCommand };
  if (!profile && (process.env.O11_TOOLS_URL || process.env.O11_API_KEY)) {
    return { ...status, nextAction: 'check_environment',
      message: `Set both O11_TOOLS_URL and O11_API_KEY, or unset both. Then run ${verifyCommand}.` };
  }
  const login = `${cli} login --server ${productionWalletOrigin}`;
  const nextCommand = `${login} --email EMAIL`;
  const codeCommand = `${login} --code-stdin`;
  const keyCommand = `${login} --key-stdin`;
  return { ...status, nextAction: 'sign_in', nextCommand, codeCommand, keyCommand,
    message: `Sign in to o11. Replace EMAIL with your address. If you use another wallet, use its origin in every login command.\n` +
      `${nextCommand}\nPass the six-digit code on stdin to ${codeCommand}\n` +
      `If you already have a setup key, skip email and pass the key on stdin to ${keyCommand}\n` +
      `Check access with ${verifyCommand}.` };
}

export type BridgeCheck = { status: 'verified' | 'failed' | 'skipped'; message?: string };
/** Read-only checks. Host-session availability and successful provider execution need separate evidence. */
export async function setupStatus(client: Pick<ToolClient, 'doctor' | 'connectionPermissions'>, verifyBridge?: (cardId?: string) => Promise<BridgeCheck>, observation: SetupObservation = {}) {
  // Only start independent reads once cards authenticate. The bridge must check the same card as doctor.
  const checkConnection = async (cardId?: string) => {
    const permissions = await client.connectionPermissions();
    const mcpBridge: BridgeCheck = cardId && permissions.permissions.runTools && verifyBridge
      ? await verifyBridge(cardId) : { status: 'skipped' };
    return { permissions, mcpBridge };
  };
  let pending: ReturnType<typeof checkConnection> | undefined;
  const cli = await client.doctor(observation, cardId => {
    pending = checkConnection(cardId);
    // Observe early rejections while doctor runs. Await the original promise below to propagate the error.
    void pending.catch(() => {});
  });
  const { permissions, mcpBridge } = await (pending ?? checkConnection('cardId' in cli ? cli.cardId : undefined));
  const cliReady = 'ready' in cli && cli.ready === true && permissions.permissions.runTools;
  const blocked = !permissions.permissions.runTools || ('ready' in cli && cli.ready === false && (!('readinessKnown' in cli) || cli.readinessKnown !== false)) || 'chooseCard' in cli;
  // The status names everything this run verified: a requested bridge check that failed is not a ready setup.
  const status = blocked ? 'action_required' : !cliReady ? 'verification_incomplete'
    : mcpBridge.status === 'failed' ? 'mcp_bridge_failed' : mcpBridge.status === 'verified' ? 'cli_and_mcp_bridge_ready' : 'cli_ready';
  const ready = status === 'cli_ready' || status === 'cli_and_mcp_bridge_ready';
  return {
    schemaVersion: 1 as const, status, ready,
    checks: { cli, permissions, mcpBridge,
      currentAgentMcp: { status: 'unverified' as const, reason: 'host_session_check_required' as const,
        message: 'If using MCP, call a read-only wallet tool in the current agent session. CLI access is already checked separately.' },
      firstTask: { status: 'not_started' as const } },
    nextAction: !permissions.permissions.runTools ? 'review_connection_permissions' : blocked ? ('chooseCard' in cli ? 'choose_card' : 'review_wallet_controls')
      : !cliReady ? 'verify_cli_readiness' : status === 'mcp_bridge_failed' ? 'repair_mcp_bridge' : 'choose_task',
    ...(ready ? { nextStep: 'balance' in cli && cli.balance?.signupCredit?.granted === false ? noGiftStep : lookupStep } : {}),
  };
}

type SetupChecks = Awaited<ReturnType<typeof setupStatus>>;
/** What the welcome message says about the setup itself. */
const passedCheck = z.object({ origin: z.string(), profile: z.string().optional(), cardId: z.string().optional(), at: z.number(), status: z.string(), mcp: z.boolean(), registered: z.boolean().optional(), gift: z.boolean(), noGift: z.string().optional(), kits: z.array(z.string()).optional(), tries: z.number(), asked: z.array(z.number()).optional(), saved: z.number().optional() });
export type PassedCheck = z.infer<typeof passedCheck>;
const checkPath = () => join(credentialDirectory(), setupFiles[0]);
const checkFresh = 60 * 60_000, attempts = 3;

const kitList = z.object({ kits: z.array(z.object({ title: z.string(), summary: z.string(), verified: z.boolean() })) });
export type SetupKit = { name: string; does: string };
/** The verified kits the wallet offers today, read beside the other checks. Setup works without them. */
export async function setupKits(profile: string | undefined): Promise<SetupKit[] | undefined> {
  try {
    const { walletRequester } = await import('./cli-ostack.js');
    const { kits } = kitList.parse(await walletRequester(profile).request('GET', '/v1/kit-actions/list'));
    return kits.filter(kit => kit.verified).map(kit => ({ name: kit.title, does: kit.summary }));
  } catch { return; }
}

/** Keeps a check that found working access, so the welcome message never waits on the wallet or repeats the check. */
export async function rememberCheck(origin: string, profile: string | undefined, { status, checks: { cli, mcpBridge } }: SetupChecks, kits: SetupKit[] | undefined, registered = false) {
  if (!('ready' in cli) || !cli.ready) return;
  // Checking again doesn't start the count of rewrites again, or a message with a problem would never print while MCP needs repair.
  const earlier = await recentCheck(origin, profile, false);
  const credit = 'balance' in cli ? cli.balance?.signupCredit : undefined;
  const check: PassedCheck = { origin, ...(profile ? { profile } : {}), ...('cardId' in cli && cli.cardId ? { cardId: cli.cardId } : {}), at: Date.now(), status, mcp: mcpBridge.status === 'verified', registered: registered || !!earlier?.registered, tries: earlier?.tries ?? 0,
    gift: credit?.granted === true && credit.amountMicros === '1000000', ...(credit?.granted === false ? { noGift: credit.message } : {}), ...(kits ? { kits: kits.map(kit => kit.name) } : {}) };
  await saveCheck(check);
  return check;
}
async function saveCheck(check: PassedCheck) {
  await mkdir(credentialDirectory(), { recursive: true, mode: 0o700 });
  await writeFile(checkPath(), JSON.stringify(check), { mode: 0o600 });
}
/**
 * The message is written inside the agent's sandbox, which may only allow writing to the temporary folder. The count of
 * rewrites goes there then, with the time of the lookup it described. It holds numbers only, and a new file replaces it so a planted link is never followed.
 */
const progress = z.object({ at: z.number(), tries: z.number(), asked: z.array(z.number()).optional(), sent: z.number().optional(), saved: z.number().optional() });
const progressPath = () => join(tmpdir(), `o11-setup-${process.getuid?.() ?? 0}.json`);
const readProgress = async () => progress.safeParse(await readFile(progressPath(), 'utf8').then(JSON.parse).catch(() => undefined)).data;
/** Says whether the count could be kept anywhere. */
async function saveProgress(passed: PassedCheck, sent?: number) {
  const check = { ...passed, saved: Date.now() };
  if (await saveCheck(check).then(() => true, () => false)) return true;
  const file = `${progressPath()}.${crypto.randomUUID()}`;
  return writeFile(file, JSON.stringify({ at: check.at, tries: check.tries, asked: check.asked, sent, saved: check.saved }), { mode: 0o600, flag: 'wx' })
    .then(() => rename(file, progressPath())).then(() => true, () => false);
}
/** A question is remembered by its wording, so a rewrite that raises a new one is asked about that too. */
const mark = (question: string) => createHash('sha256').update(question).digest().readUInt32BE(0);
/** A finished lookup whose message was never printed: the one thing left to do, whatever else the agent runs. */
export async function unsentMessage(owner: LookupOwner) {
  const { readLookup } = await import('./setup-lookup.js');
  const saved = await readLookup(owner), lookup = saved?.lookup;
  if (!saved || saved.sent || (await readProgress())?.sent === saved.at) return;
  if (saved.attempt && lookup?.free !== false) return { nextAction: 'write_setup_message' as const, nextStep: saved.attempt.running ? pendingLookupStep(saved.attempt.running) : noLookupStep };
  if (!lookup) return;
  return lookup.free ? { nextAction: 'continue_setup' as const, nextStep: freeLookupStep }
    : { nextAction: 'write_setup_message' as const, ...(lookup.file ? { savedList: lookup.file } : {}), nextStep: setupMessageStep };
}
export async function recentCheck(origin: string, profile: string | undefined, verifyMcp: boolean) {
  const { data } = passedCheck.safeParse(await readFile(checkPath(), 'utf8').then(JSON.parse).catch(() => undefined));
  if (!data || data.origin !== origin || data.profile !== profile || Date.now() - data.at >= checkFresh || verifyMcp && !data.mcp) return;
  // An agent may leave its sandbox between two tries, so the newer of the two counts is the one to go on from.
  const other = await readProgress();
  return other?.at === data.at && (other.saved ?? 0) >= (data.saved ?? 0) ? { ...data, tries: other.tries, asked: other.asked } : data;
}

/**
 * The finished welcome message: what the check verified, and the agent's own words about its person. A claim the lookup
 * doesn't support is returned as a problem to fix, and a result it leaves out is asked about once. After two rewrites the
 * message is printed without the claim, so a setup always ends in one. Nothing here uses the network: a slow wallet can't
 * hold the message up, and an agent's sandbox can run it without asking anyone. `printed` gets the message as it goes
 * out and the lookup it describes, for the summary a later command sends (setup-summary.ts).
 */
export async function welcomeReply(check: PassedCheck, message: SetupMessage, printed?: (message: SetupMessage, lookup?: { runId?: string; invocationId?: string }) => void) {
  const { markSent, readLookup, saveList } = await import('./setup-lookup.js');
  const saved = await readLookup(check), lookup = saved?.lookup, claims = claimProblems(message, lookup), unknownKit = kitProblems(message, check.kits);
  const running = !saved?.sent && lookup?.free !== false ? saved?.attempt?.running : undefined;
  const priced = saved?.sent ? [] : priceNotes(message, [saved?.attempt?.micros, ...lookup?.prices ?? []].filter(price => price !== undefined));
  const wrong = [...claims, ...unknownKit, ...priced], questions = saved?.sent ? [] : [
    ...(running ? [`Your lookup was still running. Run o11 status ${running} --wait 60 once to save its answer, then use it here. If it isn't done, run the same command again unchanged.`] : omittedResult(message, lookup, check.gift && !saved?.attempt)),
    ...doubtfulClaims(message, lookup), ...(priced.length ? [] : runNotes(message))], once = questions.filter(question => !check.asked?.includes(mark(question)));
  const status = { schemaVersion: 1 as const, status: check.status, ready: true };
  const last = check.tries + 1 >= attempts, open = wrong.length + once.length > 0 && !last;
  // A question that can't be remembered would be asked forever, so then only mistakes are sent back.
  const problems = await saveProgress({ ...check, asked: [...check.asked ?? [], ...once.map(mark)], tries: open ? check.tries + 1 : 0 }, open ? undefined : saved?.at) ? [...wrong, ...once] : wrong;
  if (problems.length && !last) return { ...status, nextAction: 'fix_setup_message' as const, problems, message: 'Fix every problem, then run the same command again. Nothing is charged.' };
  const { found, examples, kit, ...rest } = message;
  const sent = { ...rest, ...(claims.length ? {} : { found, examples }), ...(unknownKit.length ? {} : { kit }) };
  const shown = !claims.length && found && lookup, file = shown ? await saveList(check, examples) : undefined;
  await markSent(check).catch(() => undefined);
  const { runId, invocationId } = lookup ?? { runId: saved?.attempt?.runId, invocationId: saved?.attempt?.running };
  printed?.(sent, runId || invocationId ? { ...(runId ? { runId } : {}), ...(invocationId ? { invocationId } : {}) } : undefined);
  return { ...status, nextAction: 'send_setup_reply' as const, replyRule, setupReply: setupReply(sent, { gift: check.gift, noGift: check.noGift, ...(check.mcp ? { mcp: check.registered ? 'registered' as const : 'verified' as const } : {}), file, ...(shown ? { reach: reachCounts(lookup, examples), shownAll: resultRows(lookup!.result).length <= examples!.length } : {}) }) };
}
