import { z } from "zod";

/**
 * What a call, quote, list step or inspect of a tool o11 replaced answers with, in one shape on MCP, HTTP, the CLI and
 * the SDK: the public code TOOL_REPLACED, a sentence, `replacedToolId` and `replacement`. Nothing ran and nothing was
 * charged. The same request always answers the same way, so a caller switches tools instead of retrying.
 */
export const TOOL_REPLACED = "TOOL_REPLACED";

const offeredTool = z.object({
  toolId: z.string(),
  name: z.string(),
  /** In the tool's own billing words, such as "$0.01 / result" or "Free". Absent when only a quote can tell. */
  priceText: z.string().optional(),
  /** The price of one call in USD micros, only when every call costs the same. */
  priceMicros: z.string().regex(/^\d+$/).optional(),
});

const field = z.string();
/**
 * What changes in the request, field by field, named by place (`body.email`, `queryParams.page`). Read from both
 * contracts; only a new name comes from a person at o11, because a similar name proves nothing.
 */
export const toolInputChangesSchema = z.object({
  /** The request you send today works unchanged. */
  same: z.boolean(),
  /** Every field the new tool needs. */
  required: z.array(field),
  /** Its other fields. */
  optional: z.array(field).optional(),
  /** The same value under another name: old field to new field. With nothing in add, drop or check, this is all that changes. */
  rename: z.record(field, field).optional(),
  /** Needed by the new tool, and not needed or not known by the old one. */
  add: z.array(field).optional(),
  /** Taken by the old tool, and not known by the new one. */
  drop: z.array(field).optional(),
  /** The same name with another type, set of choices, limit or default, or a place (`body`) with other rules across its fields. */
  check: z.array(field).optional(),
});
export type ToolInputChanges = z.infer<typeof toolInputChangesSchema>;

export const toolReplacementSchema = z.object({
  provider: z.string(),
  /** The tool to call instead. Null when this provider has no tool that does the same job. */
  toolId: z.string().nullable(),
  /**
   * How o11 knows it does the same job. named: a person at o11 chose this tool. same_endpoint: the provider is the
   * company behind the replaced tool and sells the same endpoint itself. none: o11 knows no tool that does the job.
   */
  match: z.enum(["named", "same_endpoint", "none"]),
  name: z.string().optional(),
  priceText: offeredTool.shape.priceText,
  priceMicros: offeredTool.shape.priceMicros,
  /** How to turn a request for the old tool into one for `toolId`. Absent when a contract does not say its fields. */
  inputs: toolInputChangesSchema.optional(),
  /** Whether this caller can call `toolId` now. */
  available: z.boolean(),
  unavailableReason: z.string().optional(),
  /**
   * With no match: what the provider does sell, so a caller can judge for itself. With a `toolId` that cannot be called
   * now: other IDs of the replaced tool's own operation that can.
   */
  otherTools: z.array(offeredTool).optional(),
});
export type ToolReplacement = z.infer<typeof toolReplacementSchema>;
export type OfferedTool = z.infer<typeof offeredTool>;

/** The fields beside the message of a TOOL_REPLACED answer. */
export const replacedToolSchema = z.object({ replacedToolId: z.string(), replacement: toolReplacementSchema });
export type ReplacedTool = z.infer<typeof replacedToolSchema>;

/**
 * A tool that still works and will answer TOOL_REPLACED from `stopsAt` on. Every call, quote and inspect of it carries
 * this beside its ordinary answer, so an unattended run can be moved in time. It changes nothing about the call or its price.
 */
export const TOOL_LEAVING = "TOOL_LEAVING";
export const toolNoticeSchema = z.object({
  code: z.literal(TOOL_LEAVING),
  message: z.string(),
  toolId: z.string(),
  stopsAt: z.iso.datetime(),
  /** The tool to move to, when o11 named one. Inspect the leaving tool for its price and fields. */
  replacementToolId: z.string().optional(),
  /** On quote and inspect: what replaces it, with price and fields. */
  replacement: toolReplacementSchema.optional(),
});
export type ToolNotice = z.infer<typeof toolNoticeSchema>;

/** Reads a TOOL_REPLACED error body, from any transport. */
export function replacedTool(body: unknown): ReplacedTool | undefined {
  if (typeof body !== "object" || body === null || !("error" in body) || body.error !== TOOL_REPLACED) return undefined;
  const parsed = replacedToolSchema.safeParse(body);
  return parsed.success ? parsed.data : undefined;
}
