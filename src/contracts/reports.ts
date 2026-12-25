import { invocationReferenceSchema, invocationShortIdSchema } from "./invocation-lifecycle.js";
import { z } from 'zod';
import { resultOutcomeSchema } from './receipts.js';
import { reportKinds, reportStatuses } from './report-values.js';
import { executionFailureSchema } from './invocation-lifecycle.js';
import { reportCallStaffSchema, reportFilingSchema, reportPageContextSchema, reportRequestStaffSchema } from './report-facts.js';

export const reportKindSchema = z.enum(reportKinds);
export const reportStatusSchema = z.enum(reportStatuses);
export const reportOutcomeSchema = z.enum(['none', 'acknowledged', 'provider_issue', 'input_issue', 'no_issue', 'other']);
const text = (maximum: number) => z.string().trim().min(1).max(maximum);
export const reportWindowMinutes = (value: string) => Number(value.slice(0, -1)) * (value.endsWith('h') ? 60 : 1);
/** A look-back window such as 30m or 2h, at most 24 hours. */
export const reportWindowSchema = z.string().regex(/^[1-9]\d{0,3}[mh]$/, 'Use minutes or hours, such as 30m or 2h.')
  .refine(value => reportWindowMinutes(value) <= 24 * 60, 'Use a window of at most 24h.');
const references = {
  runId: z.uuid().optional(),
  invocationIds: z.array(invocationReferenceSchema).max(20).default([]),
  contextInvocationIds: z.array(invocationReferenceSchema).max(20).default([]),
  requestIds: z.array(z.uuid()).max(20).default([]),
  searchIds: z.array(z.uuid()).max(20).default([]),
  toolIds: z.array(text(250)).max(20).default([])
    .describe("Catalog tool IDs from discover or inspect, such as o11:exa:exa#contents. Not MCP tool names like create_report."),
  discoverQueries: z.array(text(500)).max(8).default([]),
  since: reportWindowSchema.optional()
    .describe('Attach this connection\'s calls and refused operations on this card from this window (up to 100 each), such as 30m or 2h (at most 24h). With no runId, invocationIds or since, a new report attaches the last 30 minutes.'),
};
/**
 * What the reporting client found when it checked itself: the CLI's version, sign-in, update and MCP bridge checks.
 * Descriptions only, never keys, paths under the home directory or command output. Stored with the report's evidence.
 * Over MCP o11 fills it in when it is absent: source mcp, and name and version when the client's request states them.
 */
export const reportClientCheckSchema = z.strictObject({ id: text(60), ok: z.boolean(), detail: text(300).optional(), fix: text(300).optional() });
export const reportClientSchema = z.strictObject({ source: z.enum(['cli', 'mcp']), name: text(100).optional(), version: text(40).optional(),
  latestVersion: text(40).optional(), platform: text(80).optional(), checks: z.array(reportClientCheckSchema).max(30).default([]) });
/** One thing o11 worked out from a report's evidence, with the step that fixes it when there is one. */
export const reportDiagnosisSchema = z.object({ code: z.string(), count: z.number().int().positive(), problem: z.string(),
  fix: z.string().optional() });
/** Like call's idempotencyKey: o11 generates one when omitted and returns it, for an identical retry. */
const requestIdSchema = z.uuid().optional();
export const createReportSchema = z.strictObject({ requestId: requestIdSchema, kind: reportKindSchema.default('feedback'),
  reason: text(4000), intent: text(2000).optional(), client: reportClientSchema.optional(), ...references,
}).refine(value => value.kind !== 'dispute' || value.invocationIds.length > 0,
  { message: 'A dispute needs at least one invocation from this connection and card.', path: ['invocationIds'] });
/**
 * A report from a client with no working key: signed out, a rejected key, or a failed setup. The random install ID
 * stands in for the reporter. Text and the client's self-check only; it names no calls, so nothing is read back.
 */
export const signedOutReportPath = '/v1/reports/signed-out';
export const signedOutReportSchema = z.strictObject({ requestId: z.uuid(), installId: z.uuid(), reason: text(4000),
  intent: text(2000).optional(), client: reportClientSchema.optional() });
