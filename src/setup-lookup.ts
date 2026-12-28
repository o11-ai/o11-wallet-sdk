import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { contacts, isRow, named, names, printedPhones, reachable, resultRows } from './contracts/setup-reply.js';
import { signupGiftMaximumMicros, signupGiftMinimumMicros } from './contracts/setup-sample.js';
import { z } from 'zod';
import type { InvocationReceipt, ToolClient } from './client.js';
import { batchJournal, readJournal, runBatch, type BatchArguments, type BatchClient } from './cli-batch.js';
import { loadRows, rowParams, rowSource, type Row } from './cli-batch-rows.js';
import { quoteCall, type callRequest } from './cli-call.js';
import { usd } from './cli-hit.js';
import { credentialDirectory, setupFiles } from './config.js';
import { emptyLookupStep, noLookupStep, retryLookupStep, setupLookupWaitMs, setupMessageStep } from './setup-arguments.js';

const attempt = z.object({ request: z.string(), runId: z.uuid(), micros: z.string(), intent: z.string().optional(), running: z.string().optional() });
const lookup = z.object({ request: z.string(), intent: z.string().optional(), free: z.boolean(), prices: z.array(z.string()).optional(), result: z.unknown(), answers: z.array(z.unknown()).optional(),
  /** Which run and call answered, for the summary of the setup (setup-summary.ts). A list of calls has only its run. */
  runId: z.string().optional(), invocationId: z.string().optional(), file: z.string().optional(), written: z.string().optional() });
/**
 * What setup knows about its one lookup: the paid attempt, recorded before any money moves, and the answer the welcome
 * message describes, with what it cost so the message can leave that out. They are kept apart so that neither a refused attempt nor a later free search loses a paid answer.
 * `sent` means that message has been printed, and `failed` that one lookup already ended without an answer or a charge.
 */
const saved = z.object({ origin: z.string(), profile: z.string().optional(), cardId: z.string().optional(), at: z.number(), sent: z.boolean().optional(), failed: z.boolean().optional(), attempt: attempt.optional(), lookup: lookup.optional() });
type SavedLookup = z.infer<typeof saved>;
type Lookup = z.infer<typeof lookup>;
/** Whose lookup it is. A new sign-in clears it (config.ts), and another wallet, profile or card never sees it. */
export type LookupOwner = { origin: string; profile?: string; cardId?: string };
const path = () => join(credentialDirectory(), setupFiles[1]);
/** Long enough to finish an interrupted setup. After that the rows are deleted; the person's own copy is the CSV. */
const lookupKeptMs = 24 * 60 * 60_000;

export async function readLookup(owner: LookupOwner) {
  const parsed = saved.safeParse(await readFile(path(), 'utf8').then(JSON.parse).catch(() => undefined));
  if (!parsed.success) return;
  const { data } = parsed;
  if (Date.now() - data.at > lookupKeptMs) { await rm(path(), { force: true }); return; }
  return data.origin === owner.origin && data.profile === owner.profile && (!data.cardId || !owner.cardId || data.cardId === owner.cardId) ? data : undefined;
}
async function writeLookup(owner: LookupOwner, change: Pick<SavedLookup, 'attempt' | 'lookup' | 'sent' | 'failed'>) {
  const earlier = await readLookup(owner);
  await mkdir(credentialDirectory(), { recursive: true, mode: 0o700 });
  await writeFile(`${path()}.new`, JSON.stringify({ ...earlier, ...owner, at: Date.now(), ...change }), { mode: 0o600 });
  await rename(`${path()}.new`, path());
}
/** Records what is about to be paid. A lookup an earlier message already described goes, so it can't back this one. */
async function startAttempt(owner: LookupOwner, next: z.infer<typeof attempt>) {
  const earlier = await readLookup(owner);
  await writeLookup(owner, { attempt: next, ...(earlier?.sent && earlier.lookup?.request !== next.request ? { lookup: undefined, sent: false } : {}) });
}
/** The message is printed, so nothing about this lookup is left to do. */
export async function markSent(owner: LookupOwner) {
  if (await readLookup(owner)) await writeLookup(owner, { sent: true });
}

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
type LookupRequest = Awaited<ReturnType<typeof callRequest>>;
const minimum = BigInt(signupGiftMinimumMicros), maximum = BigInt(signupGiftMaximumMicros);
/**
 * People and companies are worth showing as a list, so a thin one is sent back: ten rows, or $0.20 of them. Rankings or
 * data can be complete in one cheap call. Nobody has to add filler to spend more.
 */
