import { invocationReferenceMatches, invocationReferenceSchema, invocationShortIdSchema, type invocationHistoryPageSchema } from "./contracts/invocation-lifecycle.js";
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { lstat, rename, rm, type FileHandle } from 'node:fs/promises';
import { defaultCallWaitMs, ToolClient, ToolClientError, type InvocationReceipt } from './client.js';
import { setupLookupWaitMs } from './setup-arguments.js';
import { callArguments, callProgress, callRequest } from './cli-call.js';
import { mediaWaitState } from './invocation-wait.js';
import { cliRecoveryCommand, type RecoveryContext, inlineResultBytes, reserveOutputFile, resultPreview, saveLargeResult, spilledResult } from './cli-result-file.js';
import { resultReadFields, resultPage, type ResultRead } from './contracts/result-delivery.js';
import { receiptHit, type HitRule } from './contracts/call-first.js';
import { callNotices } from './contracts/receipts.js';
import { dollarsToMicros } from './cli-batch.js';
import { hitRuleArgument, hitValue, noHitExitCode, usd } from './cli-hit.js';
import { productionWalletOrigin } from './access-tokens.js';
import { telemetryHeaders } from './cli-telemetry-context.js';
import { sampleLabels, sampleLimitMicros, sharedSampleIntent, signupGiftMinimumMicros, signupGiftMaximumMicros } from './contracts/setup-sample.js';
export { cliRecoveryCommand };

