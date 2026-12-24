import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { callFirstSchema, type CallFirstResult, type HitRule } from './contracts/call-first.js';
import { defaultCallWaitMs, ToolCallError, ToolClientError, type CallFirstRequest, type ToolClient } from './client.js';
import { dollarsToMicros } from './cli-batch.js';
import { callArguments, looksLikeInlineJson, readInput } from './cli-call.js';
import { hitRuleArgument, hitValue, noHitExitCode, usd } from './cli-hit.js';
import { cliRecoveryCommand } from './cli-execution.js';
import { resultPreview, saveLargeResult, spilledResult } from './cli-result-file.js';

const usage = 'Use o11 first --step TOOL_ID --input JSON [--hit RULE] [--step TOOL_ID ...] or o11 first --steps FILE|JSON|- [--run-max USD] [--idempotency-key KEY] [--wait SECONDS|--no-wait]';
type StepArguments = { request: ReturnType<typeof callArguments>['request']; data?: string; hit?: HitRule };
export type FirstArguments = { steps: StepArguments[]; stepsSource?: string; runMaxMicros?: string; idempotencyKey?: string;
  timeoutMs: number; detailed: boolean;
  /** The arguments without the list's key and wait flags: what the continue command repeats. */
  resume: string[] };

/**
 * `--step TOOL_ID` starts a step; the call flags after it (--input, --hit, --query, --max-cost-micros, ...) belong to
 * that step. --steps, --run-max, --idempotency-key, --wait and --no-wait belong to the list, wherever they appear.
 */
export function firstArguments(values: string[]): FirstArguments {
  const groups: string[][] = [], hits: (HitRule | undefined)[] = [];
  const list: { '--steps'?: string; '--run-max'?: string; '--idempotency-key'?: string } = {};
  let timeoutMs: number | undefined, noWait = false, detailed = false;
  const resume: string[] = [];
  for (let index = 0; index < values.length; index++) {
    const flag = values[index]!, start = index;
    // Runs after the branch below has consumed the flag's value (the loop's own index++ follows it).
    const keep = () => { if (!['--wait', '-w', '--no-wait', '--idempotency-key'].includes(flag)) resume.push(...values.slice(start, index + 1)); };
    if (flag === '--step') {
      const tool = values[++index];
      if (!tool || tool.startsWith('-')) throw new Error(`Supply a tool ID after --step. ${usage}`);
      groups.push([tool]);
    } else if (flag === '--no-wait') noWait = true;
    else if (flag === '--detailed') detailed = true;
    else if (flag === '--wait' || flag === '-w') {
      const next = values[index + 1];
      if (timeoutMs !== undefined) throw new Error('Supply one wait timeout');
      timeoutMs = next !== undefined && /^\d+(?:\.\d+)?$/.test(next) ? Number(values[++index]) * 1000 : defaultCallWaitMs;
      if (!(timeoutMs > 0) || timeoutMs > 2_147_483_647) throw new Error('--wait takes seconds greater than 0, for example --wait 60');
    } else if (flag === '--steps' || flag === '--run-max' || flag === '--idempotency-key') {
      const value = values[++index];
      if (list[flag] !== undefined || value === undefined || value.startsWith('--')) throw new Error(`Supply ${flag} once, followed by its value`);
      list[flag] = value;
    } else if (!groups.length) throw new Error(`${flag.startsWith('-') ? `Put ${flag} after a --step` : 'Start each step with --step TOOL_ID'}. ${usage}`);
    else if (flag === '--hit') {
      if (hits[groups.length - 1] !== undefined) throw new Error('Supply --hit once per step');
      hits[groups.length - 1] = hitRuleArgument(values[++index]);
    } else {
      groups.at(-1)!.push(flag);
      // A step's flag values pass through untouched, even when they look like a flag.
      if (!['--allow-write', '--accept-recurring'].includes(flag)) {
        const value = values[++index];
        // The next step's own flag is not this flag's value: `--input --step u` forgot the input.
        if (value === undefined || value === '--step' || value === '--hit') throw new Error(`Supply a value after ${flag}`);
        groups.at(-1)!.push(value);
      }
    }
    keep();
  }
  if (noWait && timeoutMs !== undefined) throw new Error('Use --wait or --no-wait, not both');
  if (!groups.length === (list['--steps'] === undefined)) throw new Error(usage);
  const steps = groups.map((group, index) => {
    const { request, data } = callArguments(group);
    return { request, data, hit: hits[index] };
  });
  if (list['--idempotency-key'] && list['--idempotency-key'].length > 180) throw new Error('The idempotency key must be 1–180 characters.');
  return { steps, stepsSource: list['--steps'], idempotencyKey: list['--idempotency-key'],
    runMaxMicros: list['--run-max'] === undefined ? undefined : dollarsToMicros(list['--run-max']),
    timeoutMs: noWait ? 0 : timeoutMs ?? defaultCallWaitMs, detailed, resume };
}

