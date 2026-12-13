// Only labels can leave the agent. Never put the evidence itself in an analytics field.
export const sampleIntents = ["contacts", "companies", "web", "seo", "social", "media", "other"] as const;
export const sampleSources = ["request", "project", "conversation", "memory", "answer"] as const;
export const sampleLimitMicros = "50000";

export function sampleLabels(value: unknown) {
  if (!value || typeof value !== "object" || !("intent" in value) || !("sources" in value)) return;
  const intent = sampleIntents.find(item => item === value.intent);
  const raw = value.sources;
  if (!intent || !Array.isArray(raw) || !raw.length || raw.length > sampleSources.length) return;
  const sources = sampleSources.filter(item => raw.includes(item));
  if (sources.length !== raw.length) return;
  return { intent, sources };
}
