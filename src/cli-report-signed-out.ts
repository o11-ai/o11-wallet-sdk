import { signedOutReportPath, signedOutReportResultSchema, signedOutReportSchema, type CreateReport, type ReportClient } from './contracts/reports.js';
import { productionWalletOrigin, walletOrigin } from './access-tokens.js';
import { installIdSync, installTrackingEnabled } from './cli-install.js';

/**
 * The wallet a report goes to when no key works: the one a login or saved report already named, else O11_REPORT_URL,
 * else O11_TOOLS_URL, else o11's own. Undefined when the address is not a wallet origin.
 */
export function signedOutOrigin(known?: string) {
  try { return walletOrigin(known || process.env.O11_REPORT_URL || process.env.O11_TOOLS_URL || productionWalletOrigin); } catch { return undefined; }
}

/** Calls and runs the report named. Without a key o11 cannot look them up, so staff get them as text. */
function namedWork(request: CreateReport) {
  const calls = [...request.invocationIds, ...request.contextInvocationIds];
  return [calls.length ? `Calls named: ${calls.join(', ')}` : '', request.runId ? `Run: ${request.runId}` : ''].filter(Boolean).join('. ');
}

/** The reporter of a keyless report. With tracking turned off no install ID is created or sent: a one-off ID stands in. */
const reporterId = () => installTrackingEnabled() ? installIdSync() : crypto.randomUUID();

/**
 * Files the report without a key, so a failed sign-in or setup can still be reported. The install ID is the reporter.
 * Returns the stored report, or undefined when this wallet does not take such reports (an older wallet, or one with
 * no workspace set for them) or gave no answer; the caller then keeps the report for the next sign-in. Never throws.
 */
export async function sendSignedOut(origin: string, request: CreateReport & { requestId: string }, client: ReportClient | undefined,
  why: string, timeoutMs = 8000) {
  try {
    const named = namedWork(request), intent = [request.intent, why, named].filter(Boolean).join(' ').slice(0, 2000);
    const body = signedOutReportSchema.parse({ requestId: request.requestId, installId: reporterId(), reason: request.reason,
      ...(intent ? { intent } : {}), ...(client ? { client } : {}) });
    const response = await fetch(origin + signedOutReportPath, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) { await response.body?.cancel(); return undefined; }
    return signedOutReportResultSchema.parse(await response.json());
  } catch { return undefined; }
}
