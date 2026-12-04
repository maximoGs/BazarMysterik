import { setTimeout as delay } from 'node:timers/promises';
import type { App, Command, CommandOutcome, PlayerView } from '../../application/app.ts';
import { CATEGORIES } from '../../domain/catalog.ts';
import type { Catalog, Category, GeoPoint } from '../../domain/catalog.ts';
import type { Rng } from './rng.ts';
import type { Scheduler } from './scheduler.ts';

/** Lo que cuenta el simulador mientras corre. */
export type Stats = {
  customersCreated: number;
  eventsAdded: number;
  commands: number;
  rejected: Record<string, number>;
};

/** Lo que comparten todos los clientes sintéticos de una corrida. */
export type World = {
  readonly app: App;
  readonly catalog: Catalog;
  readonly scheduler: Scheduler;
  readonly stats: Stats;
  /** Sesiones que alguna misión del catálogo necesita para cumplirse: el simulador no las toca. */
  readonly neededSessions: ReadonlySet<string>;
  /** Pausa real después de cada comando, en ms. 0 no espera. */
  readonly paceMs: number;
};

export type Taste = Readonly<Record<Category, number>>;

/** Un cliente sintético: manda comandos por el puerto `App` y recuerda lo que le pasó. */
export type Actor = {
  readonly world: World;
  readonly rng: Rng;
  readonly taste: Taste;
  customerId: string;
  /** Su vista después del último comando que salió bien. */
  view: PlayerView | null;
  /** Compras hechas y pesos gastados (todas las de esta corrida). */
  bought: number;
  spentArs: number;
  /** Ya interrumpió una espera alguna vez. */
  interrupted: boolean;
  exec(command: Command): Promise<CommandOutcome | null>;
  sleepUntil(at: number): Promise<void>;
  sleep(ms: number): Promise<void>;
};

const FAVORITES: readonly Category[] = ['bodega', 'fiesta', 'rooftop', 'bar'];

/** Un gusto marcado por una categoría y un interés menor, distinto en cada cliente, por el resto. */
export function randomTaste(rng: Rng): Taste {
  const favorite = rng.pick(FAVORITES);
  const weights = {} as Record<Category, number>;
  for (const category of CATEGORIES) weights[category] = category === favorite ? 1 : 0.05 + rng.float() * 0.3;
  return weights;
}

export function createActor(world: World, rng: Rng, taste: Taste, now: () => number): Actor {
  const actor: Actor = {
    world,
    rng,
    taste,
    customerId: '',
    view: null,
    bought: 0,
    spentArs: 0,
    interrupted: false,
    async exec(command) {
      const { stats } = world;
      stats.commands += 1;
      const result = await world.app.execute(command);
      if (world.paceMs > 0) await delay(world.paceMs);
      if (!result.ok) {
        stats.rejected[result.error.code] = (stats.rejected[result.error.code] ?? 0) + 1;
        return null;
      }
      const outcome = result.value;
      stats.eventsAdded += outcome.events.length;
      if (command.type === 'registerCustomer') {
        stats.customersCreated += 1;
        actor.customerId = outcome.customerId;
      }
      for (const event of outcome.events) {
        if (event.type === 'PurchaseMade') {
          actor.bought += 1;
          actor.spentArs += event.amountArs;
        }
      }
      actor.view = outcome.player;
      return outcome;
    },
    sleepUntil: (at) => world.scheduler.sleepUntil(at),
    sleep: (ms) => world.scheduler.sleepUntil(now() + ms),
  };
  return actor;
}

/** Un punto a pocos metros del lugar, para que no todos pisen la misma coordenada. */
export function near(rng: Rng, point: GeoPoint): GeoPoint {
  return { lat: point.lat + (rng.float() - 0.5) * 0.0006, lng: point.lng + (rng.float() - 0.5) * 0.0006 };
}

/** Un punto a unos dos kilómetros: fuera del radio de cualquier objetivo. */
export function farFrom(point: GeoPoint): GeoPoint {
  return { lat: point.lat + 0.02, lng: point.lng };
}
