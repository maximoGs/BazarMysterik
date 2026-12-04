import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATEGORIES } from './catalog.ts';
import type { Category } from './catalog.ts';
import type { DomainEvent } from './events.ts';
import { FUNNEL_STAGES, computeFunnel } from './funnel.ts';
import type { FunnelFilter } from './funnel.ts';

const reg = (customerId: string, at = 0): DomainEvent => ({ type: 'CustomerRegistered', customerId, at, name: customerId });
const accepted = (customerId: string, at = 2): DomainEvent => ({ type: 'MissionAccepted', customerId, at, missionId: 'm1', category: 'bar' });
const bought = (customerId: string, category: Category, amountArs: number, at = 4): DomainEvent => ({
  type: 'PurchaseMade', customerId, at, venueId: 'v1', category, itemId: 'i1', amountArs, pointsEarned: 1,
});

test('conversiones: son customers sobre la etapa anterior y sobre la primera', () => {
  const events = [reg('a'), reg('b'), reg('c'), reg('d'), accepted('a'), accepted('b')];
  const [registro, descubrimiento, intencion, visita] = computeFunnel(events, {}).steps;
  assert.equal(registro?.conversionFromPrev, null);
  assert.equal(registro?.conversionFromTop, 1);
  assert.equal(descubrimiento?.conversionFromPrev, 0.5);
  assert.equal(intencion?.conversionFromPrev, 1);
  assert.equal(intencion?.conversionFromTop, 0.5);
  assert.equal(visita?.conversionFromPrev, 0);
});

test('conversiones: son null cuando el divisor es 0', () => {
  const empty = computeFunnel([], {}).steps;
  for (const step of empty) {
    assert.equal(step.conversionFromPrev, null);
    assert.equal(step.conversionFromTop, null);
  }
  const onlyRegistered = computeFunnel([reg('a')], {}).steps;
  assert.equal(onlyRegistered[2]?.conversionFromPrev, null);
  assert.equal(onlyRegistered[2]?.conversionFromTop, 0);
});

test('consumo: purchases, revenueArs y avgTicketArs salen de las compras, aunque el dueño no cuente en las etapas', () => {
  const report = computeFunnel([reg('a'), bought('a', 'bar', 100), bought('ghost', 'bar', 201)], {});
  assert.equal(report.steps[4]?.customers, 1);
  assert.equal(report.purchases, 2);
  assert.equal(report.revenueArs, 301);
  assert.equal(report.avgTicketArs, 151);
});

test('consumo: avgTicketArs se redondea y es null sin compras', () => {
  assert.equal(computeFunnel([bought('a', 'bar', 100), bought('a', 'bar', 101), bought('a', 'bar', 100)], {}).avgTicketArs, 100);
  assert.equal(computeFunnel([bought('a', 'bar', 1), bought('a', 'bar', 2)], {}).avgTicketArs, 2);
  const none = computeFunnel([reg('a')], {});
  assert.equal(none.avgTicketArs, null);
  assert.equal(none.purchases, 0);
  assert.equal(none.revenueArs, 0);
});

test('consumo: las compras respetan el filtro de ventana y de categoría', () => {
  const events = [bought('a', 'bar', 100, 5), bought('a', 'bar', 200, 10), bought('a', 'fiesta', 400, 10), bought('a', 'bar', 800, 20)];
  const report = computeFunnel(events, { fromMs: 10, toMs: 20, category: 'bar' });
  assert.equal(report.purchases, 1);
  assert.equal(report.revenueArs, 200);
});

test('byCategory: solo categorías con compras, por revenueArs descendente', () => {
  const report = computeFunnel([bought('a', 'bar', 100), bought('a', 'plaza', 500), bought('a', 'plaza', 50), bought('b', 'fiesta', 300)], {});
  assert.deepEqual(report.byCategory, [
    { category: 'plaza', purchases: 2, revenueArs: 550 },
    { category: 'fiesta', purchases: 1, revenueArs: 300 },
    { category: 'bar', purchases: 1, revenueArs: 100 },
  ]);
});

test('byCategory: ordena por monto aunque el orden por cantidad de compras sería otro', () => {
  const events = [bought('a', 'bar', 100), bought('a', 'bar', 100), bought('a', 'bar', 100), bought('b', 'plaza', 500)];
  assert.deepEqual(computeFunnel(events, {}).byCategory.map((row) => [row.category, row.purchases]), [['plaza', 1], ['bar', 3]]);
});

test('byCategory: los empates de revenueArs siguen el orden de CATEGORIES', () => {
  const events = [bought('a', 'plaza', 100), bought('a', 'bodega', 100), bought('a', 'bar', 100)];
  assert.deepEqual(computeFunnel(events, {}).byCategory.map((row) => row.category), ['bodega', 'bar', 'plaza']);
  assert.deepEqual(computeFunnel([], {}).byCategory, []);
});

