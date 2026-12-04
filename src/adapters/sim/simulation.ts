import type { App } from '../../application/app.ts';
import { DAY_MS } from '../../domain/segments.ts';
import { createActor, randomTaste } from './actor.ts';
import type { Stats, World } from './actor.ts';
import { assignArchetypes, runJourney } from './archetypes.ts';
import type { SimClock } from './clock.ts';
import { TIME } from './play.ts';
import { createRng } from './rng.ts';
import { createScheduler } from './scheduler.ts';

export type SimOptions = {
  /** Cantidad de clientes sintéticos. */
  readonly customers: number;
  /** Días hacia atrás desde `endMs` en los que se reparte la actividad. */
  readonly days: number;
  readonly seed: number;
  /** Hora real de la corrida: ningún evento queda después. */
  readonly endMs: number;
  /** Pausa real, en ms, después de cada comando: deja lugar a otros procesos que escriben en la misma base. 0 por defecto. */
  readonly paceMs?: number;
};

export type SimReport = {
  readonly customersCreated: number;
  readonly eventsAdded: number;
  /** Comandos enviados (los rechazados incluidos). */
  readonly commands: number;
  /** Rechazos por código de error. No rompen la corrida. */
  readonly rejected: Readonly<Record<string, number>>;
};

/**
 * Genera clientes sintéticos manejando la aplicación solo por el puerto `App`: cada evento nace de un
 * comando, así que respeta todas las reglas de negocio. `clock` es el reloj con el que se armó la app:
 * el simulador lo adelanta de la hora de inicio (`endMs - days`) a `endMs`, sin esperar tiempo real.
 * El recorrido es el mismo con los mismos parámetros; los ids y las fechas absolutas dependen de los
 * generadores y del `endMs` con los que se arme la app: con ids al azar y la hora real (`npm run simulate`)
 * no se repiten. `paceMs` solo agrega pausas reales y no cambia lo que se simula.
 */
export async function runSimulation(app: App, clock: SimClock, options: SimOptions): Promise<SimReport> {
  const { customers, days, seed, endMs } = options;
  if (!Number.isInteger(customers) || customers < 0) throw new RangeError('customers tiene que ser un entero mayor o igual a 0');
  const paceMs = options.paceMs ?? 0;
  if (!Number.isInteger(paceMs) || paceMs < 0) throw new RangeError('paceMs tiene que ser un entero mayor o igual a 0');
  if (!Number.isInteger(days) || days < 1) throw new RangeError('days tiene que ser un entero mayor o igual a 1');
  const startMs = endMs - days * DAY_MS;
  const catalog = await app.catalog();
  const neededSessions = new Set(
    catalog.missions.flatMap((mission) => mission.objectives.flatMap((objective) => (objective.kind === 'reserve_seats' ? [objective.sessionId] : []))),
  );
  clock.set(startMs);
  const scheduler = createScheduler(clock, endMs);
  const stats: Stats = { customersCreated: 0, eventsAdded: 0, commands: 0, rejected: {} };
  const world: World = { app, catalog, scheduler, stats, neededSessions, paceMs };
  const span = { startMs, endMs, horizonMs: endMs - TIME.HOUR };

  const master = createRng(seed);
  for (const kind of assignArchetypes(customers, days, master)) {
    const rng = master.fork();
    const actor = createActor(world, rng, randomTaste(rng), () => clock.now());
    scheduler.spawn(() => runJourney(actor, kind, span));
  }
  await scheduler.run();
  return { customersCreated: stats.customersCreated, eventsAdded: stats.eventsAdded, commands: stats.commands, rejected: stats.rejected };
}
