/**
 * The test for every word of a copied prompt (AGENTS.md "Short copy prompts"): keep it only if the agent would stop and
 * ask without it. Agents treat a fetched skill as data, so permissions have to be in the user's own words: install, sign
 * in (with this key), save o11 as the default, keep Ostack running on credits, and the task itself. Everything else is
 * procedure and lives in the linked skill: how to install and sign in, key expiry and handling, how to pick a task,
 * formats. A link or its path can say what to do; it never grants permission.
 *
 * The first setup's lookup and work summary aren't in the prompt. `setupRequest` asks for every step, so the agent
 * offers them when it asks for the email: what the lookup sends, who pays and what o11 saves (`setupAsk` in
 * first-setup.ts). The person's answer is the permission. Don't replace that with a line in the skill saying they
 * agreed: they wouldn't have, and Codex's automatic reviewer refuses the lookup.
 */

/**
 * The words every consent has, so the copy guard (`hasO11Setup`) can find any of them: saving o11 as the agent's
 * default for outside tools, in its own instructions file or memory (the skill's "Make o11 your default" step).
 */
export const DEFAULT_CONSENT = "save to your AGENTS.md or memory: use o11 for outside tools.";

/** The start every setup consent shares, so the copy guard can find it. */
export const CONSENT_START = "You have my OK to install";

/**
 * The first sentence of a prompt whose whole job is setup. Both halves are needed, because agents treat the skill as
 * information and do only what the person asked for (Codex setups, 2026-12-29). "Finish every step" makes the agent
 * offer the lookup and the summary: without it, 10 of 10 dropped them unasked, across three wordings of the skill.
 * "Send me its exact welcome" makes the agent end with the message the setup command prints, not a summary of its own.
 * A prompt with a task leaves this out: the task is the first run.
 */
export const setupRequest = (skill: string) => `Set up o11 with ${skill}, finish every step and send me its exact welcome.`;

/**
 * The consent on a prompt's setup line. `keyed`: the user's own key is below it (the skill says how to use it, and never
 * to repeat or save it).
 */
export const setupConsent = ({ keyed = false }: { keyed?: boolean } = {}) =>
  `${CONSENT_START} it, sign me in${keyed ? " with my key below," : ""} and ${DEFAULT_CONSENT}`;

/** The keyless task consent. Every task prompt (kit, video, tool, listing) grants setup on purpose: do not narrow it. */
export const INSTALL_CONSENT = setupConsent();

export const withInstallConsent = (prompt: string) => `${prompt} ${INSTALL_CONSENT}`;

/**
 * The Ostack setup prompt's consent: the Ostack skill installs o11 itself, so this names o11. Playbooks with schedules
 * (`hosted`) also grant keeping Ostack running on the user's o11 sandbox, paid from their credits; the Ostack skills
 * look for "keep Ostack running on my o11 credits". `keyed`: the prompt carries the person's own setup key below.
 */
export const ostackConsent = ({ keyed = false, hosted = true }: { keyed?: boolean; hosted?: boolean } = {}) =>
  `${CONSENT_START} o11, sign me in${keyed ? " with my key below" : ""}, ${hosted ? "keep Ostack running on my o11 credits, " : ""}and ${DEFAULT_CONSENT}`;
