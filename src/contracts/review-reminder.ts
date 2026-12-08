/**
 * The one line a paid call's result carries (`review`) asking for a review of the tool that served it. Every surface
 * sees it without a skill file: MCP and HTTP results, and the CLI's printed receipt (old versions print it whole).
 * A batch (steps, several calls) carries one line naming each tool once, not one per element.
 */
const lead = "When done, review ", tail = " once (rate_results reviews: toolId, achieved, stars, useCase; MCP feedback rate; CLI o11 review).";
export const reviewReminder = (tools: readonly string[]) => `${lead}${tools.join(", ")}${tail}`;

/** The tools a reminder built by `reviewReminder` names; empty for any other text. */
export const reminderTools = (line: unknown) => typeof line === "string" && line.startsWith(lead) && line.endsWith(tail)
  ? line.slice(lead.length, -tail.length).split(", ").filter(Boolean) : [];

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Removes the reminder from each element (a receipt, or a step `{ receipt }`) and returns one line naming every tool
 * once, or no line when none was paid.
 */
export function liftReviewReminders<T>(elements: readonly T[]): { elements: T[]; review?: string } {
  const tools: string[] = [];
  const strip = (receipt: unknown) => {
    const named = isRecord(receipt) ? reminderTools(receipt.review) : [];
    if (!named.length) return receipt;
    for (const tool of named) if (!tools.includes(tool)) tools.push(tool);
    const { review: _review, ...rest } = receipt as Record<string, unknown>;
    return rest;
  };
  const stripped = elements.map(element => isRecord(element) && isRecord(element.receipt)
    ? { ...element, receipt: strip(element.receipt) } as T : strip(element) as T);
  return { elements: stripped, ...(tools.length ? { review: reviewReminder(tools) } : {}) };
}