type Reader = { file: (path: string) => Promise<string>; stdin: () => Promise<string> };
const reader: Reader = { file: path => readFile(path, 'utf8'), stdin: () => Bun.stdin.text() };

/** The list as call_first takes it. --steps is a JSON array of steps (or {"steps":[...]}), inline, in a file, or - for stdin. */
export async function firstRequest(parsed: FirstArguments, read: Reader = reader): Promise<CallFirstRequest> {
  let listed: unknown;
  if (parsed.stepsSource !== undefined) {
    const source = parsed.stepsSource;
    const text = source === '-' ? await read.stdin() : looksLikeInlineJson(source) ? source
      : await read.file(source.replace(/^@/, '')).catch(() => { throw new Error(`Could not read the steps file ${JSON.stringify(source.slice(0, 200))}.`); });
    try { listed = JSON.parse(text.replace(/^﻿/, '')); }
    catch { throw new Error('--steps takes a JSON array such as [{"tool":"TOOL_ID","params":{},"hit":{"path":"data.email","contains":"@"}}]'); }
  }
  const fromFile = Array.isArray(listed) ? { steps: listed } : listed !== null && typeof listed === 'object' ? listed : undefined;
  if (parsed.stepsSource !== undefined && !fromFile) throw new Error('--steps takes a JSON array of steps');
  const steps = await Promise.all(parsed.steps.map(async ({ request, data, hit }) => {
    const { idempotencyKey: _key, runId: _run, runMaxMicros: _max, ...step } = request;
    return { ...step, ...(data === undefined ? {} : { params: data === '@-' ? await readInput(await read.stdin(), 'call', false) : await readInput(data, 'call') }), ...(hit === undefined ? {} : { hit }) };
  }));
  return callFirstSchema.parse({ ...(fromFile ?? { steps }),
    ...(parsed.idempotencyKey ? { idempotencyKey: parsed.idempotencyKey } : {}),
    ...(parsed.runMaxMicros ? { runMaxMicros: parsed.runMaxMicros } : {}) });
}

export type FirstClient = Pick<ToolClient, 'callFirst' | 'runId'>;
type Context = { profile?: string; cardId?: string; invocation?: readonly string[]; /** True when the user gave --run-id or O11_RUN_ID. */ runIdSupplied?: boolean };

/** Trims step receipts for stdout: the hit's result is at the top level, and a long miss shows a preview. --detailed keeps all. */
function compactSteps(result: CallFirstResult): CallFirstResult {
  return { ...result, steps: result.steps.map(step => {
    const receipt = step.receipt;
    if (receipt === null || typeof receipt !== 'object' || !('result' in receipt)) return step;
    const { result: payload, ...rest } = receipt;
    if (step.step === result.hitStep) return { ...step, receipt: rest };
    return (JSON.stringify(payload)?.length ?? 0) <= 2_000 ? step : { ...step, receipt: { ...rest, resultPreview: resultPreview(payload) } };
  }) };
}

/** stderr: one line per step that ran, then the outcome and the total charge. */
export function firstSummary(result: CallFirstResult) {
  const lines = result.steps.map(step => `o11 first: step ${step.step} ${step.tool} ${step.outcome}`
    + `${step.reason && step.outcome !== 'hit' ? ` (${step.reason.slice(0, 120)})` : ''}, ${step.replayed ? `replayed, no new charge (${usd(step.billedMicros)} earlier)` : usd(step.billedMicros)}`);
  const skipped = result.notRun.length ? `; ${result.notRun.length} step${result.notRun.length === 1 ? '' : 's'} not run` : '';
  const outcome = result.outcome === 'hit' ? `hit at step ${result.hitStep}` : result.outcome === 'no_hit' ? 'no hit'
    : result.outcome === 'stopped' ? `stopped${result.stopped ? ` at step ${result.stopped.step} (${result.stopped.reason})` : ''}`
    : `step still running${result.pending ? ` as ${result.pending.id}` : ''}`;
  // A send that replayed earlier steps bills only its new steps: say both, so a replay never reads as a new charge.
  const charged = result.newBilledMicros !== undefined && result.newBilledMicros !== result.billedMicros
    ? `billed ${usd(result.newBilledMicros)} now (${usd(result.billedMicros)} with earlier sends)` : `billed ${usd(result.billedMicros)}`;
  return [...lines, `o11 first: ${outcome}, ${charged}${skipped}`].join('\n');
}

