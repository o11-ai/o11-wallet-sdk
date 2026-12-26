/** Limits on one credit purchase (checkout, saved card or auto-reload), in US cents. The one place they are set. */
export const minimumTopUpCents = 1_000;
export const maximumTopUpCents = 100_000;

/** Auto-reloads saved under an older, lower minimum refill, show and save again at today's minimum. */
export const autoReloadMicros = (savedMicros: bigint) => {
  const minimum = BigInt(minimumTopUpCents) * 10_000n;
  return savedMicros < minimum ? minimum : savedMicros;
};
