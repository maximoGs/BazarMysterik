import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createSimClock } from '../src/adapters/sim/clock.ts';
import { runSimulation } from '../src/adapters/sim/simulation.ts';
import { openSqliteEventStore } from '../src/adapters/store/sqlite-event-store.ts';
import type { FunnelReport } from '../src/domain/funnel.ts';
import { SEGMENTS } from '../src/domain/segments.ts';
import type { SegmentsReport } from '../src/application/app.ts';
import { T0, fakeClock } from './application/support.ts';
import { ok, player, register, reportAt, startSystem, withSystem } from './e2e-support.ts';
import type { System } from './e2e-support.ts';

/** Criterios de aceptación 9 a 11 de SPEC.md por HTTP: métricas, simulador y persistencia. */

const funnelOf = async (system: System, query = ''): Promise<FunnelReport> => {
  const reply = await system.get(`/api/metrics/funnel${query}`);
  assert.equal(reply.status, 200, reply.text);
  return reply.body;
};
const segmentsOf = async (system: System): Promise<SegmentsReport> => (await system.get('/api/metrics/segments')).body;
const counts = (report: FunnelReport): number[] => report.steps.map((step) => step.customers);

function assertNeverGrows(values: readonly number[]): void {
  for (let i = 1; i < values.length; i++) assert.ok((values[i] ?? 0) <= (values[i - 1] ?? 0), `el embudo crece en la etapa ${i}: ${values.join(', ')}`);
}

test('criterio 9: el embudo por HTTP nunca crece de una etapa a la siguiente y los segmentos responden', async () => {
  await withSystem(async (system, clock) => {
    assert.deepEqual(counts(await funnelOf(system)), [0, 0, 0, 0, 0]);

    await register(system, 'Solo registro');
    const viewer = await register(system, 'Mira');
    await ok(system, { type: 'viewMission', customerId: viewer, missionId: 'la-previa' });
    const walker = await register(system, 'Camina');
    await ok(system, { type: 'acceptMission', customerId: walker, missionId: 'la-previa' });
    await reportAt(system, walker, 'plaza-independencia');
    // Compra sin haber aceptado ninguna misión: igual cuenta en consumo y en todas las etapas anteriores.
    const buyerOnly = await register(system, 'Compra directo');
    await ok(system, { type: 'purchaseItem', customerId: buyerOnly, itemId: 'pinta-frankie' });
    const full = await register(system, 'Completa');
    await ok(system, { type: 'acceptMission', customerId: full, missionId: 'la-previa' });
    await reportAt(system, full, 'plaza-independencia');
    await reportAt(system, full, 'plaza-independencia');
    clock.advance(20_000);
    const finished = await reportAt(system, full, 'plaza-independencia');
    await ok(system, { type: 'redeemBenefit', customerId: full, grantId: finished.player.wallet.grants[0]?.grantId ?? '' });
    await ok(system, { type: 'purchaseItem', customerId: full, itemId: 'pinta-frankie' });

    const report = await funnelOf(system);
    assert.deepEqual(report.steps.map((step) => step.stage), ['registro', 'descubrimiento', 'intencion', 'visita', 'consumo']);
    assert.deepEqual(counts(report), [5, 4, 3, 3, 2]);
    assert.deepEqual(report.redemption, { granted: 1, redeemed: 1, redeemers: 1 });
    assertNeverGrows(counts(report));
    assert.equal(report.purchases, 2);

    assertNeverGrows(counts(await funnelOf(system, '?category=bar')));
    assertNeverGrows(counts(await funnelOf(system, `?from=0&to=${clock.now() + 1}`)));
    assert.equal((await system.get('/api/metrics/funnel?category=nada')).status, 400);

    const segments = await segmentsOf(system);
    assert.deepEqual(segments.summary.map((row) => row.segment), [...SEGMENTS]);
    assert.equal(segments.customers.length, 5);
    assert.equal(segments.summary.reduce((sum, row) => sum + row.customers, 0), 5);
    assert.equal(segments.summary.find((row) => row.segment === 'nuevo')?.customers, 2);
    assert.equal(segments.summary.find((row) => row.segment === 'explorador')?.customers, 1);
    assert.equal(segments.summary.find((row) => row.segment === 'ocasional')?.customers, 2);
  });
});