/** Why the list ended, as the JSON's `exit`, with the process exit code. A hit wins; then a step still open. */
export function firstExit(result: CallFirstResult): { exit: 'hit' | 'no_hit' | 'pending' | 'stopped' | 'step_failed' | 'step_refused' | 'step_not_run'; exitCode: number } {
  if (result.outcome === 'hit') return { exit: 'hit', exitCode: 0 };
  if (result.outcome === 'pending' || result.steps.some(step => step.outcome === 'pending')) return { exit: 'pending', exitCode: 2 };
  // The wallet ended the list early on a step it could not start safely; `stopped.reason` says why.
  if (result.outcome === 'stopped') return { exit: 'stopped', exitCode: 2 };
  if (result.steps.some(step => step.outcome === 'error')) return { exit: 'step_failed', exitCode: 2 };
  if (result.steps.some(step => step.outcome === 'refused')) return { exit: 'step_refused', exitCode: 2 };
  if (result.notRun.length || !result.steps.length) return { exit: 'step_not_run', exitCode: 2 };
  return { exit: 'no_hit', exitCode: noHitExitCode };
}

/**
 * Exit 0 on a hit. noHitExitCode (3) only when every step ran and answered a miss. 2 when a step failed, was refused
 * or did not run, or the wallet stopped the list (it has no answer yet, not a "nobody has it"), or a step is still
 * running or held: then `nextCommand` is this list again under the same key, which replays finished steps without a
 * new charge. The JSON's `exit` names
 * the reason. A hit is always readable: `result` inline, or `outputFile.path` (absolute) when it is over 16 KB, and
 * `hitValue`, the value at the hit step's rule path.
 */
export async function runFirst(client: FirstClient, values: string[], context: Context = {}, read: Reader = reader) {
  const parsed = firstArguments(values);
  const request = await firstRequest(parsed, read);
  const key = request.idempotencyKey ?? crypto.randomUUID();
  const result = await client.callFirst({ ...request, idempotencyKey: key, ...(request.runMaxMicros && !request.runId && context.runIdSupplied ? { runId: client.runId } : {}) }, { waitMs: parsed.timeoutMs,
    onPending: (id, step, waitingFor) => process.stderr.write(`o11 first: step ${step} is still running as ${id}; waiting. ${waitingFor ? `${waitingFor} ` : ''}If this command is stopped, run it again with --idempotency-key ${key}.\n`) })
    .catch((error: unknown) => {
      // A wallet from before call_first answers 404 before anything runs.
      if (error instanceof ToolCallError && error.cause instanceof ToolClientError && error.cause.status === 404)
        throw new Error('This wallet does not support o11 first yet. Run each step with o11 call TOOL_ID --hit RULE instead.');
      throw error;
    });
  process.stderr.write(firstSummary(result) + '\n');
  const { exit, exitCode } = firstExit(result);
  const shown = parsed.detailed ? result : compactSteps(result);
  const rule = result.hitStep === undefined ? undefined : request.steps[result.hitStep - (request.firstStep ?? 0)]?.hit;
  const answer = exit === 'hit' ? hitValue(result.result, rule) : undefined;
  // A hit over 16 KB goes to a file, named by its absolute path so a script can read it from any directory.
  const file = exit === 'hit' ? await saveLargeResult(result.result, `first-${result.key.slice(0, 8)}`) : undefined;
  // A saved hit must not print again inside its own step's receipt (--detailed with a wallet that still repeats it).
  const spilled = file ? { ...shown, steps: shown.steps.map(step => step.step === result.hitStep ? compactSteps({ ...result, steps: [step] }).steps[0]! : step) } : shown;
  const printed = { exit, ...(answer === undefined ? {} : { hitValue: answer }),
    ...(file ? spilledResult(spilled, { ...file, path: resolve(file.path) }, result.result, context) : shown) };
  // The same list under the same key goes on from a step still open, or from one a temporary fault stopped.
  const resumable = exit === 'pending' || exit === 'stopped' && result.stopped?.reason === 'retryable';
  if (!resumable) return { result: printed, exitCode };
  // Stdin cannot be replayed, so the command is given only when the list came from flags or a file.
  const fromStdin = parsed.stepsSource === '-' || parsed.steps.some(step => step.data === '@-');
  return { exitCode, result: { ...printed,
    ...(fromStdin ? {} : { nextCommand: cliRecoveryCommand([...(context.profile ? ['--profile', context.profile] : []), 'first', ...parsed.resume,
      '--idempotency-key', result.key, ...(context.cardId ? ['--card', context.cardId] : []), '--run-id', result.runId ?? client.runId], context.invocation) }),
    next: `${exit === 'pending' ? 'A step is still running or waiting for approval' : 'A temporary fault stopped the list'}. Send the same list with this key to continue: finished steps replay without a new charge. Do not send the later steps on their own.` } };
}
