/**
 * Which failures are worth a report. One rule for the CLI's `report` hint, the wallet's `report` field on a failed
 * answer and the reports o11 files itself, so all three agree. A leaf module: no imports.
 */

const reportPlaceholder = 'what went wrong';
/** The printed command or example was sent as it is, its placeholder never replaced: the report says nothing yet. */
export const placeholderReason = (text: string) => text.trim().replace(/^[<"']+|[>"'.]+$/g, '').toLowerCase() === reportPlaceholder;
/** What a report with no words of its own says. */
export const noReportDescription = 'Reported without a description.';

/** Failures that already carry their own fix: a permission or account refusal the person or agent clears. */
export const ownFixStages: readonly string[] = ['dispatch-authorization', 'routing-credential', 'credentials'];

/** Refusals whose fix is in the answer itself: add money, raise a limit, grant a permission, sign in, wait, or call the tool it names. */
export const ownFixCodes: readonly string[] = ['INSUFFICIENT_BALANCE', 'PAYMENT_REQUIRED', 'FORBIDDEN', 'WRITE_NOT_ALLOWED',
  'UNAUTHORIZED', 'BUSY', 'RATE_LIMITED', 'APPROVAL_REQUIRED', 'TOOL_REPLACED'];

export type FailedReceipt = { state: string; failure?: { stage?: string; retryable?: boolean } };

/** A call that ended failed or unknown, cannot simply be made again, and is not the caller's own to fix. */
export function receiptWorthReporting(receipt: FailedReceipt) {
  return (receipt.state === 'failed' || receipt.state === 'unknown') && receipt.failure?.retryable !== true
    && !ownFixStages.includes(receipt.failure?.stage ?? '');
}

/**
 * A refused request: a server fault is worth a report unless its code names the fix or the answer says to try again.
 * A retryable fault that keeps coming back is caught by the repeat rule below, once, instead of on every answer.
 */
export function errorWorthReporting(status: number, code?: string, retryable?: boolean) {
  if (retryable === true || code && ownFixCodes.includes(code)) return false;
  return status >= 500;
}

/**
 * The same refusal seen again and again. One INVALID_INPUT is the caller's to fix; five in a row mean the tool's
 * contract or its guidance is failing the agent, which o11 wants to hear about.
 */
export function repeatWorthReporting(code: string | undefined, blockedBy?: string) {
  return !blockedBy && !(code && ownFixCodes.includes(code));
}
