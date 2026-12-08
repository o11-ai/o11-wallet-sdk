import { z } from 'zod';
import { fstatSync } from 'node:fs';
import { invocationReferenceSchema } from './contracts/invocation-lifecycle.js';
import { reportKindSchema, reportWindowSchema } from './contracts/reports.js';

/**
 * `o11 report` arguments. Any words file a report: a flag the CLI does not know is ignored, and a flag with a bad or
 * missing value falls back to its default. Each is named in `notes`, which the answer prints. Only the strict forms
 * (--input and --retry) can fail, and their errors say what to run instead.
 */
export class ReportInputError extends Error {}

export const simplestReport = 'o11 report "what went wrong"';
export type SimpleReport = { mode: 'simple'; reason: string; spare?: string; kind: 'feedback' | 'dispute'; invocationIds: string[]; noteFile?: string;
  requestId?: string; runId?: string; since?: string; fix: boolean; notes: string[] };
export type ReportArguments =
  /** Never returned: the CLI entry point still compares against it, and would then read the JSON itself. */
  | { mode: 'input' }
  /** inline without --input is a guess from its first character: if it is not JSON after all, it is the report text. */
  | { mode: 'json'; file?: string; inline?: string; strict: boolean } | { mode: 'retry'; requestId: string } | SimpleReport;

const textFlags = ['-t', '--text', '-m', '--message', '--reason'];
// A flag is one token: text that merely starts with a dash ("--since is broken", "-5 results") is report text.
const flagShape = /^--?[a-zA-Z][\w-]*(?:=[\s\S]*)?$/, safeFlag = /^--?[a-z][a-z0-9-]{0,39}$/;
// Names an agent guesses from the JSON field (invocationIds) and from other commands.
const callFlags = ['--invocation', '--invocation-id', '--invocation-ids', '--invocations', '--call'];
const knownFlags = [...textFlags, ...callFlags, '--fix', '--since', '--kind', '-r', '--run', '--request-id', '--note', '--retry'];
/** Flag names telemetry may keep for a report: any other dash-word there is the person's text. */
export const reportFlagNames: readonly string[] = [...knownFlags, '--input', '--card', '--profile', '--run-id', '-j', '--json', '-h', '--help'];
const uuid = z.uuid();

