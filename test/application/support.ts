import assert from 'node:assert/strict';
import { createMemoryEventStore } from '../../src/adapters/store/memory-event-store.ts';
import type { App, Command, CommandOutcome, PlayerView } from '../../src/application/app.ts';
import { createApp } from '../../src/application/create-app.ts';
import type { Clock, EventStore, IdGenerator } from '../../src/application/ports.ts';
import type { Catalog, GeoPoint } from '../../src/domain/catalog.ts';
import type { DomainError, DomainErrorCode } from '../../src/domain/errors.ts';
import type { Result } from '../../src/domain/result.ts';
import { MENDOZA_CATALOG } from '../../src/seed/mendoza.ts';

export const T0 = 1_800_000_000_000;

/** Reloj falso: cuenta cuántas veces se lo lee. */
export function fakeClock(start = T0): Clock & { reads: number; advance(ms: number): void } {
  let current = start;
  return {
    reads: 0,
    now() {
      this.reads += 1;
      return current;
    },
    advance(ms: number) {
      current += ms;
    },
  };
}

/** Generador de ids falso y determinista: cuenta cuántos entregó. */
export function fakeIds(prefix = 'id'): IdGenerator & { issued: string[] } {
  const issued: string[] = [];
  return {
    issued,
    next() {
      const id = `${prefix}-${issued.length + 1}`;
      issued.push(id);
      return id;
    },
  };
}

export type Harness = {
  readonly app: App;
  readonly store: EventStore;
  readonly clock: ReturnType<typeof fakeClock>;
  readonly ids: ReturnType<typeof fakeIds>;
};

export function harness(options: { store?: EventStore; catalog?: Catalog; idPrefix?: string } = {}): Harness {
  const store = options.store ?? createMemoryEventStore();
  const clock = fakeClock();
  const ids = fakeIds(options.idPrefix);
  const app = createApp({ catalog: options.catalog ?? MENDOZA_CATALOG, store, clock, ids });
  return { app, store, clock, ids };
}

export function value<T>(result: Result<T, DomainError>): T {
  assert.equal(result.ok, true, result.ok ? '' : `esperaba éxito y fue ${result.error.code}`);
  return (result as { value: T }).value;
}

export function errorCode(result: Result<unknown, DomainError>): DomainErrorCode {
  assert.equal(result.ok, false, 'esperaba un error');
  return (result as { error: DomainError }).error.code;
}

/** Ejecuta un comando que tiene que salir bien. */
export async function run(h: Harness, command: Command): Promise<CommandOutcome> {
  return value(await h.app.execute(command));
}

export async function register(h: Harness, name = 'Ana'): Promise<string> {
  return (await run(h, { type: 'registerCustomer', name })).customerId;
}

export const venueLocation = (id: string): GeoPoint => {
  const venue = MENDOZA_CATALOG.venues.find((v) => v.id === id);
  assert.ok(venue, `lugar ${id}`);
  return venue.location;
};

/** Un punto a más de un kilómetro de cualquier lugar del seed. */
export const FAR: GeoPoint = { lat: -32.95, lng: -68.9 };

export const at = (h: Harness, customerId: string, venueId: string): Promise<CommandOutcome> =>
  run(h, { type: 'reportPosition', customerId, position: venueLocation(venueId) });

export const accept = (h: Harness, customerId: string, missionId: string): Promise<CommandOutcome> =>
  run(h, { type: 'acceptMission', customerId, missionId });

export const buy = (h: Harness, customerId: string, itemId: string): Promise<CommandOutcome> =>
  run(h, { type: 'purchaseItem', customerId, itemId });

export const reserve = (h: Harness, customerId: string, sessionId: string, seatIds: string[]): Promise<CommandOutcome> =>
  run(h, { type: 'reserveSeats', customerId, sessionId, seatIds });

/** Juega La Previa completa: acepta, llega, empieza la espera, deja pasar el tiempo y la termina. */
export async function completeLaPrevia(h: Harness, customerId: string): Promise<PlayerView> {
  await accept(h, customerId, 'la-previa');
  await at(h, customerId, 'plaza-independencia');
  await at(h, customerId, 'plaza-independencia');
  h.clock.advance(20_000);
  return (await at(h, customerId, 'plaza-independencia')).player;
}

export const typesOf = (events: readonly { type: string }[]): string[] => events.map((event) => event.type);