const fullList = 10n, isPeople = (intent: string) => intent === 'contacts' || intent === 'companies';
/** The wallet holds at least the smallest gift lookup for the run. Each call is still capped at its own quote. */
const runMaximum = (total: bigint) => (total < minimum ? minimum : total).toString();
const freeTool = 'This tool is free, so leave out --signup-gift. Keep the gift for a tool that charges.';
const requestKey = (request: LookupRequest) => JSON.stringify([request.tool, request.params ?? {}, request.query ?? {}, request.path ?? {}]);
/** A receipt may give the full ID of a tool that was called by its short name. */
const shortName = (tool: unknown) => String(tool ?? '').split(':').at(-1);
const toolOf = (request = '[]') => shortName((JSON.parse(request) as unknown[])[0]);
/**
 * Prices one gift lookup and saves it before it is sent. The same command after a killed shell reuses the saved run and
 * price, so the wallet answers with the call it already made instead of taking a second payment.
 */
export async function giftLookup(client: Pick<ToolClient, 'inspect' | 'quote' | 'runId' | 'origin'>, call: LookupRequest, intent: string, profile?: string) {
  const owner = { origin: client.origin, ...(profile ? { profile } : {}) }, request = requestKey(call), earlier = (await readLookup(owner))?.attempt;
  // Each lookup has a run of its own, also when the agent set one run ID for everything it does here.
  const { runId, micros } = earlier?.request === request ? earlier : { runId: earlier?.runId === client.runId ? crypto.randomUUID() : client.runId, micros: (await quoteCall(client, call)).estimatedMicros };
  const price = BigInt(micros), thin = isPeople(intent) && price < minimum;
  if (price > maximum)
    throw new Error(`No credit spent, so the gift is still there. This lookup would cost ${usd(micros)} and the gift covers up to $0.50. Pick a cheaper tool, or ask this one for fewer rows.`);
  if (call.maxCostMicros && price > BigInt(call.maxCostMicros))
    throw new Error(`No credit spent. This lookup costs ${usd(micros)}, above the ${usd(call.maxCostMicros)} you set with --max-cost-micros. Ask for fewer rows, or leave that flag out: the CLI never pays more than the price it quotes.`);
  if (price === 0n) throw new Error(freeTool);
  if (thin)
    throw new Error(`No credit spent. This is one call for ${usd(micros)}, which may bring back only a few of them, and the gift covers one lookup. `
      + 'Ask for more rows, or run it for ten or more people, places or searches at once: o11 batch TOOL_ID --rows FILE --setup-sample INTENT:SOURCE --signup-gift.');
  if (runId !== earlier?.runId) await startAttempt(owner, { request, runId, micros, intent });
  return { runId, micros, runMaxMicros: runMaximum(price) };
}

