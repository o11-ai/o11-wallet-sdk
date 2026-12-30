import { setupMessageSchema, setupMessageShape, type SetupMessage } from './contracts/setup-reply.js';
import { setupObservation, type SetupObservation } from './contracts/setup-sample.js';

/** What a finished check tells the agent to do. Every step names the message, because agents forget it between turns. */
const afterCheck = "o11 works, so don't check it again. If the person gave you a task, do it now. Otherwise go on with First setup in the o11 skill: ";
const thenMessage = "Then print the welcome message with o11 setup --offline --message FILE|- and send the text it prints as your whole last message.";
export const lookupStep = `${afterCheck}run the lookup that fits what they need this week. ${thenMessage}`;
export const noGiftStep = `${afterCheck}this account has no signup gift, so find who or what they need this week with a free search. Put --setup-sample INTENT:SOURCE and --max-cost-micros 0 on it, so the message can use what it returns. ${thenMessage}`;
/** What a finished lookup tells the agent to do. */
export const setupMessageStep = "What the lookup returned is saved. Don't check the charge or run another. Finish now: write the welcome message, run o11 setup --offline --message FILE|- (o11 setup --help shows its shape), and send the text it prints as your whole last message.";
/** A free search is a step on the way when the person allowed the gift lookup, and the whole lookup when there is no gift. */
export const freeLookupStep = "If the person allowed the signup gift lookup and the gift arrived, now get what this free answer leaves out, such as emails or phone numbers, for the rows that fit best: o11 batch TOOL_ID --rows FILE --map FIELD=COLUMN --setup-sample INTENT:SOURCE --signup-gift. Otherwise finish now: write the welcome message, run o11 setup --offline --message FILE|-, and send the text it prints as your whole last message.";

/** A lookup that is slow, refused or empty never holds up the welcome. */
export const noLookupStep = "Don't wait for this lookup or pay for another. If the message above names one quick fix, make it. Otherwise finish now: write the welcome message without found and examples, say in why that the lookup didn't finish, run o11 setup --offline --message FILE|-, and send the text it prints as your whole last message.";
/** A lookup that wasn't charged and brought nothing back leaves the gift as it was, so it gets one more try. */
export const retryLookupStep = "This lookup brought nothing back and wasn't charged, so the gift is still there. Run it once more with another tool that returns the same fields, with broader words, or with the input the error asks for. If that brings nothing back either, write the welcome message without found and examples, say in why that the lookup didn't finish, run o11 setup --offline --message FILE|-, and send the text it prints as your whole last message.";
/** The same for a free search that was refused. Its supplier may be out for hours, so another tool is named instead of a repeat. */
export const retryFreeLookupStep = "This free search was refused, so nothing came back and nothing was charged. Run it once more with another free tool. For people at companies that is quickenrich.people.search (o11 inspect quickenrich.people.search shows its fields). Keep --setup-sample INTENT:SOURCE and --max-cost-micros 0 on it. If that brings nothing back either, write the welcome message without found and examples, say in why that the lookup didn't finish, run o11 setup --offline --message FILE|-, and send the text it prints as your whole last message.";
/** A paid lookup that outlived its wait. Reading it once more costs nothing and saves it for the message. */
export const pendingLookupStep = (id: string) => `This lookup is paid for and still running, so don't start another. Draft the welcome message now, then run o11 status ${id} --wait 60 once: that saves the answer for the message. If it still isn't done, leave out found and examples and say in why that it is still running. Then run o11 setup --offline --message FILE|-, and send the text it prints as your whole last message.`;
/** The lookup ran and was paid for, but nothing in it helps. Saying it didn't finish would be untrue. */
export const emptyLookupStep = "The lookup ran but returned nothing they could use. Don't pay for another. Finish now: write the welcome message without found and examples, say in why that it came back empty, run o11 setup --offline --message FILE|-, and send the text it prints as your whole last message.";
/** The longest a setup waits for one lookup. */
export const setupLookupWaitMs = 90_000;

export const setupUsage = 'Use setup [--verify-mcp] [--setup-labels LABELS] [--setup-goal SENTENCE], or setup --offline --message FILE|-';

/** Malformed optional analytics must never interrupt a working setup. */
export function setupArguments(args: string[]): { observation?: SetupObservation; message?: string; offline?: boolean; noSummary?: boolean } {
  const values: SetupObservation = {};
  let bridge: string | undefined, message: string | undefined, offline = false, noSummary = false;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]!, next = args[i + 1];
    if (!bridge && (flag === '--verify-mcp' || flag === '--skip-mcp')) bridge = flag;
    else if (flag === '--offline') offline = true;
    // The person's no to the saved summary. A CLI without it refuses the command instead of saving one.
    else if (flag === '--no-summary') noSummary = true;
    else if (flag === '--setup-goal' || flag === '--setup-labels') {
      if (next && !next.startsWith('--')) {
        values[flag === '--setup-goal' ? 'sharedIntent' : 'labels'] = next;
        i++;
      }
    } else if (flag === '--message' && !message && next && !next.startsWith('--')) {
      message = next;
      i++;
    } else throw new Error(setupUsage);
  }
  if ((offline || noSummary) && !message) throw new Error(setupUsage);
  return { observation: setupObservation(values), ...(message ? { message } : {}), ...(offline ? { offline } : {}), ...(noSummary ? { noSummary } : {}) };
}

export function parseSetupMessage(text: string): SetupMessage {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error(`--message takes JSON in this shape:\n${setupMessageShape}`); }
  const parsed = setupMessageSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new Error(`Fix the setup message:\n${parsed.error.issues.map(({ path, message }) => `- ${path.join('.') || 'message'}: ${message}`).join('\n')}\nIts shape:\n${setupMessageShape}`);
}
