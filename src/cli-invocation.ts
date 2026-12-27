import { ToolClientError, type ToolClient } from './client.js';
import { executionArguments, runInvocation, type ExecutionCommand, type ExecutionContext } from './cli-execution.js';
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
  const done = await runInvocation(client, command, options, context).catch(async (error: unknown) => {
    // A refusal before any receipt still replaces the file, so a scheduler never reads an earlier run's receipt.
    if (options.receipt) await writeReceiptFile(options.receipt, failedReceipt(error, command === 'call' ? undefined : values[0]));
    throw error;
  });
  // Only describe a settled charge that matches the approved sample.
  // Gift admission requires an untouched signup grant. Never infer a current balance from a receipt.
  const receipt = done.result;
  let setupReply: string | undefined;
  if (command === 'call' && options.setupSample && done.exitCode === 0 && receipt.id && 'state' in receipt &&
      receipt.state === 'succeeded' && receipt.billedMicros === (options.signupGift ? options.runMaxMicros : '0') && !receipt.error &&
      !('nextCommand' in receipt && receipt.nextCommand)) {
    const { setupSampleReply } = await import('./contracts/onboarding.js');
    setupReply = setupSampleReply(!!options.signupGift, 'result' in receipt ? receipt.result : undefined, options.setupSample.intent,
      process.env.O11_SETUP_WORK, process.env.O11_SETUP_TASK);
  }
  const result = setupReply ? { setupReply, ...receipt } : receipt;
  if (!options.receipt) return { result, setupReply, exitCode: done.exitCode };
  const error = await writeReceiptFile(options.receipt, result);
  return { setupReply, result: { ...result, receiptFile: { path: options.receipt, saved: !error, ...(error ? { error } : {}) } },
    exitCode: error ? 2 : done.exitCode };
}

