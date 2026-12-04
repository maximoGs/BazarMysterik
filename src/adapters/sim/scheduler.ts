import type { SimClock } from './clock.ts';

type Sleeper = { readonly at: number; readonly order: number; readonly wake: () => void };

/**
 * Planificador de tiempo simulado. Cada recorrido es una función async que duerme con `sleepUntil`;
 * `run` despierta de a uno al que tiene la hora más temprana (empates por orden de llegada), fija el reloj
 * en esa hora y espera a que ese recorrido vuelva a dormirse o termine. Así la hora nunca retrocede y los
 * eventos de todos los clientes quedan en orden cronológico, sin esperar tiempo real.
 */
export type Scheduler = {
  /** Duerme hasta `at` (si ya pasó, hasta ahora). Nunca pasa de `endMs`. */
  sleepUntil(at: number): Promise<void>;
  /** Registra un recorrido. Tiene que empezar con `sleepUntil`. */
  spawn(journey: () => Promise<void>): void;
  /** Corre todos los recorridos hasta el final y deja el reloj en `endMs`. Relanza el primer error. */
  run(): Promise<void>;
};

export function createScheduler(clock: SimClock, endMs: number): Scheduler {
  const sleepers: Sleeper[] = [];
  let counter = 0;
  let failure: { readonly error: unknown } | null = null;
  let settled: (() => void) | null = null;
  const settle = (): void => {
    const callback = settled;
    settled = null;
    callback?.();
  };

  return {
    sleepUntil(at) {
      const target = Math.min(Math.max(at, clock.now()), endMs);
      return new Promise<void>((resolve) => {
        sleepers.push({ at: target, order: counter++, wake: resolve });
        settle();
      });
    },
    spawn(journey) {
      journey().then(settle, (error: unknown) => {
        failure ??= { error };
        settle();
      });
    },
    async run() {
      while (sleepers.length > 0 && failure === null) {
        let next = 0;
        sleepers.forEach((sleeper, index) => {
          const best = sleepers[next] as Sleeper;
          if (sleeper.at < best.at || (sleeper.at === best.at && sleeper.order < best.order)) next = index;
        });
        const [sleeper] = sleepers.splice(next, 1) as [Sleeper];
        clock.set(sleeper.at);
        const idle = new Promise<void>((resolve) => {
          settled = resolve;
        });
        sleeper.wake();
        await idle;
      }
      clock.set(endMs);
      if (failure !== null) throw (failure as { error: unknown }).error;
    },
  };
}