export type ExecutionCommand = 'call' | 'status' | 'wait';
const usage = 'Use o11 call TOOL_ID [--input JSON|@FILE] or o11 status ID [ID ...] [--wait [SECONDS]] [--hit RULE] [--output NEW_FILE] [--receipt FILE]';
export function executionArguments(command: ExecutionCommand, values: string[]) {
  if (!values[0] || values[0].startsWith('-')) throw new Error(usage);
  const requestArguments = [values[0]];
  // IDs come before all flags so a numeric short ID cannot consume a wait timeout or a field selector.
  if (command === 'status') {
    for (const id of values.slice(1)) {
      if (id.startsWith('-')) break;
      if (requestArguments.length === 4) throw new Error('Read up to four invocation IDs at once');
      if (requestArguments.some(other => invocationReferenceMatches(id, other) || invocationReferenceMatches(other, id)))
        throw new Error('Supply each invocation ID once');
      requestArguments.push(invocationReferenceSchema.parse(id));
    }
  }
  let timeoutMs: number | undefined, output: string | undefined, receipt: string | undefined, detailed = false, brief = false, noWait = false, overwrite = false;
  let hit: HitRule | undefined, runMaxMicros: string | undefined;
  let signupGift = false;
  let setupSample: ReturnType<typeof sampleLabels>, sharedIntent: string | undefined;
  const read: ResultRead = {};
  const extraPaths: string[] = [], extraFinds: string[] = [];
  for (let index = requestArguments.length; index < values.length; index++) {
    const flag = values[index]!;
    if (command === 'call' && flag === '--no-wait') {
      if (noWait) throw new Error('Supply --no-wait once');
      noWait = true;
    } else if (flag === '-w' || flag === '--wait' || command === 'wait' && flag === '--timeout') {
      if (timeoutMs !== undefined) throw new Error('Supply one wait timeout');
      if (flag === '--timeout') {
        const value = values[++index];
        timeoutMs = value === undefined ? NaN : Number(value);
      } else {
        const next = values[index + 1];
        timeoutMs = next !== undefined && /^\d+(?:\.\d+)?$/.test(next) ? Number(values[++index]) * 1000 : defaultCallWaitMs;
      }
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647)
        throw new Error(flag === '--timeout' ? '--timeout takes milliseconds from 1 to 2147483647, for example --timeout 60000'
          : `${flag} takes seconds greater than 0, for example ${flag} 60`);
    } else if (command === 'status' && flag === '--result-path') {
      const path = values[++index];
      if (!path || path.startsWith('--')) throw new Error("Supply --result-path such as 'items[0].title'");
      if (read.resultPath === path || extraPaths.includes(path)) throw new Error('Supply each --result-path once');
      if (extraPaths.length === 3) throw new Error('Read at most four paths at once');
      if (!read.resultPath) read.resultPath = resultReadFields.resultPath.parse(path);
      else extraPaths.push(resultReadFields.resultPath.parse(path)!);
    } else if (command === 'status' && flag === '--result-find') {
      const text = values[++index];
      if (!text || text.startsWith('--')) throw new Error('Supply --result-find with literal text');
      if (read.resultFind === text || extraFinds.includes(text)) throw new Error('Supply each --result-find once');
      if (extraFinds.length === 3) throw new Error('Search for at most four terms at once');
      if (read.resultFind === undefined) read.resultFind = resultReadFields.resultFind.parse(text);
      else extraFinds.push(resultReadFields.resultFind.parse(text)!);
    } else if (command === 'status' && flag === '--result-offset') {
      const offset = values[++index];
      if (read.resultOffset !== undefined || !offset || !/^\d+$/.test(offset)) throw new Error('Supply one --result-offset with 0 or nextOffset');
      read.resultOffset = resultReadFields.resultOffset.parse(Number(offset));
    } else if (flag === '-o' || flag === '--output') {
      if (output !== undefined) throw new Error('Supply one output file');
      output = values[++index];
      if (!output || output.startsWith('-')) throw new Error('Supply a new output file after -o');
    } else if (flag === '--receipt') {
      if (receipt !== undefined) throw new Error('Supply one receipt file');
      receipt = values[++index];
      if (!receipt || receipt.startsWith('-')) throw new Error('Supply a file after --receipt');
    } else if (flag === '--detailed') {
      if (detailed) throw new Error('Supply --detailed once');
      detailed = true;
    } else if (command !== 'wait' && flag === '--brief') {
      brief = true;
    } else if (flag === '--overwrite') {
      if (overwrite) throw new Error('Supply --overwrite once');
      overwrite = true;
    } else if (command === 'call' && flag === '--share-setup-intent') {
      if (sharedIntent) throw new Error('Supply --share-setup-intent once');
      sharedIntent = sharedSampleIntent(values[++index]);
      if (!sharedIntent) throw new Error('Omit --share-setup-intent unless the user approves the exact sentence for analytics. Use a short sentence without names, links or private details.');
    } else if (command === 'call' && flag === '--signup-gift') {
      if (signupGift) throw new Error('Supply --signup-gift once');
      signupGift = true;
    } else if (command === 'call' && flag === '--setup-sample') {
      if (setupSample) throw new Error('Supply --setup-sample once');
      const [intent, sources, extra] = (values[++index] ?? '').split(':');
      setupSample = sampleLabels({ intent, sources: sources?.split(',') });
      if (!setupSample || extra !== undefined) throw new Error('Use --setup-sample INTENT:SOURCE[,SOURCE] with only the categories in o11 call --help');
    } else if (flag === '--hit' || command === 'call' && flag === '--run-max') {
      if ((flag === '--hit' ? hit : runMaxMicros) !== undefined) throw new Error(`Supply ${flag} once`);
      if (flag === '--hit') hit = hitRuleArgument(values[++index]);
      else runMaxMicros = dollarsToMicros(values[++index]);
    } else {
      if (command !== 'call') throw new Error(usage);
      requestArguments.push(flag);
      // Preserve provider argument values even when they resemble an execution flag.
      if (!['--allow-write', '--accept-recurring'].includes(flag)) {
        const value = values[++index];
        if (value === undefined) throw new Error(usage);
        requestArguments.push(value);
      }
    }
  }
  if (extraPaths.length && (read.resultFind !== undefined || read.resultOffset !== undefined))
    throw new Error('Use one --result-path with --result-find or --result-offset');
  if (extraFinds.length && read.resultOffset !== undefined)
    throw new Error('Continue one --result-find at a time with its own --result-offset');
  const page = Object.keys(read).length ? read : undefined;
  if (command === 'status' && requestArguments.length > 1) {
    if (output || receipt || hit !== undefined) throw new Error('Use a single ID with --output, --receipt or --hit');
    if (requestArguments.length * (extraPaths.length + extraFinds.length + 1) > 4)
      throw new Error('Read at most four fields or search terms across all invocation IDs');
  }
  if (brief && (page || output !== undefined || detailed)) throw new Error('--brief prints a short list, so leave out -o, --detailed and the --result options');
  if (page && output !== undefined) throw new Error('Use -o for the full result or read a page without -o');
  if (command === 'call') callArguments(requestArguments);
  else invocationReferenceSchema.parse(requestArguments[0]);
  if (noWait && timeoutMs !== undefined) throw new Error('Use --wait or --no-wait, not both');
  if (overwrite && output === undefined) throw new Error('--overwrite applies to -o FILE');
  // Compared as resolved paths: ./r.json and r.json are one file, and the receipt would replace the paid result.
  if (receipt !== undefined && output !== undefined && resolve(receipt) === resolve(output)) throw new Error('Use different files for --receipt and -o');
  // A call waits for its result by default, like a plain HTTP request; --no-wait prints the queued receipt.
  const defaultWait = command === 'wait' || command === 'call' && !noWait ? setupSample ? setupLookupWaitMs : defaultCallWaitMs : undefined;
  if (sharedIntent && !setupSample) throw new Error('--share-setup-intent requires --setup-sample');
  if (signupGift) {
    if (!setupSample) throw new Error('--signup-gift requires --setup-sample INTENT:SOURCE');
    if (noWait) throw new Error('--signup-gift waits for its result, so leave out --no-wait');
    // Without --run-max the call is quoted first and held to that price.
    if (runMaxMicros && (BigInt(runMaxMicros) < BigInt(signupGiftMinimumMicros) || BigInt(runMaxMicros) > BigInt(signupGiftMaximumMicros)))
      throw new Error('--signup-gift covers one lookup from $0.20 to $0.50. Leave out --run-max and the CLI sets it from the quote.');
  } else if (setupSample) {
    // Without the gift a sample is free unless a price is named. A few cents would use up the untouched gift.
    if (runMaxMicros === undefined && !requestArguments.includes('--max-cost-micros')) requestArguments.push('--max-cost-micros', '0');
    runMaxMicros ??= sampleLimitMicros;
    if (BigInt(runMaxMicros) > BigInt(sampleLimitMicros)) throw new Error('A setup sample costs at most $0.05');
  }
  return { requestArguments, ...(setupSample ? { setupSample, sharedIntent, signupGift } : {}), timeoutMs: timeoutMs ?? defaultWait, output, receipt, detailed, brief, overwrite, hit, runMaxMicros, page, extraPaths, extraFinds };
}

