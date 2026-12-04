import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item, Venue } from './catalog.ts';
import type { DecisionContext } from './events.ts';
import { ARS_PER_POINT, pointsForAmount, purchaseItem } from './purchases.ts';

const ctx: DecisionContext = { customerId: 'c1', now: 5_000, newId: 'id1' };
const venue: Venue = { id: 'v1', name: 'Bodega Uno', category: 'bodega', location: { lat: 0, lng: 0 }, blurb: '' };
const item: Item = { id: 'i1', venueId: 'v1', name: 'Malbec', priceArs: 4_500 };

test('pointsForAmount: un punto cada ARS_PER_POINT pesos, redondeando hacia abajo', () => {
  assert.equal(pointsForAmount(0), 0);
  assert.equal(pointsForAmount(ARS_PER_POINT - 1), 0);
  assert.equal(pointsForAmount(ARS_PER_POINT), 1);
  assert.equal(pointsForAmount(4_500), 4);
  assert.equal(pointsForAmount(12_000), 12);
});

test('pointsForAmount: montos negativos dan 0', () => {
  assert.equal(pointsForAmount(-1), 0);
  assert.equal(pointsForAmount(-5_000), 0);
});

test('pointsForAmount: montos no enteros dan 0 (los montos son pesos enteros)', () => {
  assert.equal(pointsForAmount(2_500.5), 0);
  assert.equal(pointsForAmount(Number.NaN), 0);
  assert.equal(pointsForAmount(Number.POSITIVE_INFINITY), 0);
});

test('purchaseItem: emite un único PurchaseMade con el lugar, la categoría, el ítem, el monto y los puntos', () => {
  assert.deepEqual(purchaseItem(item, venue, ctx), [
    {
      type: 'PurchaseMade',
      customerId: 'c1',
      at: 5_000,
      venueId: 'v1',
      category: 'bodega',
      itemId: 'i1',
      amountArs: 4_500,
      pointsEarned: 4,
    },
  ]);
});

test('purchaseItem: un ítem por debajo de ARS_PER_POINT se compra y da 0 puntos', () => {
  const [event] = purchaseItem({ ...item, priceArs: 999 }, venue, ctx);
  assert.equal(event?.type, 'PurchaseMade');
  if (event?.type === 'PurchaseMade') {
    assert.equal(event.amountArs, 999);
    assert.equal(event.pointsEarned, 0);
  }
});

test('purchaseItem: puntos ganados coinciden con pointsForAmount del precio y no muta los argumentos', () => {
  const frozenItem = Object.freeze({ ...item });
  const frozenVenue = Object.freeze({ ...venue });
  const events = purchaseItem(frozenItem, frozenVenue, Object.freeze({ ...ctx }));
  assert.equal(events.length, 1);
  const [event] = events;
  if (event?.type === 'PurchaseMade') assert.equal(event.pointsEarned, pointsForAmount(frozenItem.priceArs));
});
