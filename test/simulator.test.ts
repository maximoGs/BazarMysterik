import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryEventStore } from '../src/adapters/store/memory-event-store.ts';
import { createSimClock } from '../src/adapters/sim/clock.ts';
import { runSimulation } from '../src/adapters/sim/simulation.ts';
import type { SimReport } from '../src/adapters/sim/simulation.ts';
import { createApp } from '../src/application/create-app.ts';
import type { App } from '../src/application/app.ts';
import type { EventStore } from '../src/application/ports.ts';
import { FUNNEL_STAGES } from '../src/domain/funnel.ts';
import { SEGMENTS } from '../src/domain/segments.ts';
import { MENDOZA_CATALOG } from '../src/seed/mendoza.ts';
import { T0, fakeIds } from './application/support.ts';

const DAY = 86_400_000;

type Run = { readonly app: App; readonly store: EventStore; readonly report: SimReport; readonly clock: ReturnType<typeof createSimClock> };

async function simulate(options: { customers: number; days: number; seed: number }, store: EventStore = createMemoryEventStore()): Promise<Run> {
  const clock = createSimClock(T0 - options.days * DAY);
  const app = createApp({ catalog: MENDOZA_CATALOG, store, clock, ids: fakeIds('sim') });
  const report = await runSimulation(app, clock, { ...options, endMs: T0 });
  return { app, store, report, clock };
}

let defaultRun: Promise<Run> | undefined;
const withDefaults = (): Promise<Run> => (defaultRun ??= simulate({ customers: 120, days: 60, seed: 42 }));

test('determinismo: mismos N, D y semilla sobre un log vacío dan el mismo log', async () => {
  const a = await simulate({ customers: 30, days: 45, seed: 7 });
  const b = await simulate({ customers: 30, days: 45, seed: 7 });
  assert.deepEqual(await a.store.readAll(), await b.store.readAll());
  assert.deepEqual(a.report, b.report);
  const other = await simulate({ customers: 30, days: 45, seed: 8 });
  assert.notDeepEqual(await other.store.readAll(), await a.store.readAll());
});

test('el informe cuenta clientes y eventos agregados', async () => {
  const { store, report } = await withDefaults();
  const events = await store.readAll();
  assert.equal(report.customersCreated, 120);
  assert.equal(report.eventsAdded, events.length);
  assert.equal(events.filter((e) => e.type === 'CustomerRegistered').length, 120);
});

test('con los valores por defecto hay clientes en todas las etapas del embudo', async () => {
  const { app } = await withDefaults();
  const deepest = new Map<string, number>();
  for (const profile of (await app.segments()).customers) {
    const key = profile.deepestStage ?? 'ninguna';
    deepest.set(key, (deepest.get(key) ?? 0) + 1);
  }
  for (const stage of FUNNEL_STAGES) assert.ok((deepest.get(stage) ?? 0) > 0, `nadie se quedó en la etapa ${stage}`);
});

test('el embudo nunca crece de una etapa a la siguiente', async () => {
  const { app } = await withDefaults();
  const counts = (await app.funnel({})).steps.map((step) => step.customers);
  assert.equal(counts[0], 120);
  for (let i = 1; i < counts.length; i++) assert.ok((counts[i] ?? 0) <= (counts[i - 1] ?? 0), `etapa ${i}: ${counts.join(',')}`);
});

test('con los valores por defecto aparecen los seis segmentos', async () => {
  const { app } = await withDefaults();
  const summary = (await app.segments()).summary;
  for (const segment of SEGMENTS) assert.ok((summary.find((s) => s.segment === segment)?.customers ?? 0) > 0, `falta el segmento ${segment}`);
});

test('los clientes tienen gustos distintos por categoría', async () => {
  const { app } = await withDefaults();
  const tops = new Set((await app.segments()).customers.map((c) => c.topCategory).filter((c) => c !== null));
  assert.ok(tops.size >= 3, `categorías favoritas: ${[...tops].join(',')}`);
});