export const signedOutReportResultSchema = z.object({ id: z.uuid(), status: reportStatusSchema, requestId: z.uuid() });
export type SignedOutReport = z.infer<typeof signedOutReportSchema>;
export const getReportSchema = z.strictObject({ id: z.uuid(), historyCursor: z.string().max(1000).optional() });
export const listReportsSchema = z.strictObject({ status: z.union([reportStatusSchema, z.literal('all')]).default('all'),
  kind: z.union([reportKindSchema, z.literal('all')]).default('all'), cursor: z.string().max(1000).optional(),
  limit: z.number().int().min(1).max(50).default(25) });
export const addReportInfoSchema = z.strictObject({ id: z.uuid(), requestId: requestIdSchema,
  expectedRevision: z.number().int().positive(), message: text(4000), ...references });
export const reportInvocationSchema = z.object({ id: z.uuid(), shortId: invocationShortIdSchema.optional(), toolId: z.string(), provider: z.string(), state: z.string(),
  reservedMicros: z.string(), billedMicros: z.string().nullable(), createdAt: z.iso.datetime(),
  holdState: z.enum(['pending', 'held', 'settled', 'released', 'declined', 'expired']).optional(),
  heldMicros: z.string().regex(/^\d+$/).optional(),
  role: z.enum(['reported', 'context']), resultOutcome: resultOutcomeSchema.optional(),
  resultAvailable: z.boolean().optional(), canResume: z.boolean().optional(),
  nextAction: z.enum(['poll', 'inspect_result', 'request_approval', 'request_manager_review', 'none']).optional(),
  runId: z.uuid().optional(), credentialMode: z.enum(['platform', 'customer']).optional(),
  failure: executionFailureSchema.optional(),
  error: z.string().max(1000).nullable().optional(), upstreamStatus: z.string().regex(/^\d{3}$/).optional(),
  /** When a runner first took the call and when it ended; `durationMs` is from admission to the end, waiting included. */
  startedAt: z.iso.datetime().optional(), finishedAt: z.iso.datetime().optional(), durationMs: z.number().int().nonnegative().optional(),
  /**
   * The most the call could charge, the listed price and what it is charged per, as admitted. `reservedMicros` is the quoted hold.
   * With no maximum from the caller, `maxCostMicros` is what the wallet and card could still spend.
   */
  maxCostMicros: z.string().regex(/^\d+$/).optional(), /** Whether the caller set that maximum. Absent when o11 did not record it. */ callerSetMaximum: z.boolean().optional(),
  listedMicros: z.string().regex(/^\d+$/).optional(), priceBasis: z.string().max(60).optional(),
  /** What made the call: cli, mcp_oauth, api_key or website, and the agent app when it named itself. */
  client: z.string().max(40).optional(), clientApp: z.string().max(40).optional(),
  staff: reportCallStaffSchema.optional() });
export const reportRequestSchema = z.object({ requestId: z.uuid(), operation: z.string(), outcome: z.string().optional(),
  errorCode: z.string().optional(), runId: z.uuid().optional(), callId: z.uuid().optional(),
  /** Absent on reports saved before o11 kept them. `toolId` is the tool the request named, redacted when o11 could not find it. */
  at: z.iso.datetime().optional(), toolId: z.string().max(250).optional(), staff: reportRequestStaffSchema.optional() });
/**
 * What o11 counted before it filed a report itself: typed values, so staff see one item per cause (`report.groups`), and
 * `providerReason`, the provider's own scrubbed words for a 4xx, which is never grouped by.
 */
export const reportCauseSchema = z.object({ operation: z.string(), code: z.string(), reason: z.string().optional(),
  toolId: z.string().optional(), upstreamStatus: z.string().regex(/^\d{3}$/).optional(), providerReason: z.string().max(200).optional(),
  /** What a billing cause cost over the last day when it was filed, so a later run can tell whether it grew. */
  dailyMicros: z.string().regex(/^\d+$/).optional(),
  /** What the misses of the last complete UTC day cost, when that whole day had them. A later rise is measured against it. */
  fullDayMicros: z.string().regex(/^\d+$/).optional() });