function unsuccessful(receipt: InvocationReceipt) {
  return ['failed', 'cancelled', 'unknown', 'awaiting_approval'].includes(receipt.state) || Boolean(receipt.resultOutcome) ||
    ['partial', 'failed'].includes(receipt.outputQuality?.status ?? '') || mediaWaitState(receipt.result) === 'action_required';
}
export function settled(receipt: InvocationReceipt) {
  return !['queued', 'executing', 'waiting'].includes(receipt.state) &&
    !(receipt.state === 'succeeded' && mediaWaitState(receipt.result) === 'pending');
}
/** runIdSupplied is false when this process made up its own run ID, so later calls cannot share it unless told. */
export type ExecutionContext = RecoveryContext & { runId: string; runIdSupplied?: boolean };
/** Sees a finished setup lookup whole, before a large result is moved to a file. A call read by status has no request. */
type LookupFinished = (request: Awaited<ReturnType<typeof callRequest>> | undefined, receipt: Pick<InvocationReceipt, 'id' | 'toolId' | 'result' | 'cardId' | 'runId' | 'billedMicros'>) => Promise<void>;
type ResumeOptions = Partial<ReturnType<typeof executionArguments>>;
function resumeCommand(reference: Pick<InvocationReceipt, 'id' | 'cardId' | 'runId'>, context: ExecutionContext,
  options: ResumeOptions) {
  const cardId = reference.cardId ?? context.cardId;
  const runId = reference.runId ?? context.runId;
  return cliRecoveryCommand([...(context.profile ? ['--profile', context.profile] : []),
    // A wait shorter than the default would time out again for an agent that follows this command.
    'status', reference.id, '--wait', ...(options.timeoutMs && options.timeoutMs > defaultCallWaitMs ? [String(Math.ceil(options.timeoutMs / 1000))] : []),
    ...(options.output ? ['--output', options.output, ...(options.overwrite ? ['--overwrite'] : [])] : []),
    ...(options.page?.resultPath !== undefined ? ['--result-path', options.page.resultPath] : []),
    ...(options.extraPaths ?? []).flatMap(path => ['--result-path', path]),
    ...(options.page?.resultFind !== undefined ? ['--result-find', options.page.resultFind] : []),
    ...(options.extraFinds ?? []).flatMap(text => ['--result-find', text]),
    ...(options.page?.resultOffset !== undefined ? ['--result-offset', String(options.page.resultOffset)] : []),
    // The picked-up call rewrites the same receipt, so a scheduler keeps reading one file.
    ...(options.receipt ? ['--receipt', options.receipt] : []),
    ...(options.detailed ? ['--detailed'] : []),
    ...(options.brief ? ['--brief'] : []),
    // The rule travels with the command, so the picked-up call is judged the same way and exits 0 or 3.
    ...(options.hit === undefined ? [] : ['--hit', typeof options.hit === 'string' ? options.hit : JSON.stringify(options.hit)]),
    ...(cardId ? ['--card', cardId] : []), '--run-id', runId], context.invocation);
}
/**
 * Running calls are checked again with the same ID. A call held for a person's approval gets the same command,
 * but only as its resume step: waiting before the approval would just return the held receipt again.
 */
