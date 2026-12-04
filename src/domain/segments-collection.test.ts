import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Category, Mission } from './catalog.ts';
import type { DomainEvent } from './events.ts';
import { DAY_MS, SEGMENTS, profileAll, profileCustomer, rankMissions, summarizeSegments } from './segments.ts';
import type { CustomerProfile } from './segments.ts';

const NOW = 100 * DAY_MS;
const reg = (customerId: string): DomainEvent => ({ type: 'CustomerRegistered', customerId, at: NOW - DAY_MS, name: `n-${customerId}` });
const bought = (customerId: string, amountArs: number, category: Category = 'bar', daysAgo = 1): DomainEvent => ({
  type: 'PurchaseMade', customerId, at: NOW - daysAgo * DAY_MS, venueId: 'v1', category, itemId: 'i1', amountArs, pointsEarned: 1,
});

test('profileAll: ordena por lifetimeArs descendente y desempata por customerId ascendente', () => {
  const events = [reg('b'), reg('a'), reg('c'), reg('d'), bought('b', 500), bought('c', 900), bought('a', 500)];
  assert.deepEqual(profileAll(events, NOW).map((p) => p.customerId), ['c', 'a', 'b', 'd']);
});

test('profileAll: ordena por lifetimeArs y no por el gasto en la ventana', () => {
  const events = [reg('a'), reg('b'), bought('a', 100, 'bar', 1), bought('b', 9000, 'bar', 90), bought('b', 10, 'bar', 1)];
  const profiles = profileAll(events, NOW);
  assert.deepEqual(profiles.map((p) => p.customerId), ['b', 'a']);
  assert.ok((profiles[0]?.spendInWindowArs ?? 0) < (profiles[1]?.spendInWindowArs ?? 0));
});

test('profileAll: ignora clientes sin CustomerRegistered', () => {
  const profiles = profileAll([reg('a'), bought('a', 10), bought('fantasma', 99999)], NOW);
  assert.deepEqual(profiles.map((p) => p.customerId), ['a']);
});

test('profileAll: arma cada perfil con solo los eventos de ese cliente', () => {
  const events = [reg('a'), reg('b'), bought('a', 100), bought('b', 700, 'plaza')];
  const profiles = profileAll(events, NOW);
  assert.deepEqual(profiles[0], profileCustomer('b', [reg('b'), bought('b', 700, 'plaza')], NOW));
  assert.equal(profiles[1]?.lifetimeArs, 100);
  assert.deepEqual(profileAll([], NOW), []);
});

test('profileAll: no muta los eventos recibidos', () => {
  const events = [bought('b', 5), reg('b'), reg('a')];
  const copy = structuredClone(events);
  profileAll(events, NOW);
  assert.deepEqual(events, copy);
});

const profileIn = (customerId: string, extra: DomainEvent[]): CustomerProfile => profileCustomer(customerId, [reg(customerId), ...extra], NOW);

test('summarizeSegments: devuelve los 6 segmentos en orden, incluidos los vacíos', () => {
  const summary = summarizeSegments([profileIn('a', [])]);
  assert.deepEqual(summary.map((s) => s.segment), [...SEGMENTS]);
  assert.equal(summary.length, 6);
  assert.equal(summary.find((s) => s.segment === 'vip')?.customers, 0);
});

test('summarizeSegments: suma spendInWindowArs y no lifetimeArs, aunque haya compras fuera de la ventana', () => {
  const profiles = [profileIn('a', [bought('a', 100, 'bar', 1), bought('a', 5000, 'bar', 90)]), profileIn('b', [bought('b', 40, 'bar', 2)])];
  const ocasional = summarizeSegments(profiles).find((s) => s.segment === 'ocasional');
  assert.equal(ocasional?.spendInWindowArs, 140);
  assert.equal(profiles[0]?.lifetimeArs, 5100);
});

test('summarizeSegments: sin perfiles todo es 0 y share es 0', () => {
  const summary = summarizeSegments([]);
  assert.equal(summary.length, 6);
  for (const row of summary) assert.deepEqual([row.customers, row.share, row.spendInWindowArs], [0, 0, 0]);
});

test('summarizeSegments: cuenta clientes, share sobre el total y suma el gasto de ventana', () => {
  const profiles = [
    profileIn('a', []),
    profileIn('b', []),
    profileIn('c', [bought('c', 100)]),
    profileIn('d', [bought('d', 300)]),
  ];
  const summary = summarizeSegments(profiles);
  assert.deepEqual(summary.find((s) => s.segment === 'nuevo'), { segment: 'nuevo', customers: 2, share: 0.5, spendInWindowArs: 0 });
  assert.deepEqual(summary.find((s) => s.segment === 'ocasional'), { segment: 'ocasional', customers: 2, share: 0.5, spendInWindowArs: 400 });
});

const mission = (id: string, category: Category): Mission => ({
  id, title: id, brief: '', category, venueId: 'v1', minLevel: 1, reward: { xp: 1, points: 1, benefitId: null },
  objectives: [{ kind: 'purchase', itemId: 'i1', hint: '' }],
});

test('rankMissions: primero las categorías con mayor share, y las sin compras al final', () => {
  const profile = profileIn('a', [bought('a', 100, 'plaza'), bought('a', 300, 'bar')]);
  const ranked = rankMissions([mission('m1', 'fiesta'), mission('m2', 'plaza'), mission('m3', 'bar')], profile);
  assert.deepEqual(ranked.map((m) => m.id), ['m3', 'm2', 'm1']);
});

test('rankMissions: es estable, conserva el orden de llegada dentro de una categoría y entre las sin compras', () => {
  const profile = profileIn('a', [bought('a', 100, 'bar')]);
  const input = [mission('f1', 'fiesta'), mission('b1', 'bar'), mission('r1', 'rooftop'), mission('b2', 'bar'), mission('f2', 'fiesta')];
  assert.deepEqual(rankMissions(input, profile).map((m) => m.id), ['b1', 'b2', 'f1', 'r1', 'f2']);
});

test('rankMissions: un perfil sin compras deja el orden original', () => {
  const input = [mission('x', 'plaza'), mission('y', 'bar'), mission('z', 'plaza')];
  assert.deepEqual(rankMissions(input, profileIn('a', [])).map((m) => m.id), ['x', 'y', 'z']);
});

test('rankMissions: no modifica el array recibido y devuelve una copia', () => {
  const profile = profileIn('a', [bought('a', 100, 'plaza')]);
  const input = [mission('m1', 'bar'), mission('m2', 'plaza')];
  const ranked = rankMissions(input, profile);
  assert.deepEqual(input.map((m) => m.id), ['m1', 'm2']);
  assert.notEqual(ranked, input);
  assert.deepEqual(ranked.map((m) => m.id), ['m2', 'm1']);
});
