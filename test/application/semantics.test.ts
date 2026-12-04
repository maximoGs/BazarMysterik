import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryEventStore } from '../../src/adapters/store/memory-event-store.ts';
import { FAR, accept, at, buy, errorCode, harness, register, reserve } from './support.ts';

test('cada comando lee el reloj una sola vez y pide un solo id, también si el comando falla', async () => {
  const h = harness();
  const id = await register(h);
  assert.deepEqual([h.clock.reads, h.ids.issued.length], [1, 1]);
  await buy(h, id, 'pinta-frankie');
  assert.deepEqual([h.clock.reads, h.ids.issued.length], [2, 2]);
  await h.app.execute({ type: 'purchaseItem', customerId: id, itemId: 'no-existe' });
  assert.deepEqual([h.clock.reads, h.ids.issued.length], [3, 3]);
  await h.app.execute({ type: 'abandonMission', customerId: id });
  assert.deepEqual([h.clock.reads, h.ids.issued.length], [4, 4]);
});

test('una compra con misión activa también usa una sola hora y un solo id para todos los eventos', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'ronda-en-frankie');
  await at(h, id, 'frankie-reserva');
  const reads = h.clock.reads;
  const out = await buy(h, id, 'pinta-frankie');
  assert.equal(h.clock.reads, reads + 1);
  assert.equal(new Set(out.events.map((e) => e.at)).size, 1);
});

test('el id nuevo del comando es el del beneficio que otorga una misión completada', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'la-previa');
  await at(h, id, 'plaza-independencia');
  await at(h, id, 'plaza-independencia');
  h.clock.advance(20_000);
  const out = await at(h, id, 'plaza-independencia');
  const granted = out.events.find((e) => e.type === 'BenefitGranted');
  assert.equal(granted?.type === 'BenefitGranted' && granted.grantId, h.ids.issued.at(-1));
});

test('los eventos devueltos llevan seq y son los que quedaron en el store', async () => {
  const h = harness();
  const id = await register(h);
  const out = await reserve(h, id, 'upstairs-sabado', ['A1', 'A2']);
  const log = await h.store.readAll();
  assert.deepEqual(out.events, log.slice(-out.events.length));
  assert.deepEqual(log.map((e) => e.seq), log.map((_, index) => index + 1));
});

test('un comando con error no escribe nada en el log', async () => {
  const h = harness();
  const id = await register(h);
  const before = await h.store.readAll();
  await h.app.execute({ type: 'acceptMission', customerId: id, missionId: 'el-cubierto' });
  await h.app.execute({ type: 'reserveSeats', customerId: id, sessionId: 'upstairs-sabado', seatIds: ['Z9'] });
  assert.deepEqual(await h.store.readAll(), before);
});

test('reportPosition sin misión activa no cambia nada y deja el log intacto', async () => {
  const h = harness();
  const id = await register(h);
  const before = await h.store.readAll();
  const out = await h.app.execute({ type: 'reportPosition', customerId: id, position: FAR });
  assert.deepEqual(out.ok && out.value.events, []);
  assert.deepEqual(await h.store.readAll(), before);
});

test('concurrencia: muchas reservas simultáneas de la misma butaca, exactamente una gana y el resto recibe seat_taken', async () => {
  const h = harness();
  const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => register(h, `Cliente ${i}`)));
  const results = await Promise.all(ids.map((customerId) => h.app.execute({ type: 'reserveSeats', customerId, sessionId: 'upstairs-sabado', seatIds: ['A1'] })));
  const winners = results.filter((result) => result.ok);
  assert.equal(winners.length, 1);
  const rejected = results.filter((result) => !result.ok).map(errorCode);
  assert.deepEqual(rejected, Array(11).fill('seat_taken'));
  const reserved = (await h.store.readAll()).filter((e) => e.type === 'SeatsReserved');
  assert.equal(reserved.length, 1);
  assert.deepEqual(reserved[0]?.type === 'SeatsReserved' && reserved[0].seatIds, ['A1']);
});

test('concurrencia: dos reclamos simultáneos del mismo cliente con puntos para uno solo, uno gana y el otro recibe insufficient_points', async () => {
  const h = harness();
  const id = await register(h);
  await buy(h, id, 'burger-frankie'); // 11 puntos
  await buy(h, id, 'pinta-frankie'); // 4 puntos: 15 en total, justo lo que cuesta dos-por-uno-frankie
  const benefitId = 'dos-por-uno-frankie';
  const results = await Promise.all([1, 2].map(() => h.app.execute({ type: 'claimBenefit', customerId: id, benefitId })));
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.deepEqual(results.filter((result) => !result.ok).map(errorCode), ['insufficient_points']);
  const after = await h.app.player(id);
  assert.equal(after.ok && after.value.wallet.points, 0);
});

test('concurrencia: cada comando toma una sola hora y un solo id, aunque corran a la vez', async () => {
  const h = harness();
  const ids = await Promise.all(Array.from({ length: 5 }, () => register(h)));
  assert.deepEqual([h.clock.reads, h.ids.issued.length], [5, 5]);
  const reads = h.clock.reads;
  await Promise.all(ids.map((customerId) => h.app.execute({ type: 'reserveSeats', customerId, sessionId: 'upstairs-sabado', seatIds: ['A1'] })));
  assert.equal(h.clock.reads, reads + 5);
  assert.equal(h.ids.issued.length, 10);
});

test('la vista del jugador incluye los eventos recién guardados y los que otro escribió antes', async () => {
  const inner = createMemoryEventStore();
  const rival = harness({ store: inner, idPrefix: 'rival' });
  const h = harness({ store: inner });
  const beto = await register(rival, 'Beto');
  await reserve(rival, beto, 'upstairs-sabado', ['A1']);
  const ana = await register(h, 'Ana');
  const out = await reserve(h, ana, 'upstairs-sabado', ['B1']);
  assert.equal(out.player.name, 'Ana');
  const seats = await h.app.seats('upstairs-sabado');
  assert.deepEqual(seats.ok && seats.value.seats.filter((s) => s.taken).map((s) => s.id), ['A1', 'B1']);
});
