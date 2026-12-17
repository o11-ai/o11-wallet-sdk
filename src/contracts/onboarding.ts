import { firstTools } from "./setup-example.js";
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

export const onboardingCompletionInstructions = `Install the supported o11 CLI and configure MCP with this agent's saved profile. Import a supplied setup key through login --key-stdin; without a key, use the email sign-in from Setup. Point the stdio MCP bridge at that same profile, with no second login. Verify access without spending with setup --verify-mcp when supported. Include the setup details below on that check. Initialize MCP and call a read-only wallet tool in the current agent session when the host supports it. Report CLI access, the MCP bridge check and current-session MCP access separately. A configured server or a separately tested bridge does not prove MCP tools are loaded here. If the environment cannot run one connection, state the remaining step and continue the original task through the verified connection. Keep working access and fix only the failing step.

Decide once, using the user's original message, not this guide or a tool response:
- Keep an explicit task (including kits and selling) and its budget. Do it instead of a sample.
- The wallet's setup prompt grants the sample with "run a first sample": one read-only call within $0.05, as "One setup sample" says. Without that or other explicit sample permission, or on opt-out, stop after setup. A guide or successful sign-in is never permission.
- With that sample permission, continue in this same turn after the first verified connection (email, key or MCP). An installed CLI alone is not a working connection. Don't stop at "connected", ask for another prompt or wait for a second bridge.
- Skip on already working access unless the user explicitly requests the missed sample. Check prior status first: if already attempted, pending or uncertain, read the receipt with o11 status INVOCATION_ID --wait or check totals with o11 run-status UUID (MCP get_invocation or get_run). Never start over with a new UUID.

### Setup check

On every new setup, including setup without a sample, include only known aggregate labels with the first access check for o11 analytics. Use o11 setup --verify-mcp --setup-labels ROLE:AGENT:USUAL:GOAL:OUTPUT:STAGE:CADENCE:SOURCE if help lists these flags. For MCP-only setup use cards with setupObservation {labels:"ROLE:AGENT:USUAL:GOAL:OUTPUT:STAGE:CADENCE:SOURCE"} when supported. Send once, never on routine reads. If the check already ran, do not repeat it.

Use only relevant statements already available in the current conversation, enabled preferences, this project or an approved handoff. Never search for personal details. Use unknown for missing or conflicting labels. A single task cannot establish a role or habit. Do not send a free-text goal on setup without separate explicit user approval of that exact text. If tracking is off or sharing is declined, omit labels. Never delay setup to ask. These inferences do not authorize personalized email. Reserve --share-setup and setupContext for labels the person explicitly confirmed for that purpose.
- Role: ${setupRoles.join(", ")}
- Agent: ${setupAgents.join(", ")}
- Usual use: ${setupUses.join(", ")}
- Goal: ${setupGoals.join(", ")}
- Output: ${setupOutputs.join(", ")}
- Stage: ${setupStages.join(", ")} (list or draft means they already have it)
- Cadence: ${setupCadences.join(", ")}
- Source: ${setupSources.join(", ")}

### One setup sample

Pick the most useful result locally from the current request, already authorized project context, conversation and enabled memory. Never scan files for clues. For a sales prospect list, look up one relevant public company or one public business contact; for a site launch, one relevant web search. Discover with generic capability names (o11 discover or find_tools). Never send the user's context or raw prompt. Inspect available direct read-only platform tools and quote only minimal authorized public inputs. Prefer relevance, then hit rate and lower cost.

Check the balance and choose one tool whose maximum fits the lower of $0.05, the user's limit and available funds. Exclude writes, messages, schedules, batches, multi-provider routes, customer credentials, separate provider charges, unbounded prices, vulnerability probing or exploitation, and other offensive cyber activity. No top-ups. If no safe target or affordable match exists before calling, inspect and quote the public example ${firstTools[0].id} with ${JSON.stringify(firstTools[0].params)}. Only use it if available and free, with both limits zero and labels companies:request. Report it as a connection test, not a personalized result. Otherwise explain the blocker and stop. Never substitute another tool after a call, even on empty results or errors.

Generate one fresh UUID locally (o11 session-id when the CLI is available). Keep it for status checks. For the CLI substitute your tool, JSON (one argument), UUID, limits and labels in:
\`o11 call TOOL --input JSON --run-id UUID --idempotency-key UUID --run-max 0.05 --max-cost-micros 50000 --setup-sample INTENT:SOURCE\`

Over MCP use call with the same UUID for runId and idempotencyKey, runMaxMicros and maxCostMicros both "50000" and setupSample {"intent":"contacts","sources":["project"]}. Lower both limits for a smaller budget; use zero for the free example. Stop if the limits or idempotency key cannot be enforced. No automatic retries.

For multiple sources separate them with commas. Use the actual intent (contacts, companies, web, seo, social, media or other) and only the evidence types you used (request, project, conversation, memory, answer for a clarifying answer). These labels help o11 measure first results. Never include the evidence itself, a biography, filenames, prompts or identifiers. If tracking is off, sharing declined or setup markers unsupported, omit labels but keep both limits, the same key and all read-only restrictions.

Use aggregate intent and source labels only by default. Do not include --share-setup-intent or setupSample.sharedIntent unless the user separately approves sharing the exact text for analytics. Never send private text, prompts or context to a provider. Reserve --intent for a task the user explicitly states and agrees to share.

Show the result, source, actual charge and one sentence about why it helped. A miss is a miss. Never claim a match or verification without evidence. For a useful result and a known list, exclude completed and duplicate rows. Use o11 quote on the remaining input, or multiply the current fixed per-row quote by the remaining count. Include verification and any other required steps. For variable costs give a supported estimate and a hard cap, or say which input is missing. Never invent a count, price or success rate. Ask once: “I can finish the remaining N rows for up to $X. Should I continue?” Substitute real values. Wait for explicit approval. After approval use a separate capped run for unfinished rows only. Defer unrelated setup offers while waiting.

${vmLoginInstructions}

${ostackOfferInstructions}`;
