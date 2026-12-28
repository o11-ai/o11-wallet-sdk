import { ToolClientError, type ToolClient } from './client.js';
import { executionArguments, runInvocation, type ExecutionCommand, type ExecutionContext } from './cli-execution.js';
import { emptyLookupStep, freeLookupStep, noLookupStep, pendingLookupStep, retryFreeLookupStep, retryLookupStep, setupMessageStep } from './setup-arguments.js';
import { checkReceiptFile, failedReceipt, writeReceiptFile } from './cli-result-file.js';

/**
 * Runs call, status or wait. With --receipt FILE, the printed receipt (id, shortId, state, charge, nextCommand) is also
 * saved to FILE whatever the outcome, so a scheduler reads one file instead of parsing stdout: -o holds only the result.
 */
export async function executeInvocation(client: ToolClient, command: ExecutionCommand, values: string[], context: ExecutionContext) {
  const options = executionArguments(command, values);
  if (command === 'status' && options.requestArguments.length > 1) {
    // Each read has its own wait deadline and recovery command. A refusal must not discard the other paid results.
    const reads = await Promise.all(options.requestArguments.map(async id => {
      try { return await runInvocation(client, 'status', { ...options, requestArguments: [id] }, context); }
      catch (error) {
        const status = error instanceof ToolClientError ? error.status : undefined;
        const message = status === 409 && id.length === 8 ? 'Use the full ID from the receipt or history.'
          : 'Check the invocation ID and card, then read it again with status.';
        return { result: { id, error: 'READ_FAILED', status, message }, exitCode: 2 };
      }
    }));
    return { result: { results: reads.map(read => read.result) }, exitCode: reads.some(read => read.exitCode) ? 2 : 0 };
  }
  if (options.receipt) await checkReceiptFile(options.receipt);
  const owner = { origin: client.origin, ...(context.profile ? { profile: context.profile } : {}) };
  let settledLookup = false, foundNothing = false;
  const done = await runInvocation(client, command, options, context, async (request, receipt) => {
    const { emptyAnswer, finishLookup, settleLookup } = await import('./setup-lookup.js'), whose = { ...owner, ...(receipt.cardId ? { cardId: receipt.cardId } : {}) };
    // A gift lookup that found nothing and wasn't charged isn't the one to describe. It may be tried once more.
    foundNothing = !!request && !!options.signupGift && receipt.billedMicros === '0' && emptyAnswer(receipt.result);
    if (foundNothing) return;
    if (request) await finishLookup(whose, request, receipt.result, { intent: options.setupSample?.intent, free: !options.signupGift, billedMicros: receipt.billedMicros, runId: receipt.runId, invocationId: receipt.id });
    else settledLookup = await settleLookup(whose, receipt);
  }).catch(async (error: unknown) => {
    // A refusal before any receipt still replaces the file, so a scheduler never reads an earlier run's receipt.
    if (options.receipt) await writeReceiptFile(options.receipt, failedReceipt(error, command === 'call' ? undefined : values[0]));
    throw error;
  });
  // The lookup is one step of setup. The welcome message comes from the setup command, checked against this result.
  const finished = 'state' in done.result && done.result.state === 'succeeded' && done.exitCode !== 2 && !foundNothing;
  const running = command === 'call' && options.signupGift && 'state' in done.result && !['succeeded', 'failed', 'cancelled'].includes(done.result.state ?? 'failed') ? done.result.id : undefined;
  if (running) await (await import('./setup-lookup.js')).stillRunning(owner, running);
  // Agents often keep only the start or the end of a long output. A call still running has little to show, so its step comes first.
  const failed = command === 'call' && options.setupSample && 'state' in done.result && (done.result.state === 'failed' || foundNothing) ? done.result : undefined;
  const unfinished = { nextAction: 'write_setup_message' as const, nextStep: running ? pendingLookupStep(running)
    : failed ? await (await import('./setup-lookup.js')).failedLookupStep(owner, failed.billedMicros, foundNothing ? emptyLookupStep : noLookupStep, options.signupGift ? retryLookupStep : retryFreeLookupStep) : noLookupStep };
  const result = settledLookup ? { nextAction: 'write_setup_message' as const, ...done.result, nextStep: setupMessageStep }
    : command === 'call' && options.setupSample && !finished ? { ...unfinished, ...done.result, ...unfinished }
    : command === 'call' && options.setupSample
    ? { nextAction: options.signupGift ? 'write_setup_message' as const : 'continue_setup' as const, ...done.result, nextStep: options.signupGift ? setupMessageStep : freeLookupStep } : done.result;
  if (!options.receipt) return { result, exitCode: done.exitCode };
  const error = await writeReceiptFile(options.receipt, result);
  return { result: { ...result, receiptFile: { path: options.receipt, saved: !error, ...(error ? { error } : {}) } },
    exitCode: error ? 2 : done.exitCode };
}