export function invocationFollowup(receipt: InvocationReceipt, context: ExecutionContext, options: ResumeOptions = {}): Followup {
  const command = () => resumeCommand(receipt, context, options);
  if (receipt.state === 'awaiting_approval') return { wait: { outcome: 'action_required', resumeCommand: command() } };
  return settled(receipt) ? {} : { nextCommand: command() };
}
async function removeEmptyOutput(path: string, handle: FileHandle) {
  const [reserved, current] = await Promise.all([handle.stat(), lstat(path).catch(() => undefined)]);
  if (current && !current.isSymbolicLink() && current.dev === reserved.dev && current.ino === reserved.ino) await rm(path);
}

type WaitInfo = { outcome: 'completed' | 'action_required' | 'timed_out'; message?: string; resumeCommand?: string };
type Followup = { wait?: WaitInfo; nextCommand?: string };

function outputSummary(id: string, receipt: InvocationReceipt | undefined, idempotencyKey: string | undefined,
  followup: Followup, outputFile: { path: string; saved: boolean; error?: string }) {
  return {
    id,
    state: receipt?.state,
    billedMicros: receipt?.billedMicros ?? undefined,
    sandboxRuntime: receipt?.sandboxRuntime,
    // Once billed, the charge is final and the hold is released; the original reservation would read as a second price.
    ...(receipt?.reservedMicros && receipt.reservedMicros !== '0' && receipt.billedMicros == null ? { reservedMicros: receipt.reservedMicros } : {}),
    supplierCostMicros: receipt?.supplierCostMicros ?? undefined,
    ...receipt && callNotices(receipt),
    // Says why a settled call cost $0 (a cached answer or a free call), or the listed price per unit; absent from older servers.
    ...(receipt?.billing && (receipt.billing.basis !== 'charged' || receipt.billing.listedRate) ? { billing: receipt.billing } : {}),
    ...(idempotencyKey && (!receipt || !settled(receipt) || receipt.state === 'unknown') ? { idempotencyKey } : {}),
    ...(receipt?.nextAction && ['request_approval', 'request_manager_review'].includes(receipt.nextAction) ? { nextAction: receipt.nextAction } : {}),
    ...(receipt?.state === 'awaiting_approval' && receipt.approval ? { message: receipt.message, approval: receipt.approval } : {}),
    error: receipt?.error ?? undefined,
    // A retried, then successful step leaves a failure record; showing it on success invites a duplicate paid call.
    failure: receipt?.failure && receipt.state !== 'succeeded' ? { stage: receipt.failure.stage, codes: receipt.failure.codes,
      ...(typeof receipt.failure.retryable === 'boolean' ? { retryable: receipt.failure.retryable } : {}) } : undefined,
    resultOutcome: receipt?.resultOutcome,
    ...(!receipt?.resultOutcome && receipt?.outputQuality && ['partial', 'failed'].includes(receipt.outputQuality.status)
      ? { outputQuality: { status: receipt.outputQuality.status } } : {}),
    ...(followup.wait && followup.wait.outcome !== 'completed'
      ? { wait: { outcome: followup.wait.outcome, message: followup.wait.message,
        // Shown here only when it is not already the next command (a held call resumes after its approval).
        ...(followup.nextCommand ? {} : { resumeCommand: followup.wait.resumeCommand }) } } : {}),
    ...(receipt?.waitingFor ? { waitingFor: receipt.waitingFor } : {}),
    nextCommand: followup.nextCommand,
    ...(receipt?.request ? { request: resultPreview(receipt.request) } : {}),
    outputFile,
  };
}