export const reportEvidenceSchema = z.object({ cause: reportCauseSchema.optional(), discoverQueries: z.array(z.string()), requestIds: z.array(z.uuid()),
  searchIds: z.array(z.uuid()), toolIds: z.array(z.string()), invocations: z.array(reportInvocationSchema),
  runs: z.array(z.object({ runId: z.uuid(), attachedCount: z.number().int().nonnegative().max(20),
    truncated: z.boolean() })).default([]),
  windows: z.array(z.object({ since: z.string(), from: z.iso.datetime(), to: z.iso.datetime(),
    attachedCount: z.number().int().nonnegative(), requestCount: z.number().int().nonnegative(), truncated: z.boolean(),
    /** Everything the window held, attached or not. Absent on older reports, which say only that some were left out. */
    callTotal: z.number().int().nonnegative().optional(), requestTotal: z.number().int().nonnegative().optional() })).default([]),
  requests: z.array(reportRequestSchema).default([]), client: reportClientSchema.optional(),
  /** The page website feedback was sent from. */
  page: reportPageContextSchema.optional(),
  /** Filed since people were told that staff can read the words of their searches (session-steps.ts). Not in a reporter's view. */
  searchWords: z.literal(true).optional(),
  /** Why o11 filed an automatic report. Staff only: it can count other workspaces. */
  staff: reportFilingSchema.optional() });
