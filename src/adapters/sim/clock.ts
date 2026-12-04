import type { Clock } from '../../application/ports.ts';

/** Reloj del simulador: no avanza solo; el simulador lo fija en la hora simulada de cada paso. */
export type SimClock = Clock & { set(ms: number): void };

export function createSimClock(startMs: number): SimClock {
  let current = startMs;
  return {
    now: () => current,
    set(ms) {
      current = ms;
    },
  };
}
