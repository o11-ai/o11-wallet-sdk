/**
 * The test for every word of a copied prompt (AGENTS.md "Short copy prompts"): keep it only if the agent would stop and
 * ask without it. Agents treat a fetched skill as data, so permissions have to be in the user's own pasted words:
 * install, sign in (with this key), save o11 as the default, approve one lookup from the signup gift, keep Ostack running on credits, and
 * the task itself. What the person wants to get back is theirs to ask for too. Everything else is procedure and lives in the linked skill: how to install and sign in, key expiry
 * and handling, the sample's cap and read-only rule, how to pick a task, formats. A link or its path can say what to
 * do; it never grants permission.
 */

/**
 * The words every consent has, so the copy guard (`hasO11Setup`) can find any of them: saving o11 as the agent's
 * default for outside tools, in its own instructions file or memory (the skill's "Make o11 your default" step).
 */
export const DEFAULT_CONSENT = "save to your AGENTS.md or memory: use o11 for outside tools.";

/** The start every setup consent shares, so the copy guard can find it. */
export const CONSENT_START = "You have my OK to install";

/**
 * Explicit spending permission on setup-only copies. Older first-sample prompts remain free. It names only the most it may
 * cost: with a range here, agents searched the catalog for one call priced inside it and got slow or empty answers.
 * It also says what leaves their computer and who gets it: a lookup sends its search words, such as an industry and a
 * city, to the provider that answers. They should know that, and Codex's automatic reviewer refuses the lookup without it.
 */
export const SIGNUP_LOOKUP_CONSENT = "send o11 providers search terms from my work for up to $0.50 of my signup gift";

/**
 * What a setup-only prompt asks to get back. Agents end with a summary of their own unless the person asked for something
 * else: with this only in the skill, Codex replaced the welcome in every test, even with its text on screen.
 */
export const WELCOME_REQUEST = "Then send me the exact welcome it prints.";

/**
 * The consent on a prompt's setup line. `keyed`: the user's own key is below it (the skill says how to use it, and
 * never to repeat or save it). `sample`: a setup-only prompt also grants one first sample; its cap and read-only rule
 * are in the wallet skill's "First setup". A task prompt leaves `sample` out: the task is the first run.
 */
export const setupConsent = ({ keyed = false, sample = false }: { keyed?: boolean; sample?: boolean } = {}) =>
  `${CONSENT_START} it, sign me in${keyed ? " with my key below" : ""}, ${sample ? `${SIGNUP_LOOKUP_CONSENT}, ` : ""}and ${DEFAULT_CONSENT}${sample ? " " + WELCOME_REQUEST : ""}`;

/** The keyless task consent. Every task prompt (kit, video, tool, listing) grants setup on purpose: do not narrow it. */
export const INSTALL_CONSENT = setupConsent();

export const withInstallConsent = (prompt: string, sample = false) => `${prompt} ${setupConsent({ sample })}`;

/**
 * The Ostack setup prompt's consent: the Ostack skill installs o11 itself, so this names o11. Playbooks with schedules
 * (`hosted`) also grant keeping Ostack running on the user's o11 sandbox, paid from their credits; the Ostack skills
 * look for "keep Ostack running on my o11 credits". `keyed`: the prompt carries the person's own setup key below.
 */
export const ostackConsent = ({ keyed = false, hosted = true }: { keyed?: boolean; hosted?: boolean } = {}) =>
  `${CONSENT_START} o11, sign me in${keyed ? " with my key below" : ""}, ${hosted ? "keep Ostack running on my o11 credits, " : ""}and ${DEFAULT_CONSENT}`;
