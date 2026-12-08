import { z } from 'zod';
import { invocationShortIdSchema } from './contracts/invocation-lifecycle.js';
import type { CreateReport } from './contracts/reports.js';
import { productionWalletOrigin } from './access-tokens.js';
import { ToolClientError } from './client.js';
import { AccessEndedError, CredentialSourceError, NotLoggedInError } from './login-errors.js';
import { redact } from './cli-report-store.js';

type Issue = { path: string; message: string };
type Details = { error: string; requestId: string; diagnosticFile: string; retryCommand: string; status?: number;
  /** Flags the CLI ignored or replaced with a default when it read this report. */
  notes?: string[];
  /** waiting_for_sign_in: saved, and sent by the next sign-in or report once a key works. */
  state?: 'waiting_for_sign_in' | 'not_confirmed'; loginCommand?: string; issues?: Issue[] };
export class ReportSubmissionError extends Error {
  /** waiting: saved until a key works. unconfirmed: no answer arrived, so a retry may succeed. refused: a definite no. */
  constructor(readonly details: Details, message = 'Report submission was not confirmed. Retry the saved request.',
    readonly outcome: 'waiting' | 'unconfirmed' | 'refused' = 'refused') {
    super(message);
  }
}

const issuesSchema = z.object({ issues: z.array(z.object({ path: z.array(z.union([z.string(), z.number()])).default([]),
  message: z.string().optional(), keys: z.array(z.string()).optional() })) });
