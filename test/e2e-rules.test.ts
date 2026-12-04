import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertApiError, ok, player, register, withSystem } from './e2e-support.ts';

/** Criterios de aceptación 6 a 8 de SPEC.md por HTTP: las reglas que protegen las butacas y la wallet. */

test('criterio 6: dos clientes no pueden reservar la misma butaca, el segundo recibe seat_taken', async () => {
  await withSystem(async (system) => {
    const first = await register(system, 'Ana');
    const second = await register(system, 'Beto');
    const reserved = await ok(system, { type: 'reserveSeats', customerId: first, sessionId: 'upstairs-sabado', seatIds: ['A1', 'A2'] });
    assert.deepEqual(reserved.events.map((e) => e.type), ['SeatsReserved', 'PurchaseMade']);

    const clash = await system.send({ type: 'reserveSeats', customerId: second, sessionId: 'upstairs-sabado', seatIds: ['A2', 'A3'] });
    assertApiError(clash, 422, 'seat_taken');

    const seats = (await system.get('/api/sessions/upstairs-sabado/seats')).body;
    const taken = seats.seats.filter((s: { taken: boolean }) => s.taken).map((s: { id: string }) => s.id);
    assert.deepEqual(taken, ['A1', 'A2'], 'A3 no quedó reservada por el intento fallido');
    assert.equal((await player(system, second)).wallet.points, 0, 'el segundo no pagó nada');

    await ok(system, { type: 'reserveSeats', customerId: second, sessionId: 'upstairs-sabado', seatIds: ['A3'] });
  });
});

test('criterio 7: reclamar un beneficio sin puntos suficientes devuelve insufficient_points y el saldo no cambia', async () => {
  await withSystem(async (system) => {
    const id = await register(system);
    await ok(system, { type: 'purchaseItem', customerId: id, itemId: 'pinta-frankie' });
    const before = await player(system, id);
    assert.equal(before.wallet.points, 4);

    assertApiError(await system.send({ type: 'claimBenefit', customerId: id, benefitId: 'dos-por-uno-frankie' }), 422, 'insufficient_points');
    const after = await player(system, id);
    assert.deepEqual(after.wallet, before.wallet);
    assert.deepEqual(after.wallet.grants, []);
  });
});

test('criterio 8: canjear dos veces el mismo beneficio devuelve grant_already_redeemed', async () => {
  await withSystem(async (system) => {
    const id = await register(system);
    await ok(system, { type: 'purchaseItem', customerId: id, itemId: 'cubierto-martino' });
    const claimed = await ok(system, { type: 'claimBenefit', customerId: id, benefitId: 'copa-bienvenida-martino' });
    assert.equal(claimed.player.wallet.points, 65 - 40);
    const grantId = claimed.player.wallet.grants[0]?.grantId;
    assert.equal(typeof grantId, 'string');

    const first = await ok(system, { type: 'redeemBenefit', customerId: id, grantId: grantId as string });
    assert.deepEqual(first.events.map((e) => e.type), ['BenefitRedeemed']);
    assertApiError(await system.send({ type: 'redeemBenefit', customerId: id, grantId: grantId as string }), 422, 'grant_already_redeemed');
    assert.equal((await player(system, id)).wallet.grants.filter((g) => g.redeemedAt !== null).length, 1);
  });
});
