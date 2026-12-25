import { z } from 'zod';

/**
 * Facts a report carries beside its calls and refused requests. Everything here is optional and additive: older reports
 * parse without them, and an older client drops what it does not know.
 *
 * `staff` objects hold what only o11 staff may read: internal error words, routing and other workspaces' counts. The
 * wallet removes every one of them before a reporter reads a report (reports/staff-fields.ts), whatever they hold.
 */
export const reportInputTypes = ['string', 'number', 'boolean', 'array', 'object', 'null'] as const;
/**
 * One field the tool's own schema declares. `size` is characters of text, items of a list or keys of an object. `value`
 * is kept only for a boolean and for an option the schema lists; the report holds no other input value.
 */
export const reportInputFieldSchema = z.object({ name: z.string().max(100), in: z.enum(['path', 'query', 'body']),
  type: z.enum(reportInputTypes), size: z.number().int().nonnegative().optional(),
  value: z.union([z.boolean(), z.string().max(80), z.number()]).optional() });
export const reportInputShapeSchema = z.object({ fields: z.array(reportInputFieldSchema).max(40),
  /** Declared fields beyond the first 40. */
  more: z.number().int().positive().optional(),
  /** Declared as required and not sent. */
  missing: z.array(z.string().max(100)).max(20).default([]),
  /** Fields the schema does not declare. Counted, never named: a name can be anything the caller typed. */
  undeclared: z.number().int().nonnegative().default(0) });

/** Why o11 left a backup out of a call, as staff read it. */
export const skippedBackupReasons: Readonly<Record<string, string>> = {
  price_unread: "its price couldn't be read", not_at_gateway: "no longer at its gateway", contract_on_hold: "its contract is on hold",
  contract_unread: "its contract couldn't be read", above_hold: "would cost more than was set aside", request_not_carried: "can't carry the whole request",
  account_not_set_up: "the o11 account it runs on isn't set up", not_counted: "couldn't be counted when the money was set aside",
};
/** A backup o11 left out of a call for a reason of its own, such as a price it could not read, and went on to the next. */
export const skippedBackupSchema = z.object({ toolId: z.string().max(250), fault: z.string().max(40) });
export const reportCallStaffSchema = z.object({
  /** Requests o11 sent for this call, when the route counted them. */
  attempts: z.number().int().nonnegative().optional(),
  /** The tool a failing route moved from and to, and how many times it moved. */
  fallback: z.object({ switches: z.number().int().nonnegative().optional(), from: z.string().max(250).optional(), to: z.string().max(250).optional() }).optional(),
  skippedBackups: z.array(skippedBackupSchema).max(10).optional(),
  /** Its place in a route that tries several tools. */
  route: z.object({ callId: z.uuid(), step: z.number().int().nonnegative().optional() }).optional(),
  gateway: z.string().max(60).optional(),
  /** The listing revision the call was priced from, and the catalog revision of the route that ran it. */
  listingRevision: z.string().max(120).optional(), catalogRevision: z.string().max(120).optional(),
  /** How the charge was settled: catalog, provider, operator or none. */
  settlementBasis: z.string().max(40).optional(),
  /** What o11 took the provider's answer to mean. */
  providerOutcome: z.string().max(40).optional(),
  input: reportInputShapeSchema.optional() });

export const reportRequestStaffSchema = z.object({
  /** The typed refusal reason beneath the public code, and o11's own message with the caller's input masked. */
  reason: z.string().max(80).optional(), message: z.string().max(500).optional(),
  /** Why o11 couldn't serve the tool: the reason saved where it is held, which the caller is never told. */
  cause: z.string().max(500).optional(),
  /** The tool the refusal named to call instead. */
  alternativeToolId: z.string().max(250).optional(),
  clientApp: z.string().max(40).optional(), durationMs: z.number().int().nonnegative().optional(),
  input: reportInputShapeSchema.optional() });

/** Why o11 filed a report itself, and how far the cause had spread when it did. */
export const reportTriggers = ['repeats', 'o11_fault', 'workspaces', 'unknown_call', 'issue'] as const;
export const reportFilingSchema = z.object({ trigger: z.enum(reportTriggers), repeats: z.number().int().positive().optional(),
  workspaces: z.number().int().positive().optional() });

/** What the website adds to feedback: a page address with no query string or personal ID, and the browser it ran in. */
export const reportPageContextSchema = z.object({ path: z.string().max(300), appVersion: z.string().max(60).optional(),
  browser: z.string().max(80).optional(), screen: z.string().max(40).optional(),
  /** References of server errors this page received, which name the same error in o11's logs. */
  errorIds: z.array(z.uuid()).max(5).default([]),
  /**
   * Every failed attempt behind those errors, oldest first: a page that retries gets a new reference each time, and o11's own
   * report may hold an earlier one. `path` is the API procedure, never an address.
   */
  errors: z.array(z.object({ id: z.uuid(), path: z.string().max(100).optional(), at: z.iso.datetime() })).max(20).optional(),
  /** Pages opened and named actions before the feedback, oldest first: names and times, never what was typed or clicked on. */
  trail: z.array(z.object({ at: z.iso.datetime(), event: z.string().max(60).optional(), path: z.string().max(300).optional() })).max(50).optional() });

export type ReportInputShape = z.infer<typeof reportInputShapeSchema>;
export type ReportCallStaff = z.infer<typeof reportCallStaffSchema>;
export type ReportRequestStaff = z.infer<typeof reportRequestStaffSchema>;
export type ReportFiling = z.infer<typeof reportFilingSchema>;
export type ReportTrigger = ReportFiling['trigger'];
export type ReportPageContext = z.infer<typeof reportPageContextSchema>;