/** The same paid sample in the same run is one call, however often its command is run. Another search in that run is not. */
const repeatKey = (runId: string, { tool, params, query, path }: Awaited<ReturnType<typeof callRequest>>) => createHash('sha256').update(JSON.stringify([runId, tool, params, query, path])).digest('hex');

/** Reserve a private new file before submission; keep its payload off stdout by default. */
export async function runInvocation(client: ToolClient, command: ExecutionCommand, options: ReturnType<typeof executionArguments>, context: ExecutionContext, onLookup?: LookupFinished) {
  if (command === 'wait') process.stderr.write(`o11: wait is no longer needed. call returns the result, and status ID --wait picks up a running call.\n`);
  // A waited call re-attaches to the same call until it finishes. If the caller's shell kills it first, the progress
  // line names the call (o11 status ID --wait picks it up), and the key lets a rerun reuse it instead of paying again.
  const request = command === 'call' ? await callRequest(options.requestArguments) : undefined;
  // --run-max caps the whole run (settled charges plus holds), so the call names the run it belongs to.
  if (options.runMaxMicros && context.runIdSupplied === false && !options.setupSample)
    process.stderr.write(`o11: --run-max caps run ${client.runId}, which only this call uses. Pass --run-id ${client.runId} (or export O11_RUN_ID) on later calls to share the maximum.\n`);
  const gift = request && options.signupGift && !options.runMaxMicros ? await (await import('./setup-lookup.js')).giftLookup(client, request, options.setupSample!.intent, context.profile) : undefined;
  const runMaxMicros = gift?.runMaxMicros ?? options.runMaxMicros, runId = gift?.runId ?? client.runId;
  if (options.signupGift && !gift && request?.maxCostMicros !== runMaxMicros)
    throw new Error('Set --max-cost-micros and --run-max to the same signup gift quote');
  const keyed = request && { ...request, idempotencyKey: request.idempotencyKey ?? (options.signupGift ? runId : options.setupSample && options.runMaxMicros && context.runIdSupplied ? repeatKey(runId, request) : crypto.randomUUID()),
    ...(gift ? { maxCostMicros: gift.micros } : {}),
    ...(options.setupSample ? { setupSample: { ...options.setupSample,
      ...(options.signupGift ? { signupGift: true as const } : {}),
      ...(options.sharedIntent && client.origin === productionWalletOrigin && !telemetryHeaders().DNT ? { sharedIntent: options.sharedIntent } : {}),
    } } : {}),
    ...(options.hit === undefined ? {} : { hit: options.hit }),
    ...(runMaxMicros ? { runMaxMicros, runId } : {}) };
  const reservation = options.output ? await reserveOutputFile(options.output, options.overwrite) : undefined;
  const output = reservation?.handle;
  let saved = false, closed = false;
  const progress = keyed && options.timeoutMs ? callProgress(keyed.tool, runId, keyed.idempotencyKey) : undefined;
  try {
    const started = Date.now();
    // A waited call streams its progress and result. The CLI reads a call itself if it is still running after that
    // (a wallet that does not stream), so a refused read is reported, not hidden.
    const original = keyed ? await (options.timeoutMs
      ? client.streamTool(keyed, { waitMs: options.timeoutMs, reattach: false, onEvent: event => progress?.event(event) })
      : client.callTool(keyed, { waitMs: 0 }))
      : options.timeoutMs === undefined ? await client.getInvocation(options.requestArguments[0]!) : undefined;
    const id = original?.id ?? options.requestArguments[0]!;
    const idempotencyKey = original && 'idempotencyKey' in original && typeof original.idempotencyKey === 'string'
      ? original.idempotencyKey : undefined;
    let receipt = original;
    let outcome: 'completed' | 'action_required' | 'timed_out' | undefined;
    if (options.timeoutMs !== undefined) {
      if (receipt && settled(receipt)) outcome = receipt.state === 'succeeded' && mediaWaitState(receipt.result) === 'action_required'
        ? 'action_required' : ['succeeded', 'failed', 'cancelled'].includes(receipt.state) ? 'completed' : 'action_required';
      else {
        try {
          if (original) progress?.pending(original.shortId ?? original.id);
          if (original?.waitingFor) process.stderr.write(`o11: ${original.waitingFor.message}\n`);
          // The submit request may already have spent part of the wait; its receipt says how long a read can be held.
          const waited = await client.waitForInvocationResult(id, { timeoutMs: Math.max(1, options.timeoutMs - (Date.now() - started)),
            holdSeconds: original?.wait?.waitSeconds });
          receipt = waited.receipt && { ...waited.receipt, ...original && callNotices(original) };
          outcome = waited.outcome;
        } catch (error) {
          // A definite refusal for an ID this command did not submit (none, or not this card's): waiting again cannot help.
          if (!original && error instanceof ToolClientError && [401, 403, 404].includes(error.status)) throw error;
          const ambiguous = error instanceof ToolClientError && error.status === 409 && invocationShortIdSchema.safeParse(id).success;
          const followup: Followup = { wait: ambiguous
            ? { outcome: 'action_required', message: 'This short ID matches more than one call. Use the full ID from its receipt or history.' }
            : { outcome: 'action_required', message: 'Could not read this invocation. Check access to its card, then resume with the same ID.',
              resumeCommand: resumeCommand(original ?? { id }, context, options) } };
          const outputFile = options.output ? { path: options.output, saved: false } : undefined;
          return { result: outputFile && !options.detailed ? { ...(original?.shortId ? { shortId: original.shortId } : {}),
            ...outputSummary(id, original, idempotencyKey, followup, outputFile) }
            : { ...(original ?? { id }), ...(idempotencyKey ? { idempotencyKey } : {}), ...followup, ...(outputFile ? { outputFile } : {}) },
          exitCode: 2 };
        }
      }
    }
    if ((request ? options.setupSample : command === 'status') && receipt?.state === 'succeeded' && settled(receipt)) await onLookup?.(request, receipt);
    const shortId = receipt?.shortId ?? original?.shortId;
    const reference = { id: receipt?.id ?? id, cardId: receipt?.cardId ?? original?.cardId, runId: receipt?.runId ?? original?.runId };
    // A held call resumes only after a person approves it, so its resume command is not an immediate next step.
    const resume = outcome === 'timed_out' || receipt?.state === 'awaiting_approval' ? resumeCommand(reference, context, options) : undefined;
    const nextCommand = outcome === 'timed_out' ? resume : undefined;
    const followup: Followup = outcome
      ? { wait: { outcome, ...(resume ? { resumeCommand: resume } : {}) }, ...(nextCommand ? { nextCommand } : {}) }
      : receipt ? invocationFollowup(receipt, context, options) : {};
    // First in the receipt so an agent sees it before the result: one run ID per task gives one total.
    const runHint = command === 'call' && context.runIdSupplied === false && reference.runId ? { runHint:
      `Group this task: export O11_RUN_ID=${reference.runId} (or pass --run-id ${reference.runId}) on later calls, then o11 run-status ${reference.runId} totals them.` } : {};
    // --hit: the caller's rule decides a finished call. A succeeded call that misses exits with the no-hit code, so
    // `o11 call A --hit x; [ $? -eq 3 ] && o11 call B --hit y` moves on after a miss only. A failed call exits 2, and so does one that has not
    // settled (queued, running, held, or state unknown): it is neither a hit nor a miss yet, so B must not run.
    const verdict = options.hit !== undefined && receipt && settled(receipt) ? receiptHit(receipt, options.hit) : undefined;
    const decides = verdict && receipt?.state === 'succeeded' && (!outcome || outcome === 'completed') && mediaWaitState(receipt.result) !== 'action_required';
    if (verdict) process.stderr.write(`o11: ${verdict.hit ? 'hit' : 'miss'} (${verdict.reason}), billed ${usd(receipt?.billedMicros)}\n`);
    // hitValue: the value at the rule's path, so `o11 call ... --hit data.email | jq -r .hitValue` reads the answer.
    const answer = verdict?.hit ? hitValue(receipt?.result, options.hit) : undefined;
    const judged = { ...(verdict ? { hit: verdict } : {}), ...(answer === undefined ? {} : { hitValue: answer }) };
    const lead = { ...runHint, ...judged };
    const shown = receipt ?? original;
    const visible = shown && shown.state === 'succeeded' && !options.detailed ? { ...shown, failure: undefined } : shown;
    const result = { ...(shortId ? { shortId } : {}), ...runHint, ...(visible ?? { id }), ...judged, ...(idempotencyKey ? { idempotencyKey } : {}), ...followup };
    let exitCode = decides ? (verdict.hit ? 0 : noHitExitCode)
      : outcome && outcome !== 'completed' || receipt && unsuccessful(receipt) || options.hit !== undefined && !verdict ? 2 : 0;
    // Use the existing authorized status read even on servers predating result pages. Never invoke a provider here.
    if (options.page && receipt && !resume && settled(receipt) && (receipt.result != null || receipt.state === 'succeeded')) {
      const info = { ...reference, shortId, ...judged, state: receipt.state, billedMicros: receipt.billedMicros, sandboxRuntime: receipt.sandboxRuntime, ...callNotices(receipt), error: receipt.error };
      if (options.extraPaths.length || options.extraFinds.length) {
        const { resultPath, resultFind } = options.page;
        const selections = options.extraFinds.length
          ? [resultFind!, ...options.extraFinds].map(text => ({ resultPath, resultFind: text }))
          : [resultPath!, ...options.extraPaths].map(path => ({ resultPath: path }));
        const payload = receipt.result;
        const resultPages = selections.map(selection => ({ ...resultPage(payload, selection), ...selection }));
        return { result: { ...info, resultPages }, exitCode: resultPages.some(page => 'error' in page) ? 2 : exitCode };
      }
      const page = resultPage(receipt.result, options.page);
      return { result: { ...info, resultPage: page }, exitCode: 'error' in page ? 2 : exitCode };
    }
    if (options.brief && receipt?.state === 'succeeded' && settled(receipt)) {
      const { briefRows } = await import('./setup-lookup.js'), rows = briefRows(receipt.result);
      if (rows.length) return { result: { ...(shortId ? { shortId } : {}), ...lead, id: reference.id, state: receipt.state, billedMicros: receipt.billedMicros, ...callNotices(receipt), rows,
        more: `Every field: ${cliRecoveryCommand(['status', reference.id], context.invocation)}` }, exitCode };
    }
    // A large result goes to a new file, including --detailed, so one read of stdout stays valid JSON.
    if (!options.output && receipt && settled(receipt) && receipt.result != null) {
      const file = await saveLargeResult(receipt.result, shortId ?? reference.id);
      if (file) {
        if (options.detailed) return { result: spilledResult(result, file, receipt.result, context), exitCode };
        return { result: spilledResult({ ...(shortId ? { shortId } : {}), ...lead,
          ...outputSummary(reference.id, receipt, idempotencyKey, followup, { path: file.path, saved: true }) }, file, receipt.result,
          { ...context, cardId: reference.cardId ?? context.cardId }), exitCode };
      }
    }
    if (output && options.output) {
      let error: string | undefined, outputBytes = 0;
      if (receipt && ['succeeded', 'failed', 'cancelled'].includes(receipt.state) && settled(receipt) && receipt.result !== undefined && receipt.result !== null) {
        try {
          const text = JSON.stringify(receipt.result, null, 2) + '\n';
          if (options.detailed) outputBytes = Buffer.byteLength(text);
          await output.writeFile(text);
          // --overwrite wrote a sibling file; it replaces the old one only now, so a failed call keeps it.
          if (reservation && reservation.path !== options.output) { await output.close(); closed = true; await rename(reservation.path, options.output); }
          saved = true;
        }
        catch { error = 'Output could not be saved. Retrieve this invocation again; do not submit another call.'; exitCode = 2; }
      }
      const outputFile = { path: options.output, saved, ...(error ? { error } : {}) };
      const printed = { ...result, outputFile };
      const payload = receipt?.result;
      if (saved && outputBytes > inlineResultBytes && Buffer.byteLength(JSON.stringify(payload)) > inlineResultBytes)
        return { result: spilledResult(printed, { path: options.output, bytes: outputBytes }, payload, context), exitCode };
      return { result: options.detailed ? printed
        : { ...(shortId ? { shortId } : {}), ...lead, ...outputSummary(reference.id, receipt ?? original, idempotencyKey, followup, outputFile) }, exitCode };
    }
    return { result, exitCode };
  } finally {
    progress?.stop();
    if (output && reservation) {
      // A closed handle means the rename failed; the random sibling name is ours alone.
      try { if (!saved) await (closed ? rm(reservation.path, { force: true }) : removeEmptyOutput(reservation.path, output)); }
      finally { if (!closed) await output.close(); }
    }
  }
}

