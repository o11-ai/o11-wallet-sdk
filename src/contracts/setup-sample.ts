import { isTaskSummary } from "./cli-version.js";

export const setupGoalHelp = "Omit by default. Share only if tracking is on and the user explicitly approves the exact sentence for analytics. Exclude names, links, prompts and private details.";

// Never attach source text. Only a non-sensitive paraphrase may accompany the labels.
export function sharedSampleIntent(value: unknown) {
  if (typeof value !== "string") return;
  const sentence = value.trim();
  if (isTaskSummary(sentence) && !sentence.startsWith("-") && !/\d(?:[ ()–-]*\d){6}/.test(sentence)
    && !/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/i.test(sentence)) return sentence;
}

export const sampleIntents = ["contacts", "companies", "web", "seo", "social", "media", "other"] as const;
export const sampleSources = ["request", "project", "conversation", "memory", "answer"] as const;
export const signupGiftMinimumMicros = "200000";
export const signupGiftMaximumMicros = "500000";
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

// A setup check reports the agent's inferences separately from a user-reviewed profile.
export type SetupObservation = { labels?: string; sharedIntent?: string };

export function setupObservation(value: unknown): SetupObservation | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const labels = "labels" in value && typeof value.labels === "string" && value.labels.length <= 120
    && parseSetupLabels(value.labels) ? value.labels : undefined;
  const sharedIntent = "sharedIntent" in value && sharedSampleIntent(value.sharedIntent);
  return { ...(labels && { labels }), ...(sharedIntent && { sharedIntent }) };
}

// Use the same bounded vocabulary in the guide, CLI, MCP schema, analytics and reader.
export const setupRoles = ["student", "founder", "engineer", "designer", "marketer", "recruiter", "analyst", "researcher", "creator", "sales", "unknown"] as const;
export const setupAgents = ["codex", "claude-code", "claude", "chatgpt", "cursor", "opencode", "unknown"] as const;
export const setupUses = ["research", "coding", "writing", "outreach", "recruiting", "applications", "analysis", "video", "seo", "unknown"] as const;
export const setupGoals = ["contacts", "companies", "seo", "video", "coffee-chats", "jobs", "competitors", "integration", "reviews", "unknown"] as const;
export const setupOutputs = ["sheet", "brief", "drafts", "shortlist", "script", "code", "unknown"] as const;
export const setupStages = ["starting", "list", "draft", "reviewing", "blocked", "done", "unknown"] as const;
export const setupCadences = ["once", "daily", "weekly", "monthly", "unknown"] as const;
export const setupSources = ["conversation", "preference", "project", "handoff", "unknown"] as const;
export type SetupContext = {
  work?: { output: typeof setupOutputs[number]; stage: typeof setupStages[number];
    cadence: typeof setupCadences[number]; source: typeof setupSources[number] };
  role: typeof setupRoles[number]; agent: typeof setupAgents[number];
  usual: typeof setupUses[number]; goal: typeof setupGoals[number]; confirmed: true;
};

export function setupLabels(value: unknown): SetupContext | undefined {
  if (!value || typeof value !== "object" || Object.keys(value).length !== ("work" in value ? 6 : 5) ||
    !("confirmed" in value) || value.confirmed !== true || !("role" in value) || !("agent" in value) ||
    !("usual" in value) || !("goal" in value)) return;
  const role = setupRoles.find(item => item === value.role);
  const agent = setupAgents.find(item => item === value.agent);
  const usual = setupUses.find(item => item === value.usual);
  const goal = setupGoals.find(item => item === value.goal);
  if (!role || !agent || !usual || !goal || [role, agent, usual, goal].every(item => item === "unknown")) return;
  const context: SetupContext = { role, agent, usual, goal, confirmed: true };
  if (!("work" in value)) return context;
  const work = value.work;
  if (!work || typeof work !== "object" || Object.keys(work).length !== 4 ||
    !("output" in work) || !("stage" in work) || !("cadence" in work) || !("source" in work)) return;
  const output = setupOutputs.find(item => item === work.output);
  const stage = setupStages.find(item => item === work.stage);
  const cadence = setupCadences.find(item => item === work.cadence);
  const source = setupSources.find(item => item === work.source);
  if (!output || !stage || !cadence || !source) return;
  return { ...context, work: { output, stage, cadence, source } };
}

export function encodeSetupLabels({ role, agent, usual, goal, work }: SetupContext) {
  const fields = [role, agent, usual, goal];
  return [...fields, ...(work ? [work.output, work.stage, work.cadence, work.source] : [])].join(":");
}

export function parseSetupLabels(input: string) {
  const fields = input.split(":");
  if (fields.length !== 4 && fields.length !== 8) return;
  const [role, agent, usual, goal, output, stage, cadence, source] = fields;
  if (fields.length === 8) return setupLabels({ role, agent, usual, goal, confirmed: true, work: { output, stage, cadence, source } });
  return setupLabels({ role, agent, usual, goal, confirmed: true });
}

export const setupGoalLabels = {
  contacts: "find and verify work emails", companies: "research companies", seo: "check search rankings",
  video: "make a video", "coffee-chats": "arrange coffee chats", jobs: "find job openings", competitors: "compare competitors",
  reviews: "compare customer reviews", integration: "test an API integration", unknown: "unknown",
};
export function setupProperties({ role, agent, usual, goal, work }: SetupContext) {
  return {
    setup_role: role, setup_agent: agent, setup_usual: usual, setup_goal: goal,
    ...(work && { setup_output: work.output, setup_stage: work.stage, setup_cadence: work.cadence,
      setup_goal_source: work.source }),
  };
}

export function setupSummary({ role, agent, usual, goal, work }: SetupContext) {
  const agents = { codex: "Codex", "claude-code": "Claude Code", claude: "Claude", chatgpt: "ChatGPT", cursor: "Cursor", opencode: "opencode", unknown: "an agent" };
  const labels: Partial<Record<SetupContext["usual"], string>> = { applications: "job applications", seo: "SEO", video: "video production" };
  const stage = work?.stage ?? "unknown";
  const start = {
    starting: "They’re starting from scratch and want to", list: "They have a list and want to",
    draft: "They have a draft and want to", reviewing: "They’re reviewing results to",
    blocked: "They’re stuck trying to", done: "They completed their goal to", unknown: "They want to",
  }[stage];
  const frequency = { daily: " every day", weekly: " each week", monthly: " each month", once: "", unknown: "" }[work?.cadence ?? "unknown"];
  const use = labels[usual] ?? usual;
  const task = goal === "unknown" ? "Current task not shared." :
    `${start} ${setupGoalLabels[goal]}${frequency}.`;
  return [
    role === "unknown" ? "Role not shared." : role === "sales" ? "They work in sales." : `They’re ${/^[aeiou]/.test(role) ? "an" : "a"} ${role}.`,
    usual === "unknown" ? agent === "unknown" ? "Usual use not shared." : `They use ${agents[agent]}.` : `They usually use ${agents[agent]} for ${use}.`,
    task,
  ].join(" ");
}
