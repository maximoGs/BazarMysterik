import type { Clock } from '../../application/ports.ts';

/** Reloj real: epoch ms (UTC). */
export const systemClock: Clock = {
  now: () => Date.now(),
};