/** Keeps what a setup lookup returned, so the welcome message can be checked against it. A free search never replaces a paid answer still to be described. */
export async function finishLookup(owner: LookupOwner, call: LookupRequest, result: unknown, { intent, free, billedMicros, runId, invocationId }: { intent?: string; free: boolean; billedMicros?: string | null; runId?: string | null; invocationId?: string }) {
  const earlier = await readLookup(owner);
  if (free && earlier?.lookup?.free === false && !earlier.sent) return;
  await keepLookup(owner, { request: requestKey(call), ...(intent ? { intent } : {}), free, ...(billedMicros ? { prices: [billedMicros] } : {}), result, ...(runId ? { runId } : {}), ...(invocationId ? { invocationId } : {}) });
  // Saved now, because the message is written offline, where a sandbox may not let the CLI write to the home folder.
  if (!free) await saveList(owner);
}
/** Notes which paid call outlived its wait, so the message step can ask for it by ID. */
export async function stillRunning(owner: LookupOwner, id: string) {
  const attempt = (await readLookup(owner))?.attempt;
  if (attempt) await writeLookup(owner, { attempt: { ...attempt, running: id } });
}
/** A search whose list came back empty. A plain answer without a list is still an answer. */
export function emptyAnswer(result: unknown) {
  const text = JSON.stringify(result ?? null);
  return !resultRows(result).length && (text === 'null' || text.includes('[]') && !/"[^"]{80,}"/.test(text));
}
/** What to do after a lookup without an answer: one more try if nothing was charged, and never a third. */
export async function failedLookupStep(owner: LookupOwner, billedMicros: string | null | undefined, otherwise = noLookupStep, again = retryLookupStep) {
  if (billedMicros !== '0' || (await readLookup(owner))?.failed) return otherwise;
  await writeLookup(owner, { failed: true });
  return again;
}
/** Reading a lookup that finished late saves it, so the message can still use what was paid for. Says whether it did. */
export async function settleLookup(owner: LookupOwner, { id, runId, toolId, result }: Pick<InvocationReceipt, 'id' | 'runId' | 'toolId' | 'result'>) {
  const saved = await readLookup(owner), paid = saved?.attempt;
  // The call that was left running is known by its ID. One whose shell was killed first is known by its run and tool, since other calls may share the run.
  const same = paid?.running ? paid.running === id : paid?.runId === runId && toolOf(paid?.request) === shortName(toolId);
  if (!paid?.intent || !same || saved?.sent || saved?.lookup?.free === false) return false;
  await keepLookup(owner, { request: paid.request, intent: paid.intent, free: false, result, runId: paid.runId, invocationId: id });
  await saveList(owner);
  return true;
}
/** Running the same lookup again keeps the spreadsheet the person may already have, and asks for no second message. */
async function keepLookup(owner: LookupOwner, next: Lookup) {
  const earlier = await readLookup(owner), same = earlier?.lookup?.request === next.request ? earlier.lookup : undefined;
  await writeLookup(owner, { lookup: { ...next, ...(same?.file ? { file: same.file, written: same.written } : {}) }, sent: !!same && !!earlier?.sent });
}