export const reportSummarySchema = z.object({ id: z.uuid(), kind: reportKindSchema, status: reportStatusSchema,
  revision: z.number().int().positive(), reason: z.string(), intent: z.string().nullable(), organizationId: z.string().optional(),
  cardId: z.uuid(), reporterId: z.string().optional(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  publicResolution: z.string().nullable(), outcome: reportOutcomeSchema, invocationCount: z.number().int().nonnegative(),
  workspaceName: z.string().nullable().optional(), workspaceLogo: z.string().nullable().optional(), cardName: z.string().nullable().optional(), reporterName: z.string().nullable().optional() });
export const reportEventSchema = z.object({ id: z.uuid(), kind: z.enum(['created', 'context_added', 'moderated']),
  createdAt: z.iso.datetime(), actorType: z.enum(['agent', 'person', 'staff']), message: z.string().nullable(),
  status: reportStatusSchema.optional(), revision: z.number().int().positive(), outcome: reportOutcomeSchema.optional(),
  internalNote: z.string().nullable().optional(), actorId: z.string().optional(), actorEmail: z.string().optional() });
export const reportDetailSchema = reportSummarySchema.extend({
  /** The create_report or add_report_info request this answers, as sent or generated; absent on reads. */
  requestId: z.uuid().optional(), evidence: reportEvidenceSchema, history: z.array(reportEventSchema),
  historyCursor: z.string().nullable().default(null),
  /** Worked out from the evidence on every read; never stored. */
  diagnosis: z.array(reportDiagnosisSchema).default([]),
  /** What o11 changed in the request to accept it, such as a toolIds entry it left out; only on the answer to that request. */
  notes: z.array(z.string()).optional(),
  currentInvocations: z.array(reportInvocationSchema.extend({ observedAt: z.iso.datetime() })).default([]) });
export const reportPageSchema = z.object({ items: z.array(reportSummarySchema), cursor: z.string().nullable(), total: z.number().int().nonnegative() });
export const reportAdminListSchema = listReportsSchema.extend({ action: z.literal('report.list'),
  organizationId: z.string().min(1).max(200).optional(), cardId: z.uuid().optional(), search: z.string().trim().max(200).default('') });
export const reportAdminUpdateSchema = z.strictObject({ action: z.literal('report.update'), id: z.uuid(), requestId: z.uuid(),
  expectedRevision: z.number().int().positive(), status: reportStatusSchema,
  publicResolution: text(4000).optional(), internalNote: text(4000).optional(), outcome: reportOutcomeSchema.optional() })
  .refine(value => !!value.publicResolution || !!value.internalNote, { message: 'Explain this moderation update.', path: ['internalNote'] })
  .refine(value => value.status !== 'needs_info' || !!value.publicResolution,
    { message: 'Explain what information the reporter should provide.', path: ['publicResolution'] })
  .refine(value => !['resolved', 'dismissed'].includes(value.status) || !!value.publicResolution && !!value.outcome && value.outcome !== 'none',
    { message: 'A closed report needs a public explanation and outcome.', path: ['publicResolution'] });
export const reportAdminGetSchema = getReportSchema.extend({ action: z.literal('report.get') });
/** Staff only: the reporter's session, how each failed call ran, and how far the failure goes (report-session.ts). */
export const reportAdminSessionSchema = z.strictObject({ action: z.literal('report.session'), id: z.uuid() });
/** Staff only, one at a time, and audited: what one call or refused request in the report really held. */
export const reportAdminContentSchema = z.strictObject({ action: z.literal('report.content'), id: z.uuid(), callId: z.uuid().optional(), requestId: z.uuid().optional() })
  .refine(value => !!value.callId !== !!value.requestId, { message: 'Name one callId or one requestId.', path: ['callId'] });
export const reportGroupings = ['cause', 'tool', 'code'] as const;
/** Staff only. `cause` is one refusal or provider status on one tool; `tool` and `code` are wider. */
export const reportAdminGroupsSchema = z.strictObject({ action: z.literal('report.groups'), by: z.enum(reportGroupings).default('cause'),
  status: listReportsSchema.shape.status, kind: listReportsSchema.shape.kind, search: z.string().trim().max(200).default(''),
  limit: z.number().int().min(1).max(200).default(50), offset: z.number().int().min(0).max(100_000).default(0) });
export const reportGroupPageSchema = z.object({ total: z.number().int().nonnegative(), reports: z.number().int().nonnegative(),
  items: z.array(z.object({ automatic: z.boolean(), code: z.string().nullable(), upstreamStatus: z.string().nullable(), toolId: z.string().nullable(),
    count: z.number().int().positive(), workspaces: z.number().int().positive(), firstAt: z.iso.datetime(), lastAt: z.iso.datetime(),
    latestReason: z.string(),
    /** The newest reports in the group, at most 100, with what an update needs. */
    reports: z.array(z.object({ id: z.uuid(), revision: z.number().int().positive(), status: reportStatusSchema,
      organizationId: z.string(), workspaceName: z.string().nullable() })) })) });
export const reportAdminInputSchema = z.discriminatedUnion('action', [reportAdminListSchema, reportAdminGroupsSchema,
  reportAdminGetSchema, reportAdminSessionSchema, reportAdminContentSchema, reportAdminUpdateSchema]);
export const reportOperationSchemas = { create_report: createReportSchema, get_report: getReportSchema,
  list_reports: listReportsSchema, add_report_info: addReportInfoSchema };
/** The least a report needs, said in one line wherever a request is refused. */
export const reportInputHint = 'Send {"reason":"what went wrong"}. Everything else is optional: since, runId, invocationIds, intent, kind (feedback or dispute).';
export const reportReasonInstructions = 'When the user asks you to report something to o11, file it right away in their words; you do not need to prove a defect first. On your own initiative, report only a confirmed defect: your input and tool choice were right, and the receipt shows the failure or it happens again. Unprompted, expected outcomes are not defects: no match, empty results, or an input error you caused and fixed. File one report per distinct problem, not per retry. Say what you expected and what happened; leave the cause unknown unless the evidence shows it. o11 attaches the evidence: o11 report "what went wrong" attaches this connection\'s calls and refused operations on this card from the last 30 minutes, up to 100 each; add --since 2h for a longer window, -r RUN_UUID for one run, or --invocation ID for one call. MCP and JSON callers send reason alone, with optional since, runId or invocationIds. The answer has diagnosis: what o11 read from the evidence, and the step that fixes it when there is one. Never paste conversations, prompts, credentials or provider output. Do not spend only to file a report. Continue other work.';
export const reportOperationDescriptions = {
  create_report: `${reportReasonInstructions} reason alone is enough: no cardId or call lookup, recent calls attach by themselves, and a reference o11 cannot use is left out with a note. kind defaults to feedback; dispute (unusable results) needs owned invocationIds. requestId is optional; reuse the returned one only for an identical retry. No refund.`,
  get_report: 'Read this connection and card’s report, original evidence, diagnosis and current invocation summaries. Follow historyCursor with the same report ID for older public updates. Internal staff notes are private.',
  list_reports: 'List this connection and card’s reports. Follow cursor for more.',
  add_report_info: 'Add a redacted reply or owned evidence to an existing report. requestId is optional: o11 generates one and returns it; reuse it only for an identical retry. Supply the current expectedRevision.',
};
export type CreateReport = z.infer<typeof createReportSchema>;
export type ReportClient = z.infer<typeof reportClientSchema>;
export type ReportDiagnosis = z.infer<typeof reportDiagnosisSchema>;
export type ReportEvidence = z.infer<typeof reportEvidenceSchema>;
export type ReportDetail = z.infer<typeof reportDetailSchema>;
export type ReportStatus = z.infer<typeof reportStatusSchema>;
