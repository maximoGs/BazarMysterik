import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WAIT_GRACE_MS } from '../../src/domain/missions.ts';
import { FAR, accept, at, completeLaPrevia, errorCode, harness, register, run, typesOf } from './support.ts';

test('criterio 4: salir del radio durante la espera la reinicia', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'la-previa');
  await at(h, id, 'plaza-independencia');
  assert.deepEqual(typesOf((await at(h, id, 'plaza-independencia')).events), ['WaitStarted']);
  h.clock.advance(19_000);
  const out = await run(h, { type: 'reportPosition', customerId: id, position: FAR });
  assert.deepEqual(typesOf(out.events), ['WaitInterrupted']);
  assert.equal(out.player.missions.active?.waitStartedAt, null);
  // Vuelve: la espera arranca de nuevo y los 19 s anteriores no cuentan.
  assert.deepEqual(typesOf((await at(h, id, 'plaza-independencia')).events), ['WaitStarted']);
  h.clock.advance(19_000);
  assert.deepEqual((await at(h, id, 'plaza-independencia')).events, []);
  h.clock.advance(1_000);
  assert.deepEqual(typesOf((await at(h, id, 'plaza-independencia')).events), ['ObjectiveCompleted', 'MissionCompleted', 'BenefitGranted']);
});

test('criterio 6: dos clientes no pueden reservar la misma butaca, el segundo recibe seat_taken', async () => {
  const h = harness();
  const ana = await register(h, 'Ana');
  const beto = await register(h, 'Beto');
  await run(h, { type: 'reserveSeats', customerId: ana, sessionId: 'newrock-proxima', seatIds: ['C3'] });
  const second = await h.app.execute({ type: 'reserveSeats', customerId: beto, sessionId: 'newrock-proxima', seatIds: ['C3'] });
  assert.equal(errorCode(second), 'seat_taken');
  const reserved = (await h.store.readAll()).filter((e) => e.type === 'SeatsReserved');
  assert.equal(reserved.length, 1);
});

test('criterio 7: reclamar un beneficio sin puntos suficientes da insufficient_points y el saldo no cambia', async () => {
  const h = harness();
  const id = await register(h);
  const before = (await completeLaPrevia(h, id)).wallet; // 10 puntos
  const result = await h.app.execute({ type: 'claimBenefit', customerId: id, benefitId: 'copa-bienvenida-martino' }); // cuesta 40
  assert.equal(errorCode(result), 'insufficient_points');
  const after = await h.app.player(id);
  assert.deepEqual(after.ok && after.value.wallet, before);
  assert.equal(before.points, 10);
});

test('criterio 8: canjear dos veces el mismo beneficio da grant_already_redeemed', async () => {
  const h = harness();
  const id = await register(h);
  const { wallet } = await completeLaPrevia(h, id);
  const grantId = wallet.grants[0]!.grantId;
  await run(h, { type: 'redeemBenefit', customerId: id, grantId });
  const again = await h.app.execute({ type: 'redeemBenefit', customerId: id, grantId });
  assert.equal(errorCode(again), 'grant_already_redeemed');
});

test('criterio 4b: un reporte que llega pasado el margen de la espera la reinicia en vez de cumplirla', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'la-previa');
  await at(h, id, 'plaza-independencia');
  await at(h, id, 'plaza-independencia');
  h.clock.advance(20_000 + WAIT_GRACE_MS + 1);
  const late = await at(h, id, 'plaza-independencia');
  assert.deepEqual(typesOf(late.events), ['WaitInterrupted', 'WaitStarted']);
  assert.equal(late.player.missions.active?.waitStartedAt, h.clock.now());
  assert.equal(late.player.missions.completed.length, 0);
  h.clock.advance(20_000 + WAIT_GRACE_MS);
  assert.deepEqual(typesOf((await at(h, id, 'plaza-independencia')).events), ['ObjectiveCompleted', 'MissionCompleted', 'BenefitGranted']);
});
