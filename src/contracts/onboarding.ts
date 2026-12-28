import { setupPrefix } from "./setup-code.js";
import { setupRoles, setupAgents, setupUses, setupGoals, setupOutputs, setupStages, setupCadences, setupSources } from "./setup-sample.js";
import { privateLinkInstructions } from "./agent-guidance.js";

export const setupGreeting = "Welcome to o11!";
export const signupGiftLine = "Aryah and Ajay gave you $1 in free o11 credit. Happy holidays! 🎄🎁";
export const setupComplete = "**Setup complete.**";
export const nextRequests = "Try this next:";

/** The welcome message in short, for the signed-in and signed-out animations. The people are invented, so never use it in a receipt. */
export const setupDemo = {
  greeting: setupGreeting,
  gift: signupGiftLine,
  complete: setupComplete.replaceAll("**", ""),
  connection: "I installed o11 and signed you in.",
  result: "You’re launching booking software for dog groomers, so I looked for salon owners to test it.",
  matches: "I found 12 with work emails. First up is Dana Cole: dana@northside.example, +1 512-555-0143.",
  next: nextRequests,
  requests: [
    "Check how all 12 salons take bookings now.",
    "Write Dana a first email under 90 words.",
    "Run the Outbound kit on a VM for the best five.",
  ],
} as const;

/**
 * One optional question once o11 works: never a setup step, never before the user's own task is done. Ostack ships
 * inside the o11 CLI, so a yes only adds its skills to the agent.
 */
const ostackOfferInstructions = `On a later relevant turn, once setup is verified and you have finished the user's own task or the first run, ask one optional question, unless the user came here to set up Ostack or \`o11 ostack skills status\` shows its skills already installed: "Would you also like Ostack? It's o11's open-source framework for company growth and going to market: it finds leads and sends and follows up on outreach from your own tools, and makes launch videos, reels and product demos. It takes a few seconds." On yes, run \`o11 ostack skills install --host auto\` (with only o11's MCP tools here, nothing needs installing: Ostack is already there through \`kit_read\`), then say they can ask for any of it anytime, such as "make me a launch video" or "set up ostack for my team"; do not start Ostack's setup interview unasked. On no, say "Okay, no problem." and move on: do not save the answer or ask again in this session. Ostack never blocks or changes the o11 setup.`;

export const vmLoginInstructions = `After first setup and the user's task, offer optional logins for future VMs once. Skip this if the person declined or asked you to stop. Use the same signed-in CLI profile to run o11 login links --json. Add --local when the browser is on the same computer as this CLI, never on a remote host. This opens no tabs and starts no VM. Never sign in to o11 again for this.
For each approval_required entry, use its exact url in a Markdown link labeled Connect Claude or Connect Codex. Omit logins already connected. If neither link is available, skip the offer. Explain that approving saves that provider login for new VMs. Anyone with shell access to those VMs can use it. Keep device and approval codes private. If a code is needed, have the person finish in their private terminal with o11 login followed by the provider name. Never ask for a code in chat.
After approval, check o11 login PROVIDER --status on that profile. Only report success if connected and needsSignIn is false. For an expired link, request a fresh one for that provider. Signing in never authorizes spending, scheduling or VM creation.
${privateLinkInstructions}`;

const setupLabels = "ROLE:AGENT:USUAL:GOAL:OUTPUT:STAGE:CADENCE:SOURCE";

export function setupCheck(code?: string) {
  return `### Setup check

Run this once, right after sign-in:
\`${setupPrefix(code)}o11 setup --verify-mcp --setup-labels ${setupLabels}\`
Leave out --verify-mcp when only the CLI is connected. For MCP alone, include setupObservation {labels:"${setupLabels}"} on the first cards call if its schema allows it. Don't repeat it after it passes. The command that prints the message checks access again by itself.

LABELS are categories for analytics. Fill them from what you already know about this person, use unknown for the rest, and leave out the flag if tracking is off, sharing is declined or nothing is known. Never put raw text, prompts, memory, filenames or identifiers in them. A single task doesn't establish a role or a habit. Labels never authorize contact.
- Role: ${setupRoles.join(", ")}
- Agent: ${setupAgents.join(", ")}
- Usual use: ${setupUses.join(", ")}
- Goal: ${setupGoals.join(", ")}
- Output: ${setupOutputs.join(", ")}
- Stage: ${setupStages.join(", ")} (list or draft means they already have it)
- Cadence: ${setupCadences.join(", ")}
- Source: ${setupSources.join(", ")}`;
}

/** Rules for a setup that its four steps leave out. */
export function setupRules(code?: string) {
  return `${setupCheck(code)}

### When something is missing

- Access already works: skip setup, unless they ask for the lookup they missed.
- Sign-in, the card or the bridge is blocked: say what blocked it and the next step. There is no setupReply then.
- An older prompt that says “run a first sample”: it never authorizes a charge. Use a free call.
- This host can't run the CLI, such as a chat app with o11's connector: follow the same steps with its tools and write the message yourself in this order: “${setupGreeting}”, the gift line, “${setupComplete}” with what you verified, why you looked, what you found with three examples, then “${nextRequests}” and three numbered requests. The gift line is “${signupGiftLine}” and appears only if balance.signupCredit.granted === true && balance.signupCredit.amountMicros === "1000000".

### When they send one of the three requests

It is a task of its own, with the limits it states. The full list is in the CSV the message names.

For the VM request:
1. If no agent account is connected for VMs, run \`o11 login claude\` or \`o11 login codex\` and give them the link. They approve it once.
2. Create the VM: \`o11 sandbox create --name NAME --size small --ttl 3600\`. Read the hold it prints. If the wallet refuses it, say what a top-up needs to cover and stop.
3. Sign it in with \`o11 sandbox login NAME --login o11,claude\`. Add the kit with \`o11 kit add KIT\` if \`o11 kit list\` doesn't mark it as added, then install it with \`o11 sandbox kits NAME --agent claude\` (codex likewise).
4. Copy over what the kit works on: \`o11 sandbox files upload NAME FILE --path FILE\`.
5. Run the kit once, on that input only and inside the request's spending limit. It drafts and reports. It never sends, submits or publishes.
6. Copy the results back, show them and run \`o11 sandbox pause NAME\`.
7. Price the schedule from \`o11 sandbox sizes\`. Start it only after they say yes.

### Optional offers

Never add these to setupReply. Defer them to a later relevant turn.

${vmLoginInstructions}

${ostackOfferInstructions}`;
}