/** What the agent already knew about a row, without anything it could mistake for a contact o11 found. */
const known = (row: Row) => Object.fromEntries(Object.entries(row).filter(([key, value]) => !/e-?mail|phone|mobile/i.test(key) && !reachable({ [key]: value })));
const filled = (row: Row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null && value !== ''));
const pageLink = (row: Row) => Object.keys(row).some(key => /title|headline|snippet/i.test(key)) ? Object.values(row).find(value => typeof value === 'string' && /^https?:\/\//i.test(value)) : undefined;
/**
 * One row's answer: a person, a company, or the list its search returned. An answer that found nobody is not a row. A
 * company search may answer with pages that have a title and a link but no name, which still say who the companies are.
 */
function answerRows(answer: unknown, intent: string): Row[] {
  const rows = resultRows(answer, true);
  if (isPeople(intent)) return rows.filter(row => named(row) || reachable(row) || intent === 'companies' && pageLink(row));
  const empty = isRow(answer) && Object.values(answer).some(value => Array.isArray(value) && !value.length);
  return rows.length ? rows : isRow(answer) && !empty && Object.keys(filled(answer)).length ? [answer] : [];
}
/** Several searches of one list find the same company or page. It is listed once, so the emails and numbers aren't counted twice. */
function listedOnce(rows: Row[]) {
  const seen = new Set<unknown>();
  return rows.filter(row => {
    const { emails, phones } = contacts(row), key = emails.length + phones.length ? JSON.stringify([names(row), emails, phones]) : named(row) ? undefined : pageLink(row);
    return !key || !seen.has(key) && seen.add(key);
  });
}
/**
 * A spreadsheet cell holds one short value. An address or a number that sits in a page's text, or in a list of its own,
 * gets a column, so the file has every email and phone number the message counts.
 */
function printedContacts(row: Row): Row {
  const cells = contacts(Object.fromEntries(flattened(unwrapped(row), 2).filter(([, value]) => String(value).length <= 80))), all = contacts(row);
  const email = !cells.emails.length && all.emails.length > 0, phone = !cells.phones.length && all.phones.length > 0;
  if (!email && !phone) return row;
  const text = Object.values(row).flat().filter((value): value is string => typeof value === 'string' && value.length > 80).join('\n');
  // A number as the page writes it reads better than its bare digits.
  const written = [...new Set(printedPhones(text).map(number => number.trim()))], short = (values: string[]) => values.slice(0, 3).join(', ');
  const columns = { ...(email ? { email: short(all.emails) } : {}), ...(phone ? { phone: short(written.length ? written : all.phones) } : {}) };
  return { ...columns, ...Object.fromEntries(Object.entries(row).filter(([key]) => !(key in columns))) };
}

/**
 * The most used contact tools answer for one person at a time, so the signup gift can pay for a whole list: one run, priced
 * from its first row, capped at that price for every row, and saved as one lookup. The journal sits with the sign-in, not
 * in the person's project. The same command after a killed shell finishes the list without paying for anyone twice.
 */
export async function giftBatch(client: ToolClient, options: BatchArguments & { setupSample: NonNullable<BatchArguments['setupSample']> }, input: Row, profile?: string) {
  const source = await rowSource(options.rows), rows = await loadRows(source, id => client.getInvocation(id));
  const params = rows.map(row => rowParams(row, options.map, input)), first = params.find(row => 'params' in row);
  if (!first) throw new Error(`No credit spent. No row has every --map column. ${rows.length ? `The first row has ${Object.keys(rows[0]!).join(', ')}.` : 'The list is empty.'}`);
  const folder = join(credentialDirectory(), setupFiles[2]), { path: journal } = batchJournal(options, input, source, folder), started = await readJournal(journal);
  // A list that may have paid for someone keeps its price, so a price change can't lock those answers away. One the wallet refused outright starts again.
  const resumed = started && [...started.rows.values()].some(row => row.invocationId || row.state === 'sent') ? started.header : undefined;
  if (started && !resumed) await rm(journal, { force: true });
  const estimatedMicros = resumed?.maxCostMicros ?? (await quoteCall(client, { tool: options.tool, params: z.json().parse(first.params) })).estimatedMicros;
  const each = BigInt(estimatedMicros), count = BigInt(new Set(params.flatMap(row => 'params' in row ? [JSON.stringify(row.params)] : [])).size);
  if (each === 0n) throw new Error(freeTool);
  const total = each * count, worth = (minimum + each - 1n) / each, least = !isPeople(options.setupSample.intent) ? 1n : worth < fullList ? worth : fullList, most = maximum / each;
  if (count < least || total > maximum)
    throw new Error(`No credit spent. ${count} rows at ${usd(estimatedMicros)} each is ${usd(total.toString())}. The signup lookup is one full list for up to $0.50. `
      + (most < least ? 'Pick another tool.' : `Send ${least === most ? least : `${least} to ${most}`} rows${worth > fullList ? ', and only ones they would use' : ''}.`));
  if (options.runMaxMicros && total > BigInt(options.runMaxMicros) || options.maxCostMicros && each > BigInt(options.maxCostMicros))
    throw new Error(`No credit spent. ${count} rows at ${usd(estimatedMicros)} each is ${usd(total.toString())}, above the maximum you set. The CLI never pays more than this quote, so leave out --run-max and --max-cost-micros.`);
  const owner: LookupOwner = { origin: client.origin, ...(profile ? { profile } : {}) }, request = digest(JSON.stringify([options.tool, params]));
  await startAttempt(owner, { request, runId: resumed?.runId ?? client.runId, micros: total.toString() });

  const answers = new Map<string, unknown>(), errors = new Set<string>(), until = Date.now() + setupLookupWaitMs, left = () => Math.max(1, until - Date.now());
  const keep = <R extends Pick<InvocationReceipt, 'id' | 'state' | 'result' | 'error' | 'cardId'>>(receipt: R) => { if (receipt.state === 'succeeded') { answers.set(receipt.id, receipt.result); owner.cardId ??= receipt.cardId; } else if (receipt.state === 'failed' && receipt.error) errors.add(receipt.error); return receipt; };
  // One deadline for the whole list, however many rows are still running.
  const watched: BatchClient = { runId: client.runId, origin: client.origin, getInvocation: id => client.getInvocation(id), runSummary: id => client.runSummary(id),
    callTool: async (call, wait) => {
      if (Date.now() >= until) throw new Error('The list ran out of time before this row was sent.');
      return keep(await client.callTool({ ...call, setupSample: { ...options.setupSample, signupGift: true } }, { ...wait, waitMs: left() }));
    },
    waitForInvocation: async (id, wait) => keep(await client.waitForInvocation(id, { ...wait, timeoutMs: left() })) };
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const { result, exitCode } = await runBatch(watched, { ...options, journal, maxCostMicros: estimatedMicros, runMaxMicros: runMaximum(total) });
  const { intent } = options.setupSample, people = isPeople(intent);
  // Rows an earlier, interrupted command paid for are read back; nothing here pays again.
  const paid = (await Promise.all(result.results.map(async entry => {
    if (entry.state !== 'succeeded' || !('invocationId' in entry) || !entry.invocationId) return [];
    const answer = answers.has(entry.invocationId) ? answers.get(entry.invocationId) : (await client.getInvocation(entry.invocationId)).result, asked = known(rows[entry.row] ?? {});
    return [{ asked, answer }];
  }))).flat();
  const list = paid.flatMap(({ asked, answer }) => answerRows(answer, intent).map(row => ({ ...asked, ...printedContacts(filled(row)) }))), once = people ? listedOnce(list) : list;
  // Companies that can be reached come first, because agents read the start. People stay in the order the agent chose them.
  const found = intent === 'companies' ? [...once.filter(reachable), ...once.filter(row => !reachable(row))] : once;
  const { journal: _journal, next: _next, results, ...summary } = { next: undefined, ...result };
  const reasons = [...new Set([...errors, ...results.flatMap(entry => 'reason' in entry && entry.reason ? [entry.reason] : [])])].slice(0, 3);
  if (!found.length) return { exitCode: exitCode || 2, result: { nextAction: 'write_setup_message' as const, ...summary, ...(reasons.length ? { reasons } : {}),
    nextStep: summary.remaining ? noLookupStep : await failedLookupStep(owner, summary.billedMicros, summary.succeeded ? emptyLookupStep : noLookupStep) } };
  await keepLookup(owner, { request, intent, free: false, prices: [estimatedMicros, summary.billedMicros], result: found, runId: summary.runId, ...(people ? {} : { answers: paid.map(({ asked, answer }) => ({ ...asked, answer })) }) });
  const file = await saveList(owner);
  // Short enough to survive a cut-off screen: who, where they work and how to reach them. The saved list has every field, and o11 status ID every answer.
  const contactList = people && found.some(named), calls = results.flatMap(entry => 'invocationId' in entry && entry.invocationId ? [entry.invocationId] : []);
  return { exitCode: 0, result: { nextAction: 'write_setup_message' as const, ...summary, ...(file ? { savedList: file } : {}),
    found: listRows(found, contactList ? contactFields : undefined).rows.slice(0, 40).map(shortened), ...(contactList ? {} : { calls }), nextStep: setupMessageStep } };
}
/** Long text is cut where a person would skim it. Links and addresses stay whole, because the message copies them. */
const shortened = (row: Record<string, string | number>) => Object.fromEntries(Object.entries(row).map(([key, value]) =>
  [key, typeof value === 'string' && value.length > 300 && /\s/.test(value) ? `${value.slice(0, 300)}…` : value]));

/** A list short enough to read whole and choose from: each row's ID, then who or what it is and how to reach it. */
export function briefRows(result: unknown) {
  const rows = resultRows(result), short = listRows(rows, rows.some(named) ? contactFields : undefined).rows;
  return rows.slice(0, 100).map((row, index) => ({ ...(plainCell(row.id) ? { id: row.id } : {}), ...shortened(short[index]!) }));
}

const wanted = [/^(full.?)?name$/, /^first.?name/, /^last.?name/, /^(job.?)?title$|^position$|^role$/, /^(company|organi[sz]ation|employer)([ _.]?name)?$/, /(^|[ _.])e-?mail([ _.]address)?$/, /e-?mail[ _.]?status$/, /phone|mobile/, /linkedin/, /website|domain|url|link/, /(^| )(location|city|state|country)$/];
const skipped = /handle|token|hash|u?uid|^_?id$|[_ ]id$|^outcome$|logo|avatar|image|photo|sanitized|catch.?all/i;
/** Spreadsheets run a cell that starts like a formula. A quote stops that; a phone number only needs the space, which reads better. */
const cell = (value: string) => `"${value.replace(/^(?=[=+\-@\t\r])/, /^\+[\d\s().-]+$/.test(value) ? ' ' : "'").replaceAll('"', '""')}"`;

/** Name, title, company, email, whether it is confirmed, and phone. */
const contactFields = 8;

const plainCell = (value: unknown): value is string | number => (typeof value === 'string' || typeof value === 'number') && value !== '' && String(value).length <= 2_000;
/** Some providers wrap every result, as in {"video":{…}}. A row that says almost nothing itself is what it wraps, with any other records it holds beside it. */
function unwrapped(row: Record<string, unknown>, depth = 0): Record<string, unknown> {
  const own = Object.entries(row).filter(([, value]) => plainCell(value)), inner = Object.values(row).filter(isRow);
  const fullest = inner.sort((left, right) => Object.keys(right).length - Object.keys(left).length)[0];
  const beside = Object.entries(row).filter(([, value]) => isRow(value) && value !== fullest);
  return depth < 2 && own.length < 3 && fullest && Object.keys(fullest).length > own.length ? unwrapped({ ...Object.fromEntries(beside), ...fullest, ...Object.fromEntries(own) }, depth + 1) : row;
}
/** Every plain field, with a nested one named after the records around it. */
const flattened = (row: Record<string, unknown>, depth = 3, path = ''): [string, string | number][] => Object.entries(row).flatMap(([key, value]): [string, string | number][] =>
  plainCell(value) ? [[path + key, value]] : isRow(value) && depth > 1 ? flattened(value, depth - 1, `${path}${key} `) : []);
/** The fields an example quotes. They belong in the spreadsheet, whatever this provider calls them. */
function quotedFields(rows: [string, string | number][][], examples: readonly string[]) {
  return new Set(examples.flatMap(example => {
    const text = example.toLowerCase(), numbers = new Set((text.match(/\d[\d.,]*/g) ?? []).map(number => number.replace(/\D/g, '')));
    const quoted = (value: string | number) => /^\d+$/.test(String(value)) ? String(value).length > 1 && numbers.has(String(value)) : String(value).length > 2 && text.includes(String(value).toLowerCase());
    // The row an example is about is the one it quotes most.
    return rows.map(row => row.flatMap(([key, value]) => quoted(value) ? [key] : [])).reduce((best, keys) => keys.length > best.length ? keys : best, []);
  }));
}

/** The rows with plain fields only: how to reach each one first, then what the message quotes. Of a nested record, only those, unless the row says little without it. */
function listRows(rows: Record<string, unknown>[], fields = wanted.length, examples: readonly string[] = []) {
  const deep = rows.map(row => flattened(unwrapped(row))), flat = deep.map(row => Object.fromEntries(row)), quoted = quotedFields(deep, examples);
  const full = flat.every(row => Object.keys(row).some(key => wanted[0]!.test(key.toLowerCase())));
  const rank = (key: string) => { const place = key.split(' ').length > 2 ? -1 : wanted.findIndex(pattern => pattern.test(key.toLowerCase())); return place >= 0 ? place : wanted.length + (quoted.has(key) ? 0 : key.includes(' ') ? 2 : 1); };
  const every = [...new Set(flat.flatMap(row => Object.keys(row)))].filter(key => quoted.has(key) || !skipped.test(key)), top = every.filter(key => !key.includes(' '));
  // Where a row keeps its numbers in records of their own, such as a keyword's search volume, those are the list.
  const columns = every.filter(key => quoted.has(key) || rank(key) < fields || fields === wanted.length && (!key.includes(' ') || top.length < 5))
    // A row with a whole name doesn't need its halves, which would push the email out of sight.
    .filter(key => !full || !/^(first|last).?name$/i.test(key))
    .sort((left, right) => rank(left) - rank(right)).slice(0, 16);
  return { columns, rows: flat.map(row => Object.fromEntries(columns.flatMap(key => row[key] === undefined ? [] : [[key, row[key]]]))) };
}
/** A spreadsheet of the rows: one column per plain field, the useful ones first. */
export function rowsCsv(rows: Record<string, unknown>[], examples: readonly string[] = []) {
  const { columns, rows: flat } = listRows(rows, undefined, examples);
  if (!columns.length) return;
  const title = (key: string) => key.replace(/[_.]+/g, ' ').replace(/^./, first => first.toUpperCase());
  return [columns.map(title), ...flat.map(row => columns.map(key => String(row[key] ?? '')))].map(row => row.map(cell).join(',')).join('\n') + '\n';
}

/** The list a lookup found, as a spreadsheet. When it is about people to reach, each email and number has a column. */
export function listCsv({ result, intent = '' }: Pick<Lookup, 'result' | 'intent'>, examples: readonly string[] = []) {
  const quoted = contacts(examples), reach = isPeople(intent) || quoted.emails.length + quoted.phones.length > 0, rows = resultRows(result);
  return rowsCsv(reach ? rows.map(printedContacts) : rows, examples);
}

/**
 * Saves the full list where the person will look for it, and brings that file up to date when a second run found more. A
 * file they have edited is left alone and gets a copy beside it. Returns nothing when there is no list, and the file as
 * it stands when a sandbox keeps this command from writing.
 */
export async function saveList(owner: LookupOwner, examples: readonly string[] = [], home = homedir()) {
  const found = (await readLookup(owner))?.lookup, csv = found && listCsv(found, examples);
  if (!found || !csv) return found?.file;
  const written = digest(csv);
  const finish = async (file: string) => { await writeLookup(owner, { lookup: { ...found, file, written } }).catch(() => undefined); return file; };
  if (found.file) {
    const path = join(home, found.file.replace(/^~\//, '')), current = await readFile(path, 'utf8').then(digest).catch(() => undefined);
    if (current && found.written === written) return found.file;
    if (current === found.written && current) return await writeFile(path, csv, { mode: 0o600 }).then(() => true, () => false) ? finish(found.file) : found.file;
  }
  const downloads = await stat(join(home, 'Downloads')).then(folder => folder.isDirectory()).catch(() => false);
  for (let copy = 1; copy <= 20; copy++) {
    const name = `o11-results${copy > 1 ? `-${copy}` : ''}.csv`;
    try { await writeFile(join(home, ...(downloads ? ['Downloads'] : []), name), csv, { mode: 0o600, flag: 'wx' }); }
    catch (error) { if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue; return; }
    return finish(`~/${downloads ? 'Downloads/' : ''}${name}`);
  }
}
