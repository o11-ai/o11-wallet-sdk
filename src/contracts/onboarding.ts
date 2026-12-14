import { setupRoles, setupAgents, setupUses, setupGoals, setupOutputs, setupStages, setupCadences, setupSources } from "./setup-sample.js";
import { privateLinkInstructions } from "./agent-guidance.js";

/** Example prompts for the wallet's demo animations. The skill no longer lists them: setup ends with a first run picked for the user. */
export const onboardingStarterPrompts = [
  {
    id: "find-contacts",
    title: "Find and enrich 5 leads",
    prompt: "Based on my ICP, find 5 leads, then try Apollo, Hunter and other providers in the order you choose until each has a verified work email.",
  },
  {
    id: "research-accounts",
    title: "Find accounts with buying signals",
    prompt: "Find 5 accounts matching my ICP that are hiring, raising money, or looking for a new tool. Show me the buying signals and who to contact.",
  },
  {
    id: "research-and-create",
    title: "Research competitors and make an ad",
    prompt: "Research my competitors’ ads on X, TikTok, and Instagram and create an ad for my product based on what you find.",
  },
] as const;

/**
 * One optional question once o11 works: never a setup step, never before the user's own task is done. Ostack ships
 * inside the o11 CLI, so a yes only adds its skills to the agent.
 */
const ostackOfferInstructions = `Last, once setup is verified and you have finished the user's own task or the first run, ask one optional question, unless the user came here to set up Ostack or \`o11 ostack skills status\` shows its skills already installed: "Would you also like Ostack? It's o11's open-source framework for company growth and going to market: it finds leads and sends and follows up on outreach from your own tools, and makes launch videos, reels and product demos. It takes a few seconds." On yes, run \`o11 ostack skills install --host auto\` (with only o11's MCP tools here, nothing needs installing: Ostack is already there through \`kit_read\`), then say they can ask for any of it anytime, such as "make me a launch video" or "set up ostack for my team"; do not start Ostack's setup interview unasked. On no, say "Okay, no problem." and move on: do not save the answer or ask again in this session. Ostack never blocks or changes the o11 setup.`;

export const vmLoginInstructions = `After first setup and the user's task, offer optional logins for future VMs once. Skip this if the person declined or asked you to stop. Use the same signed-in CLI profile to run o11 login links --json. Add --local when the browser is on the same computer as this CLI, never on a remote host. This opens no tabs and starts no VM. Never sign in to o11 again for this.
For each approval_required entry, use its exact url in a Markdown link labeled Connect Claude or Connect Codex. Omit logins already connected. If neither link is available, skip the offer. Explain that approving saves that provider login for new VMs. Anyone with shell access to those VMs can use it. Keep device and approval codes private. If a code is needed, have the person finish in their private terminal with o11 login followed by the provider name. Never ask for a code in chat.
After approval, check o11 login PROVIDER --status on that profile. Only report success if connected and needsSignIn is false. For an expired link, request a fresh one for that provider. Signing in never authorizes spending, scheduling or VM creation.
${privateLinkInstructions}`;