const serverCode = (response: unknown) => {
  const parsed = z.object({ error: z.string().regex(/^[A-Z_]{1,80}$/) }).safeParse(response);
  return parsed.success ? parsed.data.error : undefined;
};
/** The server's input issues as short field/message pairs. Field names are o11's own; messages are redacted. */
export function serverIssues(response: unknown): Issue[] {
  const parsed = issuesSchema.safeParse(response);
  if (!parsed.success) return [];
  return parsed.data.issues.slice(0, 5).flatMap(issue => {
    const path = issue.path.filter(part => typeof part === 'number' || /^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(part)).join('.');
    const message = redact(issue.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    return message || path ? [{ path, message: message || 'Check this field' }] : [];
  });
}
/**
 * A wallet from before the client field refuses it as an unknown key of the request itself. Its issues then sit on the
 * request (an empty path) or name client; an issue on any other field is a different problem and is not retried.
 */
export function refusesClientField(error: unknown) {
  if (!(error instanceof ToolClientError) || error.status !== 400) return false;
  const parsed = issuesSchema.safeParse(error.response);
  return parsed.success && parsed.data.issues.length > 0
    && parsed.data.issues.every(issue => issue.path.length === 0 || issue.path[0] === 'client' || issue.keys?.includes('client'));
}

/**
 * A wallet from before o11 chose the card itself refuses a report that names none, when the key has several: a 400
 * INVALID_INPUT with no field issues. Only asked after a request sent without a card.
 */
export function wantsCardChoice(error: unknown) {
  return error instanceof ToolClientError && error.status === 400 && serverCode(error.response) === 'INVALID_INPUT'
    && !issuesSchema.safeParse(error.response).data?.issues.length;
}

type Context = { requestId: string; diagnosticFile: string; retryCommand: string; notes?: string[]; request: CreateReport;
  /** The wallet this report goes to, when a login or environment names one. */
  origin?: string; environmentKey: boolean;
  /** The profile this report is saved under; signing in to it is what sends the report. */
  profile?: string;
  /** False while saved access was still being read: a failure then is local, and nothing was sent. */
  accessRead: boolean };
export type ReportFailure = { error: ReportSubmissionError; code: string; status?: number };

/** Sorts a failed send by its typed cause: only a missing answer (network, timeout, 5xx) is "not confirmed". */
export function reportFailure(error: unknown, context: Context): ReportFailure {
  const { requestId, diagnosticFile, retryCommand } = context;
  const base = { requestId, diagnosticFile, retryCommand, ...(context.notes?.length ? { notes: context.notes } : {}) };
  const login = `o11${context.profile ? ` --profile ${context.profile}` : ''} login --server ${context.origin ?? productionWalletOrigin}`;
  const saved = 'The report is saved and is sent after you sign in.';
  const waiting = (code: string, message: string, loginCommand: string, status?: number): ReportFailure => ({ code, status,
    error: new ReportSubmissionError({ error: code, ...base, ...(status ? { status } : {}), state: 'waiting_for_sign_in', loginCommand }, message, 'waiting') });
  const refused = (code: string, status: number | undefined, message: string, issues?: Issue[]): ReportFailure => ({ code, status,
    error: new ReportSubmissionError({ error: code, ...base, ...(status ? { status } : {}), state: 'not_confirmed', ...(issues?.length ? { issues } : {}) }, message) });
  if (error instanceof NotLoggedInError)
    return waiting('NOT_SIGNED_IN', `Not signed in, so this report was not sent. Run ${login}. ${saved}`, login);
  if (error instanceof AccessEndedError)
    return waiting('ACCESS_ENDED', `Saved access ended, so this report was not sent. Run ${login} --reauth. ${saved}`, `${login} --reauth`);
  if (error instanceof CredentialSourceError)
    return waiting('NOT_SIGNED_IN', `Set both O11_TOOLS_URL and O11_API_KEY, or unset both and run ${login}. This report was not sent. ${saved}`, login);
  if (!(error instanceof ToolClientError) && !context.accessRead)
    return refused('ACCESS_UNAVAILABLE', undefined, 'Saved access could not be read, so this report was not sent. Run o11 doctor, then retry the saved request.');
  if (!(error instanceof ToolClientError)) {
    // No answer arrived (network, timeout, an unreadable reply): the one case where the outcome is unknown.
    return { code: 'REPORT_NOT_CONFIRMED',
      error: new ReportSubmissionError({ error: 'REPORT_NOT_CONFIRMED', ...base, state: 'not_confirmed' }, undefined, 'unconfirmed') };
  }
  const status = error.status, code = serverCode(error.response);
  if (status === 401) return waiting(code ?? 'UNAUTHORIZED', context.environmentKey
    ? `o11 did not accept the key in O11_API_KEY (HTTP 401), so this report was not sent. Set a current key there, or unset O11_TOOLS_URL and O11_API_KEY and run ${login}. The report is saved and is sent with your next o11 report once a key works.`
    : `o11 did not accept this key (HTTP 401), so this report was not sent. Run ${login} to sign in again. ${saved}`, login, status);
  if (status === 403) return refused(code ?? 'FORBIDDEN', status,
    `This key may not file this report (HTTP 403). Pass a card it can use with --card UUID (o11 cards lists them), or run ${login} to sign in again. Then file the report again.`);
  if (status >= 500 || status === 408 || status === 429) return { code: code ?? 'REPORT_NOT_CONFIRMED', status,
    error: new ReportSubmissionError({ error: code ?? 'REPORT_NOT_CONFIRMED', ...base, status, state: 'not_confirmed' }, undefined, 'unconfirmed') };
  const issues = serverIssues(error.response);
  const references = [...context.request.invocationIds, ...context.request.contextInvocationIds];
  if (status === 409) return refused(code ?? 'CONFLICT', status, code === 'CONFLICT' && references.some(id => invocationShortIdSchema.safeParse(id).success)
    ? 'Report references conflict. If a short ID is ambiguous, use full invocation IDs from history. Check reports for an existing submission before filing corrected feedback with a new request ID. The original request is saved.'
    : 'o11 refused this report because it conflicts with an existing one (HTTP 409). Check o11 reports before filing it again with a new request ID.');
  if (status === 400 && issues.length) return refused(code ?? 'INVALID_INPUT', status,
    `o11 refused this report: ${issues.map(issue => `${issue.path ? `${issue.path}: ` : ''}${issue.message}`).join('; ')}. Change it and file a new report; retrying the saved request fails the same way.`, issues);
  if (status === 400 && context.request.runId) return refused(code ?? 'INVALID_INPUT', status,
    'This wallet did not accept the run report. Update wallet reporting support, or file a new report with --invocation for an individual call. The original request is saved.');
  return refused(code ?? 'REPORT_REFUSED', status, status === 404
    ? 'o11 could not find something this report names (HTTP 404). Check the run, invocation and card IDs, then file a new report.'
    : `o11 refused this report (HTTP ${status}). Check it with o11 report --help and file a new report; retrying the saved request fails the same way.`);
}
