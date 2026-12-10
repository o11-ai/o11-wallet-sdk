import type { ToolClient } from './client.js';
import { executionArguments, runInvocation, type ExecutionCommand, type ExecutionContext } from './cli-execution.js';
import { checkReceiptFile, failedReceipt, writeReceiptFile } from './cli-result-file.js';

/**
 * Runs call, status or wait. With --receipt FILE, the printed receipt (id, shortId, state, charge, nextCommand) is also
 * saved to FILE whatever the outcome, so a scheduler reads one file instead of parsing stdout: -o holds only the result.
 */
export async function executeInvocation(client: ToolClient, command: ExecutionCommand, values: string[], context: ExecutionContext) {
  const options = executionArguments(command, values);
  if (options.receipt) await checkReceiptFile(options.receipt);
  const done = await runInvocation(client, command, options, context).catch(async (error: unknown) => {
    // A refusal before any receipt still replaces the file, so a scheduler never reads an earlier run's receipt.
    if (options.receipt) await writeReceiptFile(options.receipt, failedReceipt(error, command === 'call' ? undefined : values[0]));
    throw error;
  });
  if (!options.receipt) return done;
  const error = await writeReceiptFile(options.receipt, done.result);
  return { result: { ...done.result, receiptFile: { path: options.receipt, saved: !error, ...(error ? { error } : {}) } },
    exitCode: error ? 2 : done.exitCode };
}