test('nunca toma butacas de una sesión que una misión necesita, y en las demás deja más de la mitad libre', async () => {
  const { app } = await withDefaults();
  const needed = new Set(
    MENDOZA_CATALOG.missions.flatMap((m) => m.objectives.flatMap((o) => (o.kind === 'reserve_seats' ? [o.sessionId] : []))),
  );
  assert.ok(needed.size > 0);
  let reservedSomewhere = 0;
  for (const session of MENDOZA_CATALOG.sessions) {
    const view = await app.seats(session.id);
    assert.ok(view.ok);
    const taken = view.value.seats.filter((seat) => seat.taken).length;
    if (needed.has(session.id)) assert.equal(taken, 0, `${session.id} es necesaria para una misión`);
    else assert.ok(taken * 2 < view.value.seats.length, `${session.id}: ${taken} de ${view.value.seats.length}`);
    reservedSomewhere += taken;
  }
  assert.ok(reservedSomewhere > 0, 'el simulador nunca reservó butacas');
});

test('ningún evento queda en el futuro y la línea de cada cliente es cronológica y empieza con su registro', async () => {
  const { store, clock } = await withDefaults();
  const lastAt = new Map<string, number>();
  for (const event of await store.readAll()) {
    assert.ok(event.at <= T0, `evento futuro: ${event.type}`);
    assert.ok(event.at >= T0 - 60 * DAY, 'evento anterior a la ventana');
    const previous = lastAt.get(event.customerId);
    if (previous === undefined) assert.equal(event.type, 'CustomerRegistered');
    else assert.ok(event.at >= previous, `${event.customerId}: ${event.type} retrocede`);
    lastAt.set(event.customerId, event.at);
  }
  assert.equal(clock.now(), T0);
});

test('la corrida se puede repetir sobre un log que ya tiene datos', async () => {
  const store = createMemoryEventStore();
  await simulate({ customers: 20, days: 40, seed: 1 }, store);
  const before = (await store.readAll()).length;
  const again = await simulate({ customers: 20, days: 40, seed: 2 }, store);
  assert.equal((await store.readAll()).length, before + again.report.eventsAdded);
});

test('con pace cede entre comandos: la corrida tarda al menos la pausa por cada comando, y sin pace no espera', async () => {
  const run = async (paceMs: number | undefined): Promise<{ ms: number; report: SimReport }> => {
    const clock = createSimClock(T0 - 5 * DAY);
    const app = createApp({ catalog: MENDOZA_CATALOG, store: createMemoryEventStore(), clock, ids: fakeIds('pace') });
    const startedAt = performance.now();
    const report = await runSimulation(app, clock, { customers: 3, days: 5, seed: 3, endMs: T0, ...(paceMs === undefined ? {} : { paceMs }) });
    return { ms: performance.now() - startedAt, report };
  };
  const paced = await run(4);
  assert.ok(paced.ms >= paced.report.commands * 4 * 0.5, `${paced.report.commands} comandos con pausa de 4 ms tardaron ${paced.ms} ms`);
  const free = await run(undefined);
  assert.deepEqual(free.report, paced.report, 'la pausa no cambia lo que se simula');
  assert.ok(free.ms < paced.ms);
});

test('paceMs tiene que ser un entero mayor o igual a 0', async () => {
  const clock = createSimClock(T0 - DAY);
  const app = createApp({ catalog: MENDOZA_CATALOG, store: createMemoryEventStore(), clock, ids: fakeIds('pace') });
  await assert.rejects(runSimulation(app, clock, { customers: 1, days: 1, seed: 1, endMs: T0, paceMs: -1 }), RangeError);
  await assert.rejects(runSimulation(app, clock, { customers: 1, days: 1, seed: 1, endMs: T0, paceMs: 1.5 }), RangeError);
});