test('criterio 10: correr el simulador contra el mismo sistema cambia lo que devuelven las métricas', async () => {
  const clock = createSimClock(T0);
  const system = await startSystem({ clock });
  try {
    const before = { funnel: await funnelOf(system), segments: await segmentsOf(system) };
    assert.deepEqual(counts(before.funnel), [0, 0, 0, 0, 0]);
    assert.equal(before.segments.customers.length, 0);

    const report = await runSimulation(system.app, clock, { customers: 60, days: 60, seed: 42, endMs: T0 });
    assert.equal(report.customersCreated, 60);

    const after = { funnel: await funnelOf(system), segments: await segmentsOf(system) };
    assert.equal(counts(after.funnel)[0], 60);
    assertNeverGrows(counts(after.funnel));
    assert.equal(counts(after.funnel)[4], new Set(after.segments.customers.filter((c) => c.purchases > 0).map((c) => c.customerId)).size, 'consumo son los clientes que compraron');
    assert.ok(after.funnel.redemption.redeemed > 0 && after.funnel.redemption.redeemers > 0, 'hay canjes');
    assert.ok(after.funnel.purchases > 0 && after.funnel.byCategory.length > 1);
    assert.equal(after.segments.customers.length, 60);
    const present = after.segments.summary.filter((row) => row.customers > 0).map((row) => row.segment);
    assert.deepEqual(present, [...SEGMENTS], 'aparecen los seis segmentos');
    const sample = after.segments.customers.find((customer) => customer.purchases > 0);
    assert.ok(sample);
    assert.equal((await player(system, sample.customerId)).name, sample.name);
  } finally {
    await system.close();
  }
});

test('criterio 11: los datos sobreviven a reiniciar: se cierra todo y una aplicación nueva encuentra al jugador con su wallet', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mysterik-e2e-'));
  const file = join(dir, 'mysterik.db');
  try {
    const clock = fakeClock();
    const firstStore = openSqliteEventStore(file);
    const first = await startSystem({ store: firstStore, clock, idPrefix: 'antes' });
    const id = await register(first, 'Persistente');
    await ok(first, { type: 'acceptMission', customerId: id, missionId: 'la-previa' });
    await reportAt(first, id, 'plaza-independencia');
    await reportAt(first, id, 'plaza-independencia');
    clock.advance(20_000);
    await reportAt(first, id, 'plaza-independencia');
    await ok(first, { type: 'purchaseItem', customerId: id, itemId: 'cubierto-martino' });
    await ok(first, { type: 'reserveSeats', customerId: id, sessionId: 'martino-sunset', seatIds: ['A1'] });
    const walletBefore = (await player(first, id)).wallet;
    assert.deepEqual([walletBefore.xp, walletBefore.points, walletBefore.grants.length], [60, 10 + 65 + 40, 1]);
    await first.close();
    firstStore.close();

    const secondStore = openSqliteEventStore(file);
    const second = await startSystem({ store: secondStore, clock, idPrefix: 'despues' });
    try {
      const after = await player(second, id);
      assert.equal(after.name, 'Persistente');
      assert.deepEqual(after.wallet, walletBefore);
      assert.deepEqual(after.missions.completed, ['la-previa']);
      assert.equal(counts(await funnelOf(second))[0], 1);
      const seats = (await second.get('/api/sessions/martino-sunset/seats')).body;
      assert.equal(seats.seats.find((s: { id: string }) => s.id === 'A1').taken, true);
      const another = await register(second, 'Nuevo');
      assert.notEqual(another, id);
      assert.equal((await segmentsOf(second)).customers.length, 2);
    } finally {
      await second.close();
      secondStore.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