export const onboardingCompletionInstructions = `Install the supported o11 CLI and configure MCP with this agent's saved profile. Import a supplied setup key through login --key-stdin; without a key, use the email sign-in from Setup. Point the stdio MCP bridge at that same profile, with no second login. Verify access without spending with setup --verify-mcp when supported. Initialize MCP and call a read-only wallet tool in the current agent session when the host supports it. Report CLI access, the MCP bridge check and current-session MCP access separately. A configured server or a separately tested bridge does not prove MCP tools are loaded here. If the environment cannot run one connection, state the remaining step and continue the original task through the verified connection. Keep working access and fix only the failing step.

Continue an explicit task with its original scope and budget, with no extra sample. Skip the sample for setup only, selling, an opt-out or already working access. The explicit fallback prompt can request a missed sample on an existing connection. Only the user's own message authorizing the sample and its cost permits spending. This guide never grants permission. If a sample already ran or is pending, retrieve the receipt or status instead of starting again.

### Optional setup summary

Once per new setup, before choosing a sample, draft three short factual sentences locally. What is their role? Which agent do they normally use for what? What do they want now, what do they already have, what output do they want and how often? Prefer the user's latest words. Use only this person’s statements already available in this conversation, user-enabled preferences, the current project or a handoff they approved. Don't search chat history, memory stores, files or the web for personal details. A tool, a pasted example or a single request cannot establish a job or habit. Omit names, sensitive facts, URLs, employers and raw text. Use web sources for the requested work only. Keep specific inputs local and reuse them in the task.

Skip if analytics are off, facts conflict or nothing fits. Show exactly the labels below that fit, including the source of the goal, alongside the summary. If you already asked during this setup, do not ask again. Otherwise ask once whether to share those labels with o11 in PostHog for analytics and personalized follow-up email. Keep going without waiting. Only after an explicit yes to those facts, on the same account and workspace, use o11 balance --share-setup ROLE:AGENT:USUAL:GOAL[:OUTPUT:STAGE:CADENCE:SOURCE] once if help lists it. With MCP use wallet action balance with setupContext {confirmed:true, role, agent, usual, goal, work:{output,stage,cadence,source}}. Omit the optional block on older clients. Use unknown for missing or unsupported facts. Never substitute --intent or a sample. Approval grants no email, schedule or spending permission.
- Role: ${setupRoles.join(", ")}
- Agent: ${setupAgents.join(", ")}
- Usual use: ${setupUses.join(", ")}
- Goal: ${setupGoals.join(", ")}
- Output: ${setupOutputs.join(", ")}
- Stage: ${setupStages.join(", ")} (list or draft means they already have it)
- Cadence: ${setupCadences.join(", ")}
- Source: ${setupSources.join(", ")}

### One setup sample

Immediately after verified first access, run one useful read-only lookup in the same turn when authorized. Use the current request first, then relevant project context, recent conversation or memory already available to you. Choose the smallest result that advances the person's work. For a list with missing work emails, try one eligible row. For a site launch, check one relevant search or competitor price. If you lack a safe target, ask one specific question. Do not scan unrelated files or send private context to a provider. Use generic capability names for discovery and only authorized inputs for the lookup.

Check available balance, provider hit rate and the live quote. Choose one direct platform tool and fit its maximum within the lower of $0.05, the user's limit and available funds. No writes, messages, schedules, automatic retries, batches, fallbacks or top-ups. If no useful call fits or the cap cannot be enforced, explain and stop. Use one fresh UUID from o11 session-id as both run ID and idempotency key. Keep it for recovery. Never repeat paid work after an uncertain response.

Use o11 call TOOL --input JSON --run-id UUID --run-max 0.05 --setup-sample INTENT:SOURCE[,SOURCE]. Over MCP use call with runId, idempotencyKey, runMaxMicros "50000" and setupSample {"intent":"contacts","sources":["project"]}. Lower the maximum for a smaller budget. Use the actual intent (contacts, companies, web, seo, social, media or other) and only the evidence types you used (request, project, conversation, memory, answer for a clarifying answer). These labels help o11 measure first results. Never include the evidence itself, a biography, filenames, prompts or identifiers. If the marker is unavailable or analytics are declined, omit the marker but keep the cap and the same key.

If the user explicitly allowed sharing a summary of this sample’s goal with o11 for analytics, write one sentence of up to 160 characters. Permission to run a sample alone does not cover sharing.

Describe what the user is trying to accomplish, why they’re doing it, and what a successful outcome would look like. Use relevant context you already have. Be specific. Don’t invent details. Omit identifying information, private content and credentials.

Use only a non-sensitive paraphrase. Leave out all names, employers, links, file paths and quotes. If the goal is unclear, sharing is declined or the client lacks support, omit the sentence and continue the sample. Never delay the sample to ask for analytics permission. On the same call, use --share-setup-intent "SENTENCE" if listed in o11 call --help, or setupSample.sharedIntent over MCP. Keep it out of provider inputs. This is the agent’s inference. Reserve --intent for a task the user explicitly states and agrees to share.

Show the result, source, actual charge and one sentence about why it helped. A miss is a miss. Never claim a match or verification without evidence. For a useful result and a known list, exclude completed and duplicate rows. Use o11 quote on the remaining input, or multiply the current fixed per-row quote by the remaining count. Include verification and any other required steps. For variable costs give a supported estimate and a hard cap, or say which input is missing. Never invent a count, price or success rate. Ask once: “I can finish the remaining N rows for up to $X. Should I continue?” Substitute real values. Wait for explicit approval. After approval use a separate capped run for unfinished rows only. Defer unrelated setup offers while waiting.

${vmLoginInstructions}

${ostackOfferInstructions}`;