const granted = (customerId: string, category: Category = 'bar', at = 6): DomainEvent => ({
  type: 'BenefitGranted', customerId, at, grantId: 'g', benefitId: 'b', category, source: 'mission', costPoints: 0,
});
const redeemedBy = (customerId: string, category: Category = 'bar', at = 7): DomainEvent => ({
  type: 'BenefitRedeemed', customerId, at, grantId: 'g', benefitId: 'b', category,
});

test('redemption: cuenta otorgados, canjes y clientes distintos que canjearon, sin filtros', () => {
  const events = [reg('a'), reg('b'), granted('a'), granted('a'), granted('b'), redeemedBy('a'), redeemedBy('a'), redeemedBy('b')];
  assert.deepEqual(computeFunnel(events, {}).redemption, { granted: 3, redeemed: 3, redeemers: 2 });
  assert.deepEqual(computeFunnel([], {}).redemption, { granted: 0, redeemed: 0, redeemers: 0 });
});

test('redemption: respeta la ventana y la categoría', () => {
  const events = [
    reg('a'), granted('a', 'bar', 5), granted('a', 'fiesta', 10), redeemedBy('a', 'bar', 6), redeemedBy('b', 'fiesta', 12), redeemedBy('a', 'bar', 30),
  ];
  assert.deepEqual(computeFunnel(events, { fromMs: 10, toMs: 20 }).redemption, { granted: 1, redeemed: 1, redeemers: 1 });
  assert.deepEqual(computeFunnel(events, { category: 'bar' }).redemption, { granted: 1, redeemed: 2, redeemers: 1 });
});

test('computeFunnel: no muta los eventos recibidos', () => {
  const events = [bought('a', 'plaza', 5), reg('a')];
  const copy = structuredClone(events);
  computeFunnel(events, { fromMs: 0 });
  assert.deepEqual(events, copy);
});

function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

function randomEvents(next: () => number): DomainEvent[] {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const events: DomainEvent[] = [];
  const total = Math.floor(next() * 40);
  for (let i = 0; i < total; i++) {
    const customerId = `c${Math.floor(next() * 6)}`;
    const at = Math.floor(next() * 100);
    const category = pick(CATEGORIES);
    const base = { customerId, at };
    switch (Math.floor(next() * 6)) {
      case 0: events.push({ ...base, type: 'CustomerRegistered', name: customerId }); break;
      case 1: events.push({ ...base, type: 'MissionViewed', missionId: 'm', category }); break;
      case 2: events.push({ ...base, type: 'MissionAccepted', missionId: 'm', category }); break;
      case 3: events.push({ ...base, type: 'ObjectiveCompleted', missionId: 'm', category, objectiveIndex: 0, kind: pick(['arrive', 'wait', 'purchase'] as const) }); break;
      case 4: events.push({ ...base, type: 'PurchaseMade', venueId: 'v', category, itemId: 'i', amountArs: 100, pointsEarned: 1 }); break;
      default: events.push({ ...base, type: 'BenefitRedeemed', grantId: 'g', benefitId: 'b', category });
    }
  }
  return events;
}

test('propiedad: customers nunca crece de una etapa a la siguiente, hay 5 etapas en orden y consumo son los clientes registrados que compraron', () => {
  const next = lcg(20_260_101);
  for (let run = 0; run < 200; run++) {
    const events = randomEvents(next);
    const filter = run % 3 === 0 ? {} : { fromMs: Math.floor(next() * 50), toMs: 50 + Math.floor(next() * 50), category: run % 2 === 0 ? pickCategory(next) : undefined };
    const steps = computeFunnel(events, filter).steps;
    assert.deepEqual(steps.map((s) => s.stage), [...FUNNEL_STAGES]);
    for (let i = 1; i < steps.length; i++) assert.ok((steps[i]?.customers ?? 0) <= (steps[i - 1]?.customers ?? 0), `corrida ${run}, etapa ${i}`);
    assert.equal(steps[4]?.customers, buyersOf(events, filter), `corrida ${run}: consumo`);
  }
});

function buyersOf(events: readonly DomainEvent[], filter: FunnelFilter): number {
  const inWindow = (event: DomainEvent): boolean =>
    (filter.fromMs === undefined || event.at >= filter.fromMs) && (filter.toMs === undefined || event.at < filter.toMs);
  const registered = new Set(events.filter((e) => e.type === 'CustomerRegistered' && (filter.toMs === undefined || e.at < filter.toMs)).map((e) => e.customerId));
  const buyers = new Set(
    events.filter((e) => e.type === 'PurchaseMade' && inWindow(e) && (filter.category === undefined || e.category === filter.category)).map((e) => e.customerId),
  );
  return [...buyers].filter((id) => registered.has(id)).length;
}

function pickCategory(next: () => number): Category {
  return CATEGORIES[Math.floor(next() * CATEGORIES.length)] as Category;
}
