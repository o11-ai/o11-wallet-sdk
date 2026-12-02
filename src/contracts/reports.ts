import { invocationReferenceSchema, invocationShortIdSchema } from "./invocation-lifecycle.js";
import { z } from 'zod';
import { resultOutcomeSchema } from './receipts.js';
import { reportKinds, reportStatuses } from './report-values.js';
import { executionFailureSchema } from './invocation-lifecycle.js';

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
/** Like call's idempotencyKey: o11 generates one when omitted and returns it, for an identical retry. */
const requestIdSchema = z.uuid().optional();
export const createReportSchema = z.strictObject({ requestId: requestIdSchema, kind: reportKindSchema,
  reason: text(4000), intent: text(2000).optional(), ...references,
}).refine(value => value.kind !== 'dispute' || value.invocationIds.length > 0,
  { message: 'A dispute needs at least one invocation from this connection and card.', path: ['invocationIds'] });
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
  error: z.string().max(1000).nullable().optional(), upstreamStatus: z.string().regex(/^\d{3}$/).optional() });
export const reportRequestSchema = z.object({ requestId: z.uuid(), operation: z.string(), outcome: z.string().optional(),
  errorCode: z.string().optional(), runId: z.uuid().optional(), callId: z.uuid().optional() });
export const reportEvidenceSchema = z.object({ discoverQueries: z.array(z.string()), requestIds: z.array(z.uuid()),
  searchIds: z.array(z.uuid()), toolIds: z.array(z.string()), invocations: z.array(reportInvocationSchema),
  runs: z.array(z.object({ runId: z.uuid(), attachedCount: z.number().int().nonnegative().max(20),
    truncated: z.boolean() })).default([]),
  windows: z.array(z.object({ since: z.string(), from: z.iso.datetime(), to: z.iso.datetime(),
    attachedCount: z.number().int().nonnegative(), requestCount: z.number().int().nonnegative(), truncated: z.boolean() })).default([]),
  requests: z.array(reportRequestSchema).default([]) });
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
export const reportAdminInputSchema = z.discriminatedUnion('action', [reportAdminListSchema,
  reportAdminGetSchema, reportAdminUpdateSchema]);
export const reportOperationSchemas = { create_report: createReportSchema, get_report: getReportSchema,
  list_reports: listReportsSchema, add_report_info: addReportInfoSchema };
export const reportReasonInstructions = 'Report a problem once you have confirmed it is a real defect: your input and tool choice were right, and the receipt shows the failure or it happens again. Expected outcomes are not defects: no match, empty results, or an input error you caused and fixed. File one report per distinct problem, not per retry, at the end of the task or when it blocks you. Say what you expected and what happened; leave the cause unknown unless the evidence shows it. o11 attaches the evidence: o11 report -t "what went wrong" attaches this connection\'s calls and refused operations on this card from the last 30 minutes, up to 100 each; add --since 2h for a longer window, -r RUN_UUID for one run, or --invocation ID for one call. MCP and JSON callers send reason with optional since, runId or invocationIds. Never paste conversations, prompts, credentials or provider output. Do not spend only to file a report. Continue other work.';
export const reportOperationDescriptions = {
  create_report: `${reportReasonInstructions} Use feedback for catalog, setup or platform problems; dispute for unusable results after checking the inputs and tool. requestId is optional: o11 generates one and returns it; reuse it only for an identical retry. Disputes require owned invocationIds. This does not issue a refund.`,
  get_report: 'Read this connection and card’s report, original evidence and current invocation summaries. Follow historyCursor with the same report ID for older public updates. Internal staff notes are private.',
  list_reports: 'List this connection and card’s reports. Follow cursor for more.',
  add_report_info: 'Add a redacted reply or owned evidence to an existing report. requestId is optional: o11 generates one and returns it; reuse it only for an identical retry. Supply the current expectedRevision.',
};
export type CreateReport = z.infer<typeof createReportSchema>;
export type ReportEvidence = z.infer<typeof reportEvidenceSchema>;
export type ReportDetail = z.infer<typeof reportDetailSchema>;
export type ReportStatus = z.infer<typeof reportStatusSchema>;
