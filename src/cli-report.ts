import { z } from 'zod';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { noReportDescription as noDescription, placeholderReason } from './contracts/report-hint.js';
import { createReportSchema, type CreateReport, type ReportClient } from './contracts/reports.js';
import { credentialDirectory, readConfig, profileTokenProvider, type ToolConfig } from './config.js';
import { ToolClient, ToolClientError } from './client.js';
import { cliRecoveryCommand } from './cli-execution.js';
import type { CliUpdateCheck } from './cli-update.js';
import { AccessEndedError, NotLoggedInError } from './login-errors.js';
import { contextSchema, load, markWaiting, redact, reportDirectory, safeReport, save, type Diagnostic } from './cli-report-store.js';
import { refusesClientField, reportFailure, ReportSubmissionError, wantsCardChoice } from './cli-report-errors.js';
import { agentMcpChecks, cliRepairs, failedCheckSummary, nextSteps, repairClient, reportClient, type CardsProbe, type ClientCheck, type SignIn } from './cli-report-diagnosis.js';
import { sendWaiting } from './cli-report-pending.js';
import { sendSignedOut, signedOutOrigin } from './cli-report-signed-out.js';
import { pipedText, reportArguments, ReportInputError, simplestReport, strictIssues, strictJson, type SimpleReport } from './cli-report-arguments.js';
import { noteReportOutcome } from './cli-report-telemetry.js';

export { ReportSubmissionError } from './cli-report-errors.js';
export { reportArguments } from './cli-report-arguments.js';

/** The longest text whose redacted form still fits a report's reason. */
function fitReason(text: string) {
  let fitted = text.trim().slice(0, 4000);
  for (let over = redact(fitted).trim().length - 4000; over > 0 && fitted; over = redact(fitted).trim().length - 4000) fitted = fitted.slice(0, -over - 20);
  return fitted;
}
/** A report from words and flags. Nothing here fails: what cannot be used is left out and named in `notes`. */
async function simpleRequest(parsed: SimpleReport, readPiped: () => Promise<string>) {
  const notes = [...parsed.notes];
  let note = '';
  if (parsed.noteFile) {
    const info = await stat(parsed.noteFile).catch(() => undefined);
    if (!info?.isFile()) notes.push('ignored --note: that file could not be read');
    else if (info.size > 16_000) notes.push('ignored --note: use a file of at most 4,000 characters');
    else note = await readFile(parsed.noteFile, 'utf8').catch(() => { notes.push('ignored --note: that file could not be read'); return ''; });
  }
  // `o11 report "what went wrong" --invocation ID` is printed after a failed call, and agents run it as printed.
  const typed = (placeholderReason(parsed.reason) ? '' : parsed.reason.trim()) || await readPiped() || parsed.spare?.trim() || '';
  const whole = typed + (note.trim() ? (typed ? '\n\n' : '') + note : '');
  const reason = redact(fitReason(whole)).trim() ? fitReason(whole) : noDescription;
  if (reason !== noDescription && reason.length < whole.trim().length) notes.push('the text was cut to 4,000 characters');
  const request = sanitizedRequest({ requestId: parsed.requestId ?? crypto.randomUUID(), kind: parsed.kind, reason, invocationIds: parsed.invocationIds,
    ...(parsed.runId ? { runId: parsed.runId } : {}), ...(parsed.since ? { since: parsed.since } : {}) });
  return { request, notes, bare: reason === noDescription };
}

/** The CLI keeps each request's diagnostic file under its request ID, so it names one before sending. */
type CliReport = CreateReport & { requestId: string };
// Match server report redaction before writing any local request or diagnostic text.
function sanitizedRequest(raw: unknown): CliReport {
  const checked = createReportSchema.safeParse(raw);
  if (!checked.success) throw strictIssues(checked.error);
  const value = checked.data;
  return { ...createReportSchema.parse({ ...value, reason: redact(value.reason), ...(value.intent ? { intent: redact(value.intent) } : {}),
    toolIds: value.toolIds.map(redact), discoverQueries: value.discoverQueries.map(redact) }), requestId: value.requestId ?? crypto.randomUUID() };
}

