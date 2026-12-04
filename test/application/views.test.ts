import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEGMENT_RULES } from '../../src/domain/segments.ts';
import { MENDOZA_CATALOG } from '../../src/seed/mendoza.ts';
import { T0, accept, buy, completeLaPrevia, errorCode, harness, register, reserve, run, value } from './support.ts';

test('PlayerView: después de un comando trae hora, wallet, nivel, misiones, recomendadas, bloqueadas y perfil', async () => {
  const h = harness();
  const id = await register(h, 'Ana');
  await completeLaPrevia(h, id); // 60 XP, 10 puntos, beneficio de la Trafic
  const { player } = await buy(h, id, 'cubierto-martino'); // 65 puntos más, categoría bodega
  assert.equal(player.customerId, id);
  assert.equal(player.name, 'Ana');
  assert.equal(player.now, T0 + 20_000);
  assert.deepEqual([player.wallet.points, player.wallet.xp], [75, 60]);
  assert.deepEqual(player.wallet.grants.map((g) => g.benefitId), ['trafic-bonificada']);
  assert.deepEqual(player.level, { level: 1, title: 'Turista', nextLevelXp: 100 });
  assert.deepEqual(player.missions, { active: null, completed: ['la-previa'] });
  assert.deepEqual(player.recommendedMissionIds, ['el-cubierto', 'ronda-en-frankie', 'butacas-en-las-alturas', 'la-noche-mas-larga']);
  assert.deepEqual(player.lockedMissionIds, ['el-cubierto', 'butacas-en-las-alturas', 'la-noche-mas-larga']);
  assert.equal(player.profile.topCategory, 'bodega');
  assert.equal(player.profile.segment, 'ocasional');
  assert.equal(player.profile.lifetimeArs, 65_000);
});

test('PlayerView: un jugador sin compras recibe las misiones en el orden del catálogo, y las completadas no aparecen', async () => {
  const h = harness();
  const id = await register(h);
  const fresh = (await run(h, { type: 'viewMission', customerId: id, missionId: 'la-previa' })).player;
  assert.deepEqual(fresh.recommendedMissionIds, MENDOZA_CATALOG.missions.map((m) => m.id));
  const done = await completeLaPrevia(h, id);
  assert.equal(done.recommendedMissionIds.includes('la-previa'), false);
  assert.equal(done.lockedMissionIds.includes('la-previa'), false);
});

test('PlayerView: app.player() devuelve la misma vista que el comando, con la hora actual del reloj', async () => {
  const h = harness();
  const id = await register(h);
  const out = await accept(h, id, 'la-previa');
  h.clock.advance(5_000);
  const player = value(await h.app.player(id));
  assert.deepEqual({ ...player, now: 0 }, { ...out.player, now: 0 });
  assert.equal(player.now, T0 + 5_000);
});

test('app.player() con un id que no está registrado da customer_not_found', async () => {
  assert.equal(errorCode(await harness().app.player('nadie')), 'customer_not_found');
});

test('SeatView: trae la sesión, el máximo por reserva y todas las butacas con su ocupación', async () => {
  const h = harness();
  const id = await register(h);
  await reserve(h, id, 'upstairs-sabado', ['A2', 'B1']);
  const view = value(await h.app.seats('upstairs-sabado'));
  assert.equal(view.session.id, 'upstairs-sabado');
  assert.equal(view.maxSeats, 6);
  assert.equal(view.seats.length, 30);
  assert.deepEqual(view.seats.slice(0, 3).map((s) => [s.id, s.zone, s.priceArs, s.taken]), [
    ['A1', 'vip', 30_000, false],
    ['A2', 'vip', 30_000, true],
    ['A3', 'vip', 30_000, false],
  ]);
  assert.deepEqual(view.seats.filter((s) => s.taken).map((s) => s.id), ['A2', 'B1']);
});

test('SeatView: la ocupación es por sesión, no se mezcla entre sesiones', async () => {
  const h = harness();
  const id = await register(h);
  await reserve(h, id, 'upstairs-sabado', ['A1']);
  const other = value(await h.app.seats('newrock-proxima'));
  assert.equal(other.seats.some((s) => s.taken), false);
});

test('app.seats() con una sesión que no está en el catálogo da session_not_found', async () => {
  assert.equal(errorCode(await harness().app.seats('no-existe')), 'session_not_found');
});

test('funnel: se calcula sobre el log real y respeta el filtro', async () => {
  const h = harness();
  const ana = await register(h, 'Ana');
  const beto = await register(h, 'Beto');
  await register(h, 'Cora');
  await run(h, { type: 'viewMission', customerId: beto, missionId: 'la-previa' });
  await run(h, { type: 'viewMission', customerId: ana, missionId: 'la-previa' });
  await buy(h, ana, 'pinta-frankie');
  const report = await h.app.funnel({});
  assert.deepEqual(report.steps.map((s) => [s.stage, s.customers]), [
    ['registro', 3],
    ['descubrimiento', 2],
    ['intencion', 1],
    ['visita', 1],
    ['consumo', 1], // Ana compró: cuenta en consumo y en todas las etapas anteriores
  ]);
  assert.deepEqual(report.redemption, { granted: 0, redeemed: 0, redeemers: 0 });
  assert.deepEqual([report.purchases, report.revenueArs], [1, 4_500]);
  const bodega = await h.app.funnel({ category: 'bodega' });
  assert.equal(bodega.purchases, 0);
});

test('segments: perfiles de todos los clientes, resumen por segmento y reglas, con la hora del reloj', async () => {
  const h = harness();
  const ana = await register(h, 'Ana');
  await register(h, 'Beto');
  await buy(h, ana, 'cubierto-martino');
  h.clock.advance(1_000);
  const report = await h.app.segments();
  assert.equal(report.generatedAt, T0 + 1_000);
  assert.equal(report.rules, SEGMENT_RULES);
  assert.deepEqual(report.customers.map((c) => [c.name, c.segment]), [['Ana', 'ocasional'], ['Beto', 'nuevo']]);
  assert.deepEqual(report.customers.map((c) => c.inactiveDays), [0, 0]);
  assert.deepEqual(report.summary.map((s) => [s.segment, s.customers]), [
    ['nuevo', 1],
    ['explorador', 0],
    ['ocasional', 1],
    ['habitue', 0],
    ['vip', 0],
    ['dormido', 0],
  ]);
});
