import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Category } from './catalog.ts';
import type { DomainEvent } from './events.ts';
import { FUNNEL_STAGES, computeFunnel, deepestStage, stageOf } from './funnel.ts';

const reg = (customerId: string, at = 0): DomainEvent => ({ type: 'CustomerRegistered', customerId, at, name: customerId });
const viewed = (customerId: string, at = 1, category: Category = 'bar'): DomainEvent => ({ type: 'MissionViewed', customerId, at, missionId: 'm1', category });
const accepted = (customerId: string, at = 2, category: Category = 'bar'): DomainEvent => ({ type: 'MissionAccepted', customerId, at, missionId: 'm1', category });
const objective = (customerId: string, kind: 'arrive' | 'wait' | 'purchase' | 'reserve_seats', at = 3): DomainEvent => ({
  type: 'ObjectiveCompleted', customerId, at, missionId: 'm1', category: 'bar', objectiveIndex: 0, kind,
});
const bought = (customerId: string, at = 4, category: Category = 'bar', amountArs = 1000): DomainEvent => ({
  type: 'PurchaseMade', customerId, at, venueId: 'v1', category, itemId: 'i1', amountArs, pointsEarned: 10,
});
const redeemed = (customerId: string, at = 5): DomainEvent => ({ type: 'BenefitRedeemed', customerId, at, grantId: 'g1', benefitId: 'b1', category: 'bar' });

const counts = (events: readonly DomainEvent[], filter = {}): number[] => computeFunnel(events, filter).steps.map((s) => s.customers);

test('stageOf: CustomerRegistered evidencia registro', () => {
  assert.equal(stageOf(reg('c1')), 'registro');
});

test('stageOf: MissionViewed evidencia descubrimiento', () => {
  assert.equal(stageOf(viewed('c1')), 'descubrimiento');
});

test('stageOf: MissionAccepted evidencia intencion', () => {
  assert.equal(stageOf(accepted('c1')), 'intencion');
});

test('stageOf: ObjectiveCompleted arrive evidencia visita', () => {
  assert.equal(stageOf(objective('c1', 'arrive')), 'visita');
});

test('stageOf: ObjectiveCompleted que no es arrive no evidencia ninguna etapa', () => {
  for (const kind of ['wait', 'purchase', 'reserve_seats'] as const) assert.equal(stageOf(objective('c1', kind)), null);
});

test('stageOf: PurchaseMade evidencia consumo y BenefitRedeemed ya no evidencia ninguna etapa', () => {
  assert.equal(stageOf(bought('c1')), 'consumo');
  assert.equal(stageOf(redeemed('c1')), null);
});

test('stageOf: los eventos que no marcan etapa devuelven null', () => {
  const others: DomainEvent[] = [
    { type: 'MissionAbandoned', customerId: 'c1', at: 1, missionId: 'm1', category: 'bar' },
    { type: 'WaitStarted', customerId: 'c1', at: 1, missionId: 'm1', objectiveIndex: 0 },
    { type: 'WaitInterrupted', customerId: 'c1', at: 1, missionId: 'm1', objectiveIndex: 0 },
    { type: 'MissionCompleted', customerId: 'c1', at: 1, missionId: 'm1', category: 'bar', xp: 1, points: 1 },
    { type: 'SeatsReserved', customerId: 'c1', at: 1, sessionId: 's', venueId: 'v1', seatIds: ['A1'] },
    { type: 'BenefitGranted', customerId: 'c1', at: 1, grantId: 'g', benefitId: 'b', category: 'bar', source: 'mission', costPoints: 0 },
  ];
  for (const event of others) assert.equal(stageOf(event), null);
});

test('deepestStage: sin eventos o sin registro es null', () => {
  assert.equal(deepestStage([]), null);
  assert.equal(deepestStage([viewed('c1'), bought('c1')]), null);
});

test('deepestStage: recorre el embudo completo hasta consumo', () => {
  const all = [reg('c1'), accepted('c1'), objective('c1', 'arrive'), bought('c1')];
  assert.equal(deepestStage(all), 'consumo');
  assert.equal(deepestStage(all.slice(0, 3)), 'visita');
  assert.equal(deepestStage(all.slice(0, 2)), 'intencion');
  assert.equal(deepestStage([reg('c1'), viewed('c1')]), 'descubrimiento');
  assert.equal(deepestStage([reg('c1')]), 'registro');
});

test('deepestStage: canjear un beneficio no avanza el embudo', () => {
  assert.equal(deepestStage([reg('c1'), redeemed('c1')]), 'registro');
});

test('deepestStage: quien compró sin aceptar una misión igual llega a consumo', () => {
  assert.equal(deepestStage([reg('c1'), bought('c1')]), 'consumo');
});