const isoSince = z.iso.datetime({ offset: true });
const sinceExample = '2026-01-01T00:00:00Z';
/** `30m`, `2h`, `1d`, or a timestamp such as 2026-01-01T00:00:00Z, as the lower bound for history. */
export function sinceTimestamp(value: string, now = Date.now()) {
  const relative = /^(\d{1,4})([mhd])$/.exec(value);
  if (relative) {
    const minutes = Number(relative[1]) * { m: 1, h: 60, d: 1440 }[relative[2] as 'm' | 'h' | 'd'];
    if (minutes < 1 || minutes > 90 * 1440) throw new Error('History --since must be from 1m to 90d');
    return new Date(now - minutes * 60_000).toISOString();
  }
  if (!isoSince.safeParse(value).success)
    throw new Error(`History --since takes 30m, 2h, 1d, or a timestamp such as ${sinceExample}.`);
  return value;
}

// Same object the wallet prints and reads: {"at":"<timestamp>","id":"<uuid>"}. A page number is not a cursor.
const historyPageCursor = z.object({ at: z.iso.datetime(), id: z.uuid() });
const cursorExample = '{"at":"2026-01-01T00:00:00.000000Z","id":"00000000-0000-4000-8000-000000000000"}';
export function historyCursor(value: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(value); }
  catch { parsed = null; }
  if (!historyPageCursor.safeParse(parsed).success)
    throw new Error(`History --cursor takes the cursor the previous history command printed, such as ${cursorExample}. It is not a page number.`);
  return value;
}

type HistoryPage = z.infer<typeof invocationHistoryPageSchema>;
/** Totals for the calls on this page; complete is false when a cursor leads to more matching calls. */
export function historyTotals(page: HistoryPage) {
  let billed = 0n, reserved = 0n, unsettled = 0;
  const byState: Record<string, number> = {};
  for (const item of page.items) {
    byState[item.state] = (byState[item.state] ?? 0) + 1;
    // A call awaiting approval stores its quote but holds no funds yet.
    if (item.billedMicros === null) { unsettled++; if (item.state !== 'awaiting_approval') reserved += BigInt(item.reservedMicros); }
    else billed += BigInt(item.billedMicros);
  }
  return { calls: page.items.length, billedMicros: billed.toString(), reservedMicros: reserved.toString(),
    unsettledCalls: unsettled, byState, complete: !page.cursor };
}
