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

export const onboardingCompletionInstructions = `Install the supported o11 CLI and configure MCP with this agent's saved profile. Import a supplied setup key through login --key-stdin; without a key, use the email sign-in from Setup. Point the stdio MCP bridge at that same profile, with no second login. Verify access without spending with setup --verify-mcp when supported. Initialize MCP and call a read-only wallet tool in the current agent session when the host supports it. Report CLI access, the MCP bridge check and current-session MCP access separately. A configured server or a separately tested bridge does not prove MCP tools are loaded here. If the environment cannot run one connection, state the remaining step and continue the original task through the verified connection. Keep working access and fix only the failing step.

If the user supplied a task, continue it with its original filters, output and budget. Otherwise, after a first sign-in on this computer, do the first run below in the same turn, without asking which task. Skip it when saved access already worked before this setup, when the prompt is about selling on o11, or when the user said not to.

First run: work out who the user is from what you already know (their words, this project and its README, your memory and past conversations, their instructions file), then pick one small task that person would want done today and that o11's tools can finish. Say in one line what you picked and why. For example, for an investment banking student: ten bankers at firms they would target, each with a work email from the cheapest provider that finds it and a short coffee-chat email drafted from that banker's background. For a founder: ten leads for what they sell, with emails and an opening line. With nothing to go on, ask one short question first. Cap the whole task at $0.50: get one ID with \`o11 session-id\` and pass \`--run-id ID --run-max 0.50\` on every call (over MCP, the same runId with runMaxMicros 500000), so o11 stops the run there. Compare providers with \`o11 providers CAPABILITY --sort price\` and use the cheapest with a measured hit rate. If the wallet holds less than $0.50, shrink the task to fit instead of asking for a top-up. Show the finished result: the rows or drafts, their sources, misses, what it cost, and one next thing o11 could do. Drafts are drafts: never send email or post anything in the first run.

Later tasks follow the user's choice. Resolve tools from the live catalog and call them with provider inputs. Existing card and allowance limits apply; ask only for missing task inputs, not a spending limit for each call. Never promise that every named provider or output is available.

${ostackOfferInstructions}`;
