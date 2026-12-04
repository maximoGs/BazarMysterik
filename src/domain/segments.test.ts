import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Category } from './catalog.ts';
import type { DomainEvent } from './events.ts';
import { DAY_MS, SEGMENT_RULES, profileCustomer } from './segments.ts';

const WINDOW_MS = SEGMENT_RULES.windowDays * DAY_MS;

const NOW = 100 * DAY_MS;
const reg: DomainEvent = { type: 'CustomerRegistered', customerId: 'c1', at: NOW - DAY_MS, name: 'Ana' };
const oldReg: DomainEvent = { ...reg, at: NOW - 300 * DAY_MS };
const accepted: DomainEvent = { type: 'MissionAccepted', customerId: 'c1', at: NOW - DAY_MS, missionId: 'm1', category: 'bar' };
const oldAccepted: DomainEvent = { ...accepted, at: NOW - 300 * DAY_MS };
const viewedAt = (daysAgo: number): DomainEvent => ({ type: 'MissionViewed', customerId: 'c1', at: NOW - daysAgo * DAY_MS, missionId: 'm1', category: 'bar' });
const bought = (daysAgo: number, amountArs = 1000, category: Category = 'bar'): DomainEvent => ({
  type: 'PurchaseMade', customerId: 'c1', at: NOW - daysAgo * DAY_MS, venueId: 'v1', category, itemId: 'i1', amountArs, pointsEarned: 1,
});
const segmentOf = (events: DomainEvent[]) => profileCustomer('c1', events, NOW).segment;

test('segmento nuevo: registrado sin compras ni misión aceptada', () => {
  assert.equal(segmentOf([reg]), 'nuevo');
  assert.equal(segmentOf([]), 'nuevo');
});

test('segmento explorador: aceptó una misión y nunca compró', () => {
  assert.equal(segmentOf([reg, accepted]), 'explorador');
});

test('segmento dormido: compró alguna vez pero nada dentro de la ventana', () => {
  assert.equal(segmentOf([oldReg, bought(60)]), 'dormido');
});

test('segmento dormido: registrado hace 300 días sin nada más', () => {
  assert.equal(segmentOf([oldReg]), 'dormido');
});

test('segmento dormido: aceptó una misión hace 300 días y no hizo nada después', () => {
  assert.equal(segmentOf([oldReg, oldAccepted]), 'dormido');
});

test('segmento explorador: compró hace 60 días y miró una misión ayer', () => {
  assert.equal(segmentOf([oldReg, bought(60), viewedAt(1)]), 'explorador');
});

test('segmento nuevo: solo miró una misión ayer', () => {
  assert.equal(segmentOf([oldReg, viewedAt(1)]), 'nuevo');
});

test('segmento dormido: el borde exacto es windowDays días sin eventos, un milisegundo menos no', () => {
  const lastAt = (at: number): DomainEvent => ({ ...viewedAt(0), at });
  assert.equal(segmentOf([oldReg, lastAt(NOW - WINDOW_MS)]), 'dormido');
  assert.equal(segmentOf([oldReg, lastAt(NOW - WINDOW_MS + 1)]), 'nuevo');
});

test('segmento dormido: cuenta el evento más reciente, sea del tipo que sea, sin importar el orden', () => {
  assert.equal(segmentOf([viewedAt(1), oldReg, bought(60)]), 'explorador');
});

test('ventana: una compra con at igual a now cuenta dentro de la ventana', () => {
  const profile = profileCustomer('c1', [reg, bought(0, 500)], NOW);
  assert.equal(profile.purchasesInWindow, 1);
  assert.equal(profile.spendInWindowArs, 500);
  assert.equal(profile.segment, 'ocasional');
});

test('segmento ocasional: una compra dentro de la ventana', () => {
  assert.equal(segmentOf([reg, bought(5)]), 'ocasional');
});

test('segmento habitue: habitueMinPurchases compras en la ventana', () => {
  const events = [reg, ...Array.from({ length: SEGMENT_RULES.habitueMinPurchases }, () => bought(3, 1000))];
  assert.equal(segmentOf(events), 'habitue');
  assert.equal(segmentOf(events.slice(0, -1)), 'ocasional');
});

test('segmento vip por cantidad: vipMinPurchases compras en la ventana', () => {
  const events = [reg, ...Array.from({ length: SEGMENT_RULES.vipMinPurchases }, () => bought(3, 100))];
  assert.equal(segmentOf(events), 'vip');
  assert.equal(segmentOf(events.slice(0, -1)), 'habitue');
});

test('segmento vip por gasto: una sola compra que alcanza vipMinSpendArs', () => {
  assert.equal(segmentOf([reg, bought(1, SEGMENT_RULES.vipMinSpendArs)]), 'vip');
  assert.equal(segmentOf([reg, bought(1, SEGMENT_RULES.vipMinSpendArs - 1)]), 'ocasional');
});

test('orden de reglas: vip gana sobre habitue y ocasional cuando se cumplen varias', () => {
  const events = [reg, accepted, bought(1, SEGMENT_RULES.vipMinSpendArs / 2), bought(2, SEGMENT_RULES.vipMinSpendArs / 2)];
  assert.equal(segmentOf(events), 'vip');
});

