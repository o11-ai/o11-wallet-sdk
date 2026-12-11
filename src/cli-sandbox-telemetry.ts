/**
 * What `o11 sandbox create` adds to its cli_command event: how the parts the wallet cannot see ended. `sign_in_first`:
 * no sandbox was made because o11 keeps no login yet and the sign-in was started instead. `prepared`, `prepare_failed`
 * and `prepare_running`: the install of o11, the agents and Chrome that runs from this computer after create.
 * Fixed words only, never a name, a command or an error message.
 */
export type SandboxOutcome = 'sign_in_first' | 'prepared' | 'prepare_failed' | 'prepare_running';
let outcome: SandboxOutcome | undefined, prepareSeconds: number | undefined;
export function noteSandboxOutcome(value: SandboxOutcome, seconds?: number) {
  outcome = value;
  if (typeof seconds === 'number' && Number.isFinite(seconds)) prepareSeconds = Math.min(86_400, Math.max(0, Math.round(seconds)));
}
/** From prepareSandbox's answer: an `error` is a failure, a status of running is still going, anything else finished. */
export function notePrepared(prepared: unknown) {
  if (!prepared || typeof prepared !== 'object') return;
  const seconds = Reflect.get(prepared, 'seconds');
  noteSandboxOutcome(Reflect.get(prepared, 'error') ? 'prepare_failed' : Reflect.get(prepared, 'status') === 'running' ? 'prepare_running' : 'prepared',
    typeof seconds === 'number' ? seconds : undefined);
}
export function sandboxOutcomeProperties(command: string): { sandbox_outcome?: SandboxOutcome; prepare_seconds?: number } {
  return command === 'sandbox' && outcome ? { sandbox_outcome: outcome, ...(prepareSeconds !== undefined ? { prepare_seconds: prepareSeconds } : {}) } : {};
}