test('deepestStage: la etapa más avanzada manda aunque falte evidencia de las intermedias', () => {
  assert.equal(deepestStage([reg('c1'), accepted('c1')]), 'intencion');
  assert.equal(deepestStage([reg('c1'), objective('c1', 'arrive')]), 'visita');
});

test('deepestStage: el orden temporal de los eventos no importa', () => {
  const ordered = [reg('c1', 1), accepted('c1', 2), objective('c1', 'arrive', 3), bought('c1', 4)];
  assert.equal(deepestStage([...ordered].reverse()), deepestStage(ordered));
  assert.equal(deepestStage([...ordered].reverse()), 'consumo');
});

test('deepestStage: no muta el arreglo recibido', () => {
  const events = [bought('c1', 9), reg('c1', 1)];
  const copy = structuredClone(events);
  deepestStage(events);
  assert.deepEqual(events, copy);
});

test('computeFunnel: un cliente que solo compra cuenta en las cinco etapas', () => {
  assert.deepEqual(counts([reg('c1'), bought('c1')]), [1, 1, 1, 1, 1]);
});

test('computeFunnel: cada cliente cuenta en su etapa más avanzada y en todas las anteriores', () => {
  const steps = counts([reg('c1'), bought('c1'), reg('c2'), accepted('c2'), objective('c2', 'arrive'), reg('c3'), viewed('c3')]);
  assert.deepEqual(steps, [3, 3, 2, 2, 1]);
});

test('computeFunnel: quien acepta, llega y canjea sin comprar queda en visita y suma en redemption', () => {
  const report = computeFunnel([reg('c1'), accepted('c1'), objective('c1', 'arrive'), redeemed('c1')], {});
  assert.deepEqual(report.steps.map((s) => s.customers), [1, 1, 1, 1, 0]);
  assert.equal(report.redemption.redeemed, 1);
  assert.equal(report.redemption.redeemers, 1);
});

test('computeFunnel: devuelve siempre las 5 etapas en orden, aun sin eventos', () => {
  const report = computeFunnel([], {});
  assert.deepEqual(report.steps.map((s) => s.stage), [...FUNNEL_STAGES]);
  assert.equal(FUNNEL_STAGES.length, 5);
  assert.deepEqual(counts([]), [0, 0, 0, 0, 0]);
});

test('computeFunnel: cuenta clientes distintos, no eventos', () => {
  assert.deepEqual(counts([reg('c1'), viewed('c1', 1), viewed('c1', 2), viewed('c1', 3)]), [1, 1, 0, 0, 0]);
});

test('computeFunnel: un cliente sin CustomerRegistered no cuenta en ninguna etapa pero sus compras suman', () => {
  const report = computeFunnel([bought('ghost', 4, 'bar', 700), bought('ghost', 5, 'bar', 300)], {});
  assert.deepEqual(report.steps.map((s) => s.customers), [0, 0, 0, 0, 0]);
  assert.equal(report.purchases, 2);
  assert.equal(report.revenueArs, 1000);
});

test('filtro: fromMs es inclusivo y toMs es exclusivo', () => {
  const events = [reg('c1', 0), viewed('c1', 10)];
  assert.equal(counts(events, { fromMs: 10 })[1], 1);
  assert.equal(counts(events, { fromMs: 11 })[1], 0);
  assert.equal(counts(events, { toMs: 10 })[1], 0);
  assert.equal(counts(events, { toMs: 11 })[1], 1);
});

test('filtro: CustomerRegistered solo respeta toMs, no fromMs', () => {
  const events = [reg('c1', 0), viewed('c1', 50)];
  assert.deepEqual(counts(events, { fromMs: 40 }), [1, 1, 0, 0, 0]);
  assert.deepEqual(counts(events, { toMs: 0 }), [0, 0, 0, 0, 0]);
});

test('filtro: CustomerRegistered posterior a toMs deja al cliente fuera', () => {
  assert.deepEqual(counts([reg('c1', 100), viewed('c1', 50)], { toMs: 80 }), [0, 0, 0, 0, 0]);
});

test('filtro: category descarta solo los eventos que la llevan y distinta', () => {
  const events = [reg('c1'), viewed('c1', 1, 'bar'), accepted('c1', 2, 'bar'), bought('c1', 3, 'fiesta')];
  assert.deepEqual(counts(events, { category: 'bar' }), [1, 1, 1, 0, 0]);
  assert.deepEqual(counts(events, { category: 'plaza' }), [1, 0, 0, 0, 0]);
});

test('filtro: los eventos sin campo category pasan siempre (CustomerRegistered)', () => {
  assert.equal(counts([reg('c1')], { category: 'rooftop' })[0], 1);
});
