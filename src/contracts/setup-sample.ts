import { isTaskSummary } from "./cli-version.js";

// Never attach source text. Only the optional paraphrase the user authorized may accompany the labels.
export function sharedSampleIntent(value: unknown) {
  if (typeof value !== "string") return;
  const sentence = value.trim();
  if (isTaskSummary(sentence) && !sentence.startsWith("-") && !/\d(?:[ ()–-]*\d){6}/.test(sentence)
    && !/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/i.test(sentence)) return sentence;
}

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
