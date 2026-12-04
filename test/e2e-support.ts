import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHttpServer } from '../src/adapters/http/server.ts';
import { createMemoryEventStore } from '../src/adapters/store/memory-event-store.ts';
import type { App, Command, PlayerView } from '../src/application/app.ts';
import { createApp } from '../src/application/create-app.ts';
import type { Clock, EventStore } from '../src/application/ports.ts';
import type { GeoPoint } from '../src/domain/catalog.ts';
import { MENDOZA_CATALOG } from '../src/seed/mendoza.ts';
import { fakeClock, fakeIds } from './application/support.ts';

/** Apoyo de las pruebas de punta a punta: el sistema armado como en main.ts, hablado solo por HTTP. */

const WEB_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');

export type Reply = { readonly status: number; readonly headers: Headers; readonly body: any; readonly text: string };

export type System = {
  readonly base: string;
  readonly app: App;
  readonly clock: Clock;
  get(path: string): Promise<Reply>;
  /** Manda un comando por `POST /api/commands`. */
  send(command: Command): Promise<Reply>;
  /** Manda el cuerpo tal cual, para probar JSON roto. */
  postRaw(body: string, contentType?: string): Promise<Reply>;
  close(): Promise<void>;
};

async function toReply(response: Response): Promise<Reply> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: response.status, headers: response.headers, body, text };
}

/**
 * Levanta `createApp` + `createHttpServer` + el catálogo del seed en un puerto efímero de 127.0.0.1.
 * `close` apaga el servidor pero no el store: quien lo abrió lo cierra.
 */
export async function startSystem(options: { store?: EventStore; clock?: Clock; idPrefix?: string } = {}): Promise<System> {
  const clock = options.clock ?? fakeClock();
  const app = createApp({ catalog: MENDOZA_CATALOG, store: options.store ?? createMemoryEventStore(), clock, ids: fakeIds(options.idPrefix ?? 'e2e') });
  const server = createHttpServer(app, { webRoot: WEB_ROOT });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const postRaw = async (body: string, contentType = 'application/json'): Promise<Reply> =>
    toReply(await fetch(`${base}/api/commands`, { method: 'POST', headers: { 'content-type': contentType }, body }));
  return {
    base,
    app,
    clock,
    get: async (path) => toReply(await fetch(`${base}${path}`)),
    send: (command) => postRaw(JSON.stringify(command)),
    postRaw,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** Corre `run` con un sistema levantado y lo apaga al terminar, falle o no. */
export async function withSystem(run: (system: System, clock: ReturnType<typeof fakeClock>) => Promise<void>): Promise<void> {
  const clock = fakeClock();
  const system = await startSystem({ clock });
  try {
    await run(system, clock);
  } finally {
    await system.close();
  }
}

export const venuePoint = (venueId: string): GeoPoint => {
  const venue = MENDOZA_CATALOG.venues.find((candidate) => candidate.id === venueId);
  assert.ok(venue, `lugar ${venueId}`);
  return venue.location;
};

/** Un punto lejos de cualquier lugar del seed. */
export const FAR_POINT: GeoPoint = { lat: -32.95, lng: -68.9 };

/** Manda un comando que tiene que salir bien (200) y devuelve el cuerpo. */
export async function ok(system: System, command: Command): Promise<{ customerId: string; events: { type: string }[]; player: PlayerView }> {
  const reply = await system.send(command);
  assert.equal(reply.status, 200, `${command.type}: ${reply.text}`);
  return reply.body;
}

export async function register(system: System, name = 'Ana'): Promise<string> {
  return (await ok(system, { type: 'registerCustomer', name })).customerId;
}

export const reportAt = (system: System, customerId: string, venueId: string): ReturnType<typeof ok> =>
  ok(system, { type: 'reportPosition', customerId, position: venuePoint(venueId) });

export async function player(system: System, customerId: string): Promise<PlayerView> {
  const reply = await system.get(`/api/players/${customerId}`);
  assert.equal(reply.status, 200, reply.text);
  return reply.body;
}

export function assertApiError(reply: Reply, status: number, code: string): void {
  assert.equal(reply.status, status, reply.text);
  assert.equal(reply.body?.error?.code, code, reply.text);
  assert.equal(typeof reply.body?.error?.message, 'string');
}
