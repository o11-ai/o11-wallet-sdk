import { ReportInputError } from './cli-report-arguments.js';
import { ReportSubmissionError } from './cli-report-errors.js';

/**
 * What `o11 report` adds to its cli_command event: how a filed report went, or why one was not filed. Fixed words
 * only, chosen from typed errors and their codes, never from a message or from anything typed.
 */
export type ReportOutcome = 'submitted' | 'signed_out' | 'cached';
/** Uppercase like the wallet's own error codes, which is the shape /v1/cli/events accepts for error_code. */
export type ReportErrorCode = 'VALIDATION' | 'NOT_LOGGED_IN' | 'CARD_REQUIRED' | 'NETWORK' | 'SERVER' | 'QUEUED' | 'REFUSED' | 'LOCAL_FILE' | 'UNKNOWN';
type ErrorClass = 'network' | 'auth' | 'not_logged_in' | 'validation' | 'server_4xx' | 'server_5xx' | 'not_found' | 'unknown';
export type ReportFailureProperties = { error_class: ErrorClass; error_code: ReportErrorCode; http_status?: number };

let outcome: ReportOutcome | undefined;
/** Set by the report this process filed itself; reports sent from the sign-in queue are not this command's outcome. */
export function noteReportOutcome(value: ReportOutcome) { outcome = value; }
export const isReportCommand = (command: string) => command === 'report' || command === 'feedback';
/** `report_outcome` for a report command that did not fail. */
export function reportOutcomeProperties(command: string, failed: boolean): { report_outcome?: ReportOutcome } {
  return isReportCommand(command) && !failed && outcome ? { report_outcome: outcome } : {};
}

function code(error: ReportSubmissionError): [ErrorClass, ReportErrorCode] {
  const { error: name, status } = error.details;
  // Saved until a key works: nothing reached o11 yet.
  if (error.outcome === 'waiting') return [status === 401 ? 'auth' : 'not_logged_in', 'QUEUED'];
  if (error.outcome === 'unconfirmed') return status ? [status >= 500 ? 'server_5xx' : 'server_4xx', 'SERVER'] : ['network', 'NETWORK'];
  if (name === 'REPORT_CARD_REQUIRED') return ['validation', 'CARD_REQUIRED'];
  if (name === 'ACCESS_UNAVAILABLE') return ['not_logged_in', 'NOT_LOGGED_IN'];
  if (name === 'REPORT_FILE_UNAVAILABLE') return ['unknown', 'LOCAL_FILE'];
  if (name === 'REPORT_DESTINATION_CHANGED' || status === 400) return ['validation', 'VALIDATION'];
  return [status === 404 ? 'not_found' : status === 403 ? 'auth' : 'server_4xx', 'REFUSED'];
}
/** The class and code of a report's own typed failure, or nothing for any other error. */
export function reportFailureProperties(error: unknown): ReportFailureProperties | undefined {
  if (error instanceof ReportInputError) return { error_class: 'validation', error_code: 'VALIDATION' };
  if (!(error instanceof ReportSubmissionError)) return undefined;
  const [error_class, error_code] = code(error), status = error.details.status;
  return { error_class, error_code, ...(status && status >= 100 && status <= 599 ? { http_status: status } : {}) };
}
/** A report command that failed some other way (an argument the CLI refused first, a local file) still gets a code. */
export function reportCodeForClass(errorClass: string): ReportErrorCode {
  return errorClass === 'validation' ? 'VALIDATION' : errorClass === 'not_logged_in' || errorClass === 'auth' ? 'NOT_LOGGED_IN'
    : errorClass === 'network' ? 'NETWORK' : errorClass === 'server_5xx' ? 'SERVER' : errorClass === 'server_4xx' ? 'REFUSED' : 'UNKNOWN';
}