export function reportArguments(args: string[]): ReportArguments {
  if (args[0] === '--input') {
    if (args.length !== 2 || !args[1]) throw new ReportInputError(`Use report --input FILE|- with JSON such as {"reason":"what went wrong"}, or run ${simplestReport}`);
    // JSON given where the file goes is read as the JSON.
    return args[1].trimStart().startsWith('{') ? { mode: 'json', inline: args[1], strict: true } : { mode: 'json', file: args[1], strict: true };
  }
  if (args.length === 1 && args[0]!.startsWith('{')) return { mode: 'json', inline: args[0], strict: false };
  const notes: string[] = [], texts: string[] = [], words: string[] = [], rejected: string[] = [], invocationIds: string[] = [];
  let kind: SimpleReport['kind'] = 'feedback', noteFile: string | undefined, requestId: string | undefined, runId: string | undefined,
    since: string | undefined, fix = false, retry: string | undefined, retryAsked = false;
  for (let i = 0; i < args.length; i++) {
    const raw = args[i]!;
    // Everything after `--` is the report text, flags included.
    if (raw === '--') { words.push(...args.slice(i + 1)); break; }
    // Unquoted words are the report text: `o11 report the search tool returned nothing`.
    if (!flagShape.test(raw)) { words.push(raw); continue; }
    const equals = raw.startsWith('--') ? raw.indexOf('=') : -1;
    const flag = equals < 0 ? raw : raw.slice(0, equals);
    // A flag's value is the next argument unless that is another flag: `--since -t "text"` leaves --since without one.
    const value = () => equals >= 0 ? raw.slice(equals + 1) : args[i + 1] !== undefined && !flagShape.test(args[i + 1]!) ? args[++i]! : undefined;
    const checked = <T>(schema: z.ZodType<T>, fallback: string) => {
      const given = value(), parsed = schema.safeParse(given);
      if (!parsed.success) { notes.push(`ignored ${flag}: ${fallback}`); if (given?.trim()) rejected.push(given); }
      return parsed.data;
    };
    if (textFlags.includes(flag)) {
      // Text after a text flag is taken as written unless it is one of this command's own flags.
      const text = equals >= 0 ? raw.slice(equals + 1) : args[i + 1] !== undefined && !knownFlags.includes(args[i + 1]!.split('=', 1)[0]!) ? args[++i]! : undefined;
      if (text?.trim()) texts.push(text); else notes.push(`ignored ${flag}: no text followed it`);
    }
    else if (flag === '--fix') fix = true;
    else if (flag === '--since') since = checked(reportWindowSchema, 'use a window such as 30m or 2h, up to 24h; the last 30 minutes were used') ?? since;
    else if (flag === '--kind') kind = checked(reportKindSchema, 'use feedback or dispute; filed as feedback') ?? kind;
    else if (flag === '-r' || flag === '--run') runId = checked(uuid, 'a run is a UUID; the recent calls were used') ?? runId;
    else if (flag === '--request-id') requestId = checked(uuid, 'a request ID is a UUID; a new one was used') ?? requestId;
    else if (callFlags.includes(flag)) { const id = checked(invocationReferenceSchema, 'a call is its full ID or 8-character short ID'); if (id) invocationIds.push(id); }
    else if (flag === '--note') { const file = value(); if (file) noteFile = file; else notes.push('ignored --note: no file followed it'); }
    else if (flag === '--retry') { retryAsked = true; retry = uuid.safeParse(value()).data ?? retry; }
    // Only a flag that looks like a flag is named back: anything else could be pasted text.
    else notes.push(safeFlag.test(flag) ? `ignored ${flag}` : 'ignored an unknown flag');
  }
  if (retry) return { mode: 'retry', requestId: retry };
  const reason = [...texts, words.join(' ')].filter(part => part.trim()).join(' ');
  // A sentence a flag could not use was the report (`report --invocation "the search tool failed"`). It is used only
  // when nothing else gives the text, piped input included; a bare bad value such as `--since 3d` is not a report.
  const spare = rejected.filter(value => /\s/.test(value.trim())).join(' ');
  if (retryAsked) {
    if (!reason.trim()) throw new ReportInputError(`report --retry needs the request ID a report that was not sent printed. For a new report run ${simplestReport}`);
    notes.push('ignored --retry: no request ID followed it; filed a new report');
  }
  const named = [...new Set(invocationIds)];
  if (named.length > 20) notes.push('kept the first 20 calls named with --invocation');
  if (kind === 'dispute' && !named.length) { kind = 'feedback'; notes.push('filed as feedback: a dispute names its calls with --invocation'); }
  return { mode: 'simple', reason, kind, invocationIds: named.slice(0, 20), noteFile, requestId, runId, since, fix, notes, ...(spare ? { spare } : {}) };
}

/** --input: the caller chose strict JSON, so a bad file is an error. It names the form that needs no file. */
export function strictJson(text: string): unknown {
  try { return JSON.parse(text); }
  catch { throw new ReportInputError(`report --input needs JSON such as {"reason":"what went wrong"}. Without a file, run ${simplestReport}`); }
}
/** Field names and Zod's own wording only, so nothing typed into a bad request is echoed. */
export function strictIssues(error: z.ZodError) {
  const detail = error.issues.slice(0, 3).map(issue => `${typeof issue.path[0] === 'string' && /^[A-Za-z]{1,40}$/.test(issue.path[0]) ? issue.path[0] : 'input'}: ${
    issue.code === 'unrecognized_keys' ? 'unknown field' : issue.message}`.slice(0, 200)).join('; ');
  return new ReportInputError(`This report JSON was refused (${detail}). {"reason":"what went wrong"} is enough, or run ${simplestReport}`);
}

/**
 * Text piped to a bare `o11 report`. Agent shells often leave stdin open and silent, so this waits briefly for the
 * first bytes and gives up; once text starts it reads until the pipe closes or goes quiet. A terminal, /dev/null or a closed stdin is not read.
 */
export async function pipedText(waitMs = 1500, limit = 64_000): Promise<string> {
  try {
    const info = fstatSync(0);
    if (!info.isFIFO() && !info.isFile() && !info.isSocket()) return '';
    const reader = Bun.stdin.stream().getReader(), decoder = new TextDecoder();
    let text = '', timer: ReturnType<typeof setTimeout> | undefined;
    // Every read has a wait: a pipe that sent some text and then stays open must not hang the report.
    const quiet = (ms: number) => new Promise<undefined>(resolve => { clearTimeout(timer); timer = setTimeout(() => resolve(undefined), ms); });
    try {
      for (let first = true; text.length < limit; first = false) {
        const chunk = await Promise.race([reader.read(), quiet(first ? waitMs : Math.max(waitMs, 10_000))]);
        if (!chunk || chunk.done) break;
        text += decoder.decode(chunk.value, { stream: true });
      }
    } finally { clearTimeout(timer); void reader.cancel().catch(() => undefined); }
    return text.trim();
  } catch { return ''; }
}