type Options = { profile?: string; source?: 'cli' | 'mcp'; cardId?: string; runId?: string; version: string; input?: unknown; invocation?: readonly string[];
  /** The release check this command already made; the report reuses it instead of asking again. */
  cliUpdate?: CliUpdateCheck;
  /** Set when sending reports saved before sign-in: where they were saved, a shorter wait, and no further queue run. */
  root?: string; timeoutMs?: number; fromQueue?: boolean };

export async function fileReport(args: string[], options: Options) {
  const profile = options.profile ?? process.env.O11_TOOLS_PROFILE;
  let parsed = reportArguments(args);
  const directory = await reportDirectory(profile, options.root);
  let request: CliReport, saved: Diagnostic | undefined, notes: string[] = [], bare = false;
  if (parsed.mode === 'json' && parsed.inline !== undefined && !parsed.strict && options.input === undefined) {
    // One argument that starts like JSON but is not: it is the report text.
    // So is JSON without a reason, or an error body (o11's own carry `error` and `reason`), pasted as the report.
    let report = false;
    try { const value: unknown = JSON.parse(parsed.inline); report = typeof value === 'object' && value !== null && 'reason' in value && !('error' in value); } catch { /* text */ }
    if (!report) parsed = { mode: 'simple', reason: parsed.inline, kind: 'feedback', invocationIds: [], fix: false, notes: [] };
  }
  if (parsed.mode === 'retry') {
    saved = await load(join(directory, parsed.requestId + '.json'));
    if (!saved || saved.request.requestId !== parsed.requestId)
      throw new ReportInputError(`No saved report has that request ID under this profile. For a new report run ${simplestReport}`);
    request = { ...saved.request, requestId: parsed.requestId };
  } else if (parsed.mode === 'simple') {
    // The MCP bridge's stdin is its protocol stream, and it always sends the text itself.
    ({ request, notes, bare } = await simpleRequest(parsed, options.source === 'mcp' ? async () => '' : pipedText));
  } else request = sanitizedRequest(options.input ?? (parsed.mode === 'input' ? undefined
    : strictJson(parsed.inline ?? (parsed.file === '-' ? await Bun.stdin.text() : await readFile(parsed.file!, 'utf8').catch(() => {
      throw new ReportInputError(`report --input could not read that file. Without a file, run ${simplestReport}`); })))));
  let path = join(directory, request.requestId + '.json');
  saved ??= await load(path);
  if (saved && JSON.stringify(saved.request) !== JSON.stringify(request)) {
    if (parsed.mode !== 'simple') throw new ReportInputError('This request ID already has different report content; retry the saved request or use a new request ID');
    // The words changed, so this is another report: it gets its own ID instead of being refused.
    request = { ...request, requestId: crypto.randomUUID() }; path = join(directory, request.requestId + '.json'); saved = undefined;
    notes.push('ignored --request-id: it belongs to a different saved report; a new one was used');
  }
  if (saved?.context.cardId && options.cardId && saved.context.cardId !== options.cardId) throw new ReportInputError('Retry the report using its original card');
  if (saved?.context.runId && options.runId && saved.context.runId !== options.runId) throw new ReportInputError('Retry the report using its original request correlation run');
  const retryCommand = cliRecoveryCommand([...(profile ? ['--profile', profile] : []), 'report', '--retry', request.requestId,
    ...(options.cardId ?? saved?.context.cardId ? ['--card', (options.cardId ?? saved?.context.cardId)!] : [])], options.invocation);
  const now = new Date().toISOString();
  const diagnostic: Diagnostic = saved ?? { version: 1, request, context: { cliVersion: options.version,
    ...(options.cardId ? { cardId: options.cardId } : {}), ...(options.runId ? { runId: z.uuid().parse(options.runId) } : {}) },
    state: 'pending', createdAt: now, updatedAt: now, rootCause: 'unknown' };
  // Read when used: a note can still be added while the report is being sent.
  const recovery = () => ({ requestId: request.requestId, diagnosticFile: path, retryCommand, ...(notes.length ? { notes } : {}) });
  const own = !options.fromQueue;
  // What every answer for a filed report carries besides the report: what was ignored, and how to say more.
  const extras = (filed?: { id: string; revision: number; cardId: string; notes?: string[] }) => {
    // The wallet's own notes (a reference it left out) come first; the CLI's follow.
    const all = [...filed?.notes ?? [], ...notes];
    return { ...(all.length ? { notes: all } : {}), ...(bare ? {
      addDetail: filed ? cliRecoveryCommand([...(profile ? ['--profile', profile] : []), 'report-info',
        JSON.stringify({ id: filed.id, expectedRevision: filed.revision, message: 'what went wrong' }), '--card', filed.cardId], options.invocation) : simplestReport,
      message: 'Filed without a description, with this client\'s checks and the recent calls. Say what went wrong with addDetail.' } : {}) };
  };
  if (!saved) {
    try { await save(path, diagnostic, true); }
    catch { throw new ReportSubmissionError({ error: 'REPORT_FILE_UNAVAILABLE', ...recovery() },
      'No report was submitted because its private diagnostic file could not be saved. Inspect the file before retrying.'); }
  }
  if (diagnostic.state === 'submitted' && diagnostic.report) {
    if (own) noteReportOutcome('cached');
    return { id: diagnostic.report.id, status: diagnostic.report.status, revision: diagnostic.report.revision,
      cached: true, walletOrigin: diagnostic.context.walletOrigin, requestId: request.requestId, diagnosticFile: path, ...(notes.length ? { notes } : {}) };
  }
  // Only a new report checks the client. A retry resends the snapshot saved with it, so the server sees one request.
  const fresh = !saved, wasWaiting = diagnostic.state === 'waiting_for_sign_in';
  const agentChecks = fresh ? agentMcpChecks().catch((): ClientCheck[] => []) : Promise.resolve<ClientCheck[]>([]);
  let signIn: SignIn = { state: 'signed_out', origin: diagnostic.context.walletOrigin, ...(profile ? { profile } : {}) }, cards: CardsProbe = { key: 'unknown' };
  let accessRead = false, environmentKey = false, repaired: ClientCheck[] = [], fixed: string[] = [];
  const snapshot = async (): Promise<ReportClient | undefined> => fresh
    ? reportClient({ version: options.version, source: options.source, cliUpdate: options.cliUpdate, signIn, cards, agentChecks: await agentChecks, extra: repaired }) : diagnostic.client;
  // A wallet that refused the client field gets the failed checks as intent, when the report has none of its own.
  const body = () => diagnostic.client && !diagnostic.clientOmitted ? { ...request, client: diagnostic.client }
    : diagnostic.client && !request.intent ? { ...request, intent: failedCheckSummary(diagnostic.client) } : request;
  /**
   * With no key that works, the report still goes to o11 without one. `why` says what stopped the signed-in send.
   * Undefined when this wallet does not take such reports; the caller then keeps today's saved-until-sign-in path.
   */
  const withoutKey = async (why: string, loginCommand?: string) => {
    const origin = options.fromQueue ? undefined : signedOutOrigin(signIn.origin ?? diagnostic.context.walletOrigin);
    const filed = origin ? await sendSignedOut(origin, request, diagnostic.client, why, options.timeoutMs) : undefined;
    if (!origin || !filed) return undefined;
    diagnostic.context.walletOrigin = contextSchema.shape.walletOrigin.parse(origin);
    diagnostic.report = { id: filed.id, status: filed.status, revision: 1, metadata: { signedOut: true } };
    diagnostic.state = 'submitted'; diagnostic.updatedAt = new Date().toISOString(); delete diagnostic.failure;
    await save(path, diagnostic);
    await markWaiting(path, false);
    if (own) noteReportOutcome('signed_out');
    return { id: filed.id, status: filed.status, signedOut: true, walletOrigin: origin, requestId: request.requestId, diagnosticFile: path,
      ...(diagnostic.client ? { client: diagnostic.client } : {}), ...extras(),
      message: `Filed without sign-in, so o11 has the report text and this client's checks but none of your calls.${loginCommand ? ` Run ${loginCommand} to use o11.` : ''}${
        bare ? ` It has no description: run ${simplestReport} to say what happened.` : ''}`,
      nextSteps: nextSteps(diagnostic.client, []) };
  };
  try {
    let config: ToolConfig;
    try { config = await readConfig(profile, { refresh: false }); }
    catch (error) { signIn = { ...signIn, state: error instanceof NotLoggedInError ? 'signed_out' : 'unreadable' }; throw error; }
    const origin = new URL(config.baseUrl).origin;
    accessRead = true; environmentKey = !profile && Boolean(process.env.O11_TOOLS_URL && process.env.O11_API_KEY);
    signIn = { state: 'signed_in', origin, ...(profile ? { profile } : {}), source: environmentKey ? 'environment key' : 'saved login' };
    if (diagnostic.context.walletOrigin && diagnostic.context.walletOrigin !== origin)
      throw new ReportSubmissionError({ error: 'REPORT_DESTINATION_CHANGED', ...recovery() },
        'Retry the saved report using its original wallet origin. Its diagnostic file was preserved.');
    diagnostic.context.walletOrigin = contextSchema.shape.walletOrigin.parse(origin);
    let client = new ToolClient({ ...config, cardId: options.cardId ?? diagnostic.context.cardId,
      runId: options.runId ?? diagnostic.context.runId ?? request.runId, tokenProvider: profileTokenProvider(profile, config),
      ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}) });
    diagnostic.context.runId = client.runId;
    diagnostic.context.cardId ??= options.cardId;
    // With several cards o11 picks the one to file under. A wallet from before that asks for one; this is the answer.
    let fallbackCard: string | undefined;
    if (diagnostic.context.cardId) cards = { key: 'unknown', cards: 'chosen' };
    else {
      await save(path, diagnostic);
      // One cards read answers both checks: the key is accepted, and how many cards it has.
      const listed = await client.cards();
      cards = { key: 'accepted', cards: listed.cursor || listed.items.length > 1 ? 'left_to_o11' : listed.items.length ? 'one' : 'none' };
      if (cards.cards === 'none')
        throw new ReportSubmissionError({ error: 'REPORT_CARD_REQUIRED', ...recovery() },
          'This key has no card to file under. Create or approve a card in your wallet, then retry the saved request. No report has been submitted.');
      if (cards.cards === 'one') diagnostic.context.cardId = listed.items[0]!.id;
      // The lowest ID, so the same key always files under the same card.
      else fallbackCard = listed.items.map(item => item.id).sort()[0];
    }
    if (diagnostic.context.cardId) client = client.withCard(diagnostic.context.cardId);
    if (fresh) {
      if (parsed.mode === 'simple' && parsed.fix) ({ fixed, checks: repaired } = await repairClient(options.cliUpdate,
        cliRepairs(config.baseUrl, profile, () => diagnostic.context.cardId)));
      diagnostic.client = await snapshot();
    }
    await save(path, diagnostic);
    const send = () => client.createReport(body()).catch(async (error: unknown) => {
      if (!diagnostic.client || diagnostic.clientOmitted || !refusesClientField(error)) throw error;
      diagnostic.clientOmitted = true;
      // If the smaller request is refused too, the client field was not the cause: keep it for the next attempt.
      return client.createReport(body()).catch((second: unknown) => { delete diagnostic.clientOmitted; throw second; });
    });
    const report = await send().catch(async (error: unknown) => {
      if (!fallbackCard || !wantsCardChoice(error)) throw error;
      diagnostic.context.cardId = fallbackCard; client = client.withCard(fallbackCard);
      await save(path, diagnostic);
      const filed = await send();
      notes.push(`filed under card ${fallbackCard}, the first of this key's cards; add --card UUID to choose another`);
      return filed;
    });
    if (diagnostic.context.cardId && report.cardId !== diagnostic.context.cardId) throw new Error('The report response selected a different card');
    diagnostic.report = safeReport(report); diagnostic.context.cardId = report.cardId;
    diagnostic.state = 'submitted'; diagnostic.updatedAt = new Date().toISOString(); delete diagnostic.failure;
    await save(path, diagnostic);
    if (wasWaiting) await markWaiting(path, false);
    // A key that just worked also sends reports saved while signed out, a few per run.
    if (own) { noteReportOutcome('submitted'); for (const note of await sendWaitingReports(options, request.requestId)) console.error(note); }
    return { ...report, requestId: request.requestId, diagnosticFile: path, ...extras(report),
      ...(diagnostic.client ? { client: diagnostic.client, ...(diagnostic.clientOmitted ? { clientSent: false } : {}) } : {}),
      ...(parsed.mode === 'simple' && parsed.fix ? { fixed } : {}), nextSteps: nextSteps(diagnostic.client, report.diagnosis) };
  } catch (error) {
    if (error instanceof AccessEndedError) signIn = { state: 'access_ended', origin: signIn.origin, ...(profile ? { profile } : {}) };
    if (error instanceof ToolClientError && error.status === 401) cards = { ...cards, key: 'rejected' };
    if (fresh) diagnostic.client = await snapshot();
    if (error instanceof ReportSubmissionError) {
      // A queued report whose key has no card leaves the queue; the person retries it once a card exists.
      if (wasWaiting && error.details.error === 'REPORT_CARD_REQUIRED') {
        diagnostic.state = 'not_confirmed'; diagnostic.failure = { code: error.details.error };
        await markWaiting(path, false);
      }
      await save(path, diagnostic).catch(() => undefined);
      // A key with no card at all has nowhere to file under, so the report goes without the key.
      if (error.details.error === 'REPORT_CARD_REQUIRED' && cards.cards === 'none') {
        const filed = await withoutKey('This key has no card to file under.');
        if (filed) return filed;
      }
      throw error;
    }
    const failure = reportFailure(error, { ...recovery(), request, origin: signIn.origin, environmentKey, accessRead, ...(profile ? { profile } : {}) });
    if (failure.error.outcome === 'waiting' || failure.code === 'ACCESS_UNAVAILABLE') {
      await save(path, diagnostic).catch(() => undefined);
      const filed = await withoutKey(`Sent without a key: ${failure.code}.`, failure.error.details.loginCommand);
      if (filed) return filed;
    }
    // A queued report whose send got no answer stays queued; a definite refusal leaves the queue.
    const waiting = failure.error.outcome === 'waiting' || wasWaiting && Boolean(options.fromQueue) && failure.error.outcome === 'unconfirmed';
    diagnostic.state = waiting ? 'waiting_for_sign_in' : 'not_confirmed'; diagnostic.updatedAt = new Date().toISOString();
    diagnostic.failure = { code: failure.code, ...(failure.status ? { status: failure.status } : {}) };
    await save(path, diagnostic);
    await markWaiting(path, waiting);
    throw failure.error;
  }
}

/**
 * Sends reports saved while signed out or after a rejected key, now that a key works: after login and after a report
 * goes through. Each keeps its request ID, so the server stores it once. Returns one line per report for stderr.
 */
export function sendWaitingReports(options: Pick<Options, 'profile' | 'version' | 'invocation'>, except?: string) {
  const profile = options.profile ?? process.env.O11_TOOLS_PROFILE;
  // Reports made before any login sit in the default directory, whichever profile the login then saved.
  return sendWaiting([credentialDirectory(profile), credentialDirectory()], except, (requestId, root) =>
    fileReport(['--retry', requestId], { profile, version: options.version, invocation: options.invocation, root, timeoutMs: 8000, fromQueue: true }));
}