test('el gasto vip cuenta solo lo gastado dentro de la ventana', () => {
  assert.equal(segmentOf([reg, bought(90, SEGMENT_RULES.vipMinSpendArs), bought(1, 10)]), 'ocasional');
});

test('ventana: una compra hecha exactamente hace windowDays días queda afuera', () => {
  const profile = profileCustomer('c1', [oldReg, bought(SEGMENT_RULES.windowDays)], NOW);
  assert.equal(profile.purchasesInWindow, 0);
  assert.equal(profile.segment, 'dormido');
});

test('ventana: una compra un milisegundo más reciente que windowDays días queda adentro', () => {
  const edge = { ...(bought(SEGMENT_RULES.windowDays) as DomainEvent), at: NOW - SEGMENT_RULES.windowDays * DAY_MS + 1 };
  const profile = profileCustomer('c1', [reg, edge], NOW);
  assert.equal(profile.purchasesInWindow, 1);
  assert.equal(profile.spendInWindowArs, 1000);
  assert.equal(profile.segment, 'ocasional');
});

test('totales: purchases y lifetimeArs son históricos, los de ventana solo los recientes', () => {
  const profile = profileCustomer('c1', [reg, bought(2, 300), bought(50, 700)], NOW);
  assert.equal(profile.purchases, 2);
  assert.equal(profile.lifetimeArs, 1000);
  assert.equal(profile.purchasesInWindow, 1);
  assert.equal(profile.spendInWindowArs, 300);
});

test('inactiveDays: días enteros desde el último evento, del tipo que sea, y 0 sin eventos', () => {
  assert.equal(profileCustomer('c1', [oldReg, bought(40), viewedAt(3)], NOW).inactiveDays, 3);
  const edge: DomainEvent = { ...viewedAt(0), at: NOW - 2 * DAY_MS - (DAY_MS - 1) };
  assert.equal(profileCustomer('c1', [oldReg, edge], NOW).inactiveDays, 2);
  assert.equal(profileCustomer('c1', [oldReg, bought(0)], NOW).inactiveDays, 0);
  assert.equal(profileCustomer('c1', [], NOW).inactiveDays, 0);
});

test('recencyDays: días enteros desde la última compra', () => {
  const lastAt = NOW - 3 * DAY_MS - (DAY_MS - 1);
  const last = { ...(bought(0) as DomainEvent), at: lastAt };
  assert.equal(profileCustomer('c1', [reg, bought(40), last], NOW).recencyDays, 3);
  assert.equal(profileCustomer('c1', [reg, bought(2), bought(7)], NOW).recencyDays, 2);
  assert.equal(profileCustomer('c1', [reg, bought(0)], NOW).recencyDays, 0);
});

test('cliente sin compras: preferences vacío, topCategory y recencyDays null', () => {
  const profile = profileCustomer('c1', [reg, accepted], NOW);
  assert.deepEqual(profile.preferences, []);
  assert.equal(profile.topCategory, null);
  assert.equal(profile.recencyDays, null);
  assert.equal(profile.purchases, 0);
  assert.equal(profile.lifetimeArs, 0);
});

test('preferences: por monto descendente, share suma 1 y topCategory es la primera', () => {
  const profile = profileCustomer('c1', [reg, bought(1, 100, 'bar'), bought(2, 300, 'plaza'), bought(70, 100, 'bar')], NOW);
  assert.deepEqual(profile.preferences, [
    { category: 'plaza', amountArs: 300, share: 0.6 },
    { category: 'bar', amountArs: 200, share: 0.4 },
  ]);
  assert.equal(profile.topCategory, 'plaza');
  assert.ok(Math.abs(profile.preferences.reduce((total, p) => total + p.share, 0) - 1) < 1e-9);
});

test('preferences: los empates de monto siguen el orden de CATEGORIES', () => {
  const profile = profileCustomer('c1', [reg, bought(1, 100, 'plaza'), bought(1, 100, 'fiesta'), bought(1, 100, 'bodega')], NOW);
  assert.deepEqual(profile.preferences.map((p) => p.category), ['bodega', 'fiesta', 'plaza']);
  assert.equal(profile.topCategory, 'bodega');
});

test('perfil: name sale del CustomerRegistered y es vacío si no hay', () => {
  assert.equal(profileCustomer('c1', [reg], NOW).name, 'Ana');
  assert.equal(profileCustomer('c1', [accepted], NOW).name, '');
});

test('perfil: deepestStage es el del embudo y customerId se copia', () => {
  const profile = profileCustomer('zz', [reg, accepted], NOW);
  assert.equal(profile.deepestStage, 'intencion');
  assert.equal(profile.customerId, 'zz');
  assert.equal(profileCustomer('zz', [], NOW).deepestStage, null);
});

test('profileCustomer: no muta los eventos recibidos', () => {
  const events = [bought(9, 5, 'plaza'), reg, bought(1, 5, 'bar')];
  const copy = structuredClone(events);
  profileCustomer('c1', events, NOW);
  assert.deepEqual(events, copy);
});
