/**
 * What `o11 topup` adds to its cli_command event: how the command ended, read from its own result, never from a message.
 * Exit code 0 covers a limits read, a link handed out and a confirmed payment alike, so this tells them apart.
 */
export type TopUpOutcome = 'limits' | 'link_created' | 'paid' | 'pending' | 'failed' | 'checkout_unavailable';

let outcome: TopUpOutcome | undefined;

/** Records the outcome of the topup this process ran (cli-topup.ts). */
export function noteTopUpResult(result: unknown) {
  if (typeof result !== 'object' || result === null) return;
  const value = result as Record<string, unknown>;
  outcome = value.checkoutAvailable === false && !('minimumCents' in value) ? 'checkout_unavailable'
    : !('requestId' in value) ? 'limits'
    : value.success === true ? 'paid'
    : value.status === 'awaiting_payment' ? 'link_created'
    : value.status === 'pending' ? 'pending' : 'failed';
}

/** `topup_outcome` for the topup command, when it finished with a result. */
export function topUpOutcomeProperties(command: string): { topup_outcome?: TopUpOutcome } {
  return command === 'topup' && outcome ? { topup_outcome: outcome } : {};
}
