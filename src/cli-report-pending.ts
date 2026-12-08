import { join } from 'node:path';
import { ReportSubmissionError } from './cli-report-errors.js';
import { markWaiting, waitingReports } from './cli-report-store.js';

/**
 * Sends the reports waiting for sign-in under these configuration directories, at most `limit` per run so a login or
 * report never waits long. `send` reuses each report's request ID. Stops at the first one the key or the network
 * still holds back; a report o11 refuses outright leaves the queue and is named. Never throws.
 */
export async function sendWaiting(roots: string[], except: string | undefined,
  send: (requestId: string, root: string) => Promise<unknown>, limit = 3) {
  const notes: string[] = [];
  let attempts = 0;
  try {
    for (const root of new Set(roots)) {
      for (const requestId of await waitingReports(join(root, 'reports'))) {
        if (requestId === except) continue;
        if (attempts++ >= limit) return notes;
        try { await send(requestId, root); notes.push(`o11: sent saved report ${requestId}`); }
        catch (error) {
          // A marker whose saved report is gone or unreadable is dropped, so it cannot hold up the others.
          if (!(error instanceof ReportSubmissionError)) { await markWaiting(join(root, 'reports', requestId + '.json'), false); continue; }
          if (error.outcome !== 'refused') return notes;
          // A report for another wallet waits for a sign-in to that one, and does not use up this run's sends.
          if (error.details.error === 'REPORT_DESTINATION_CHANGED') attempts--;
          else notes.push(`o11: saved report ${requestId} was not sent (${error.details.error}); its file is ${error.details.diagnosticFile}`);
        }
      }
    }
  } catch { /* A queue that cannot be read never fails the login or report that looked at it. */ }
  return notes;
}
