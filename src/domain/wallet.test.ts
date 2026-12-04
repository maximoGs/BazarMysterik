import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Benefit } from './catalog.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { EMPTY_WALLET, LEVELS, claimBenefit, foldWallet, levelForXp, redeemBenefit } from './wallet.ts';
import type { Wallet } from './wallet.ts';

const ctx: DecisionContext = { customerId: 'c1', now: 7_000, newId: 'g-new' };
const benefit: Benefit = { id: 'b1', title: 'Copa', description: '', venueId: 'v1', category: 'bar', costPoints: 10 };

const mission = (points: number, xp: number): DomainEvent => ({
  type: 'MissionCompleted', customerId: 'c1', at: 1, missionId: 'm1', category: 'bar', xp, points,
});
const purchase = (pointsEarned: number): DomainEvent => ({
  type: 'PurchaseMade', customerId: 'c1', at: 2, venueId: 'v1', category: 'bar', itemId: 'i1', amountArs: pointsEarned * 1000, pointsEarned,
});
const granted = (grantId: string, costPoints: number, at = 3, source: 'mission' | 'claim' = 'claim'): DomainEvent => ({
  type: 'BenefitGranted', customerId: 'c1', at, grantId, benefitId: 'b1', category: 'bar', source, costPoints,
});
const redeemed = (grantId: string, at = 4): DomainEvent => ({
  type: 'BenefitRedeemed', customerId: 'c1', at, grantId, benefitId: 'b1', category: 'bar',
});

function errorCode(result: { ok: boolean; error?: { code: string } }): string | null {
  return result.ok ? null : (result.error?.code ?? null);
}

// levelForXp

test('levelForXp: XP 0 es el nivel 1 con nextLevelXp 100', () => {
  assert.deepEqual(levelForXp(0), { level: 1, title: 'Turista', nextLevelXp: 100 });
});

test('levelForXp: XP negativa cuenta como 0', () => {
  assert.deepEqual(levelForXp(-50), levelForXp(0));
});

test('levelForXp: justo en el umbral se sube de nivel, un punto antes no', () => {
  assert.equal(levelForXp(99).level, 1);
  assert.deepEqual(levelForXp(100), { level: 2, title: 'Vecino', nextLevelXp: 200 });
  assert.equal(levelForXp(199).level, 2);
  assert.equal(levelForXp(200).level, 3);
  assert.equal(levelForXp(399).level, 3);
  assert.deepEqual(levelForXp(400), { level: 4, title: 'Capo', nextLevelXp: 800 });
  assert.equal(levelForXp(799).level, 4);
});

test('levelForXp: en el nivel máximo nextLevelXp es null, también con XP enorme', () => {
  assert.deepEqual(levelForXp(800), { level: 5, title: 'Leyenda', nextLevelXp: null });
  assert.deepEqual(levelForXp(1_000_000), { level: 5, title: 'Leyenda', nextLevelXp: null });
});

test('levelForXp: cada umbral de la tabla LEVELS da su nivel', () => {
  for (const l of LEVELS) assert.equal(levelForXp(l.minXp).level, l.level);
});

// foldWallet

test('foldWallet: sin eventos es la wallet vacía', () => {
  assert.deepEqual(foldWallet([]), EMPTY_WALLET);
});

test('foldWallet: MissionCompleted suma puntos y XP', () => {
  assert.deepEqual(foldWallet([mission(30, 50), mission(5, 10)]), { points: 35, xp: 60, grants: [] });
});

test('foldWallet: PurchaseMade suma pointsEarned y no toca la XP', () => {
  assert.deepEqual(foldWallet([purchase(4)]), { points: 4, xp: 0, grants: [] });
});

test('foldWallet: BenefitGranted resta costPoints y agrega un grant sin canjear con grantedAt = at', () => {
  const wallet = foldWallet([purchase(15), granted('g1', 10, 33)]);
  assert.equal(wallet.points, 5);
  assert.deepEqual(wallet.grants, [
    { grantId: 'g1', benefitId: 'b1', category: 'bar', source: 'claim', grantedAt: 33, redeemedAt: null },
  ]);
});

test('foldWallet: un grant de misión (costPoints 0) no resta puntos', () => {
  const wallet = foldWallet([purchase(3), granted('g1', 0, 5, 'mission')]);
  assert.equal(wallet.points, 3);
  assert.equal(wallet.grants[0]?.source, 'mission');
});

test('foldWallet: BenefitRedeemed marca solo ese grant con redeemedAt = at', () => {
  const wallet = foldWallet([granted('g1', 0, 1), granted('g2', 0, 2), redeemed('g2', 99)]);
  assert.equal(wallet.grants[0]?.redeemedAt, null);
  assert.equal(wallet.grants[1]?.redeemedAt, 99);
});

test('foldWallet: un BenefitRedeemed de un grant desconocido no cambia nada', () => {
  assert.deepEqual(foldWallet([redeemed('nope')]), EMPTY_WALLET);
});

test('foldWallet: los grants quedan en el orden en que se otorgaron', () => {
  const wallet = foldWallet([granted('g2', 0, 1), granted('g1', 0, 2), granted('g3', 0, 3)]);
  assert.deepEqual(wallet.grants.map((g) => g.grantId), ['g2', 'g1', 'g3']);
});

test('foldWallet: el resto de los eventos no cambia la wallet', () => {
  const others: DomainEvent[] = [
    { type: 'CustomerRegistered', customerId: 'c1', at: 1, name: 'A' },
    { type: 'MissionViewed', customerId: 'c1', at: 1, missionId: 'm', category: 'bar' },
    { type: 'MissionAccepted', customerId: 'c1', at: 1, missionId: 'm', category: 'bar' },
    { type: 'MissionAbandoned', customerId: 'c1', at: 1, missionId: 'm', category: 'bar' },
    { type: 'WaitStarted', customerId: 'c1', at: 1, missionId: 'm', objectiveIndex: 0 },
    { type: 'WaitInterrupted', customerId: 'c1', at: 1, missionId: 'm', objectiveIndex: 0 },
    { type: 'ObjectiveCompleted', customerId: 'c1', at: 1, missionId: 'm', category: 'bar', objectiveIndex: 0, kind: 'arrive' },
    { type: 'SeatsReserved', customerId: 'c1', at: 1, sessionId: 's', venueId: 'v', seatIds: ['A1'] },
  ];
  assert.deepEqual(foldWallet(others), EMPTY_WALLET);
});

test('foldWallet: no muta el arreglo de eventos ni devuelve EMPTY_WALLET modificado', () => {
  const events = Object.freeze([mission(1, 1), granted('g1', 0)]);
  const wallet = foldWallet(events);
  assert.equal(wallet.grants.length, 1);
  assert.equal(EMPTY_WALLET.grants.length, 0);
  assert.equal(EMPTY_WALLET.points, 0);
});

// claimBenefit

const walletWith = (points: number): Wallet => ({ ...EMPTY_WALLET, points });

test('claimBenefit: éxito emite BenefitGranted con ctx.newId, source claim y el costo', () => {
  assert.deepEqual(claimBenefit(walletWith(25), benefit, ctx), {
    ok: true,
    value: [
      { type: 'BenefitGranted', customerId: 'c1', at: 7_000, grantId: 'g-new', benefitId: 'b1', category: 'bar', source: 'claim', costPoints: 10 },
    ],
  });
});

test('claimBenefit: saldo exactamente igual al costo alcanza', () => {
  assert.equal(claimBenefit(walletWith(10), benefit, ctx).ok, true);
});

test('claimBenefit: un punto menos que el costo es insufficient_points', () => {
  assert.equal(errorCode(claimBenefit(walletWith(9), benefit, ctx)), 'insufficient_points');
});

test('claimBenefit: costPoints null es benefit_not_claimable', () => {
  assert.equal(errorCode(claimBenefit(walletWith(1_000), { ...benefit, costPoints: null }, ctx)), 'benefit_not_claimable');
});

test('claimBenefit: orden de reglas, benefit_not_claimable gana sobre insufficient_points', () => {
  assert.equal(errorCode(claimBenefit(walletWith(0), { ...benefit, costPoints: null }, ctx)), 'benefit_not_claimable');
});

test('claimBenefit: un beneficio de costo 0 se reclama con saldo 0', () => {
  assert.equal(claimBenefit(walletWith(0), { ...benefit, costPoints: 0 }, ctx).ok, true);
});

test('claimBenefit: el mismo beneficio se puede reclamar varias veces, cada reclamo es un grant distinto', () => {
  const events: DomainEvent[] = [purchase(25)];
  for (const id of ['g1', 'g2']) {
    const result = claimBenefit(foldWallet(events), benefit, { ...ctx, newId: id });
    assert.equal(result.ok, true);
    if (result.ok) events.push(...result.value);
  }
  const wallet = foldWallet(events);
  assert.deepEqual(wallet.grants.map((g) => g.grantId), ['g1', 'g2']);
  assert.equal(wallet.points, 5);
});

test('invariante: los puntos nunca quedan negativos después de reclamos sucesivos', () => {
  const events: DomainEvent[] = [purchase(35)];
  let accepted = 0;
  for (let i = 0; i < 10; i++) {
    const result = claimBenefit(foldWallet(events), benefit, { ...ctx, newId: `g${i}` });
    if (result.ok) {
      accepted++;
      events.push(...result.value);
    }
    assert.ok(foldWallet(events).points >= 0);
  }
  assert.equal(accepted, 3);
  assert.equal(foldWallet(events).points, 5);
});

// redeemBenefit

const withGrant = (): Wallet => foldWallet([granted('g1', 0, 3, 'mission')]);

test('redeemBenefit: éxito emite BenefitRedeemed con los datos del grant', () => {
  assert.deepEqual(redeemBenefit(withGrant(), 'g1', ctx), {
    ok: true,
    value: [{ type: 'BenefitRedeemed', customerId: 'c1', at: 7_000, grantId: 'g1', benefitId: 'b1', category: 'bar' }],
  });
});

test('redeemBenefit: un grantId inexistente es grant_not_found', () => {
  assert.equal(errorCode(redeemBenefit(withGrant(), 'zzz', ctx)), 'grant_not_found');
  assert.equal(errorCode(redeemBenefit(EMPTY_WALLET, 'g1', ctx)), 'grant_not_found');
});

test('redeemBenefit: un grant ya canjeado es grant_already_redeemed', () => {
  const wallet = foldWallet([granted('g1', 0), redeemed('g1')]);
  assert.equal(errorCode(redeemBenefit(wallet, 'g1', ctx)), 'grant_already_redeemed');
});

test('invariante: un otorgamiento no se canjea dos veces', () => {
  const events: DomainEvent[] = [granted('g1', 0), granted('g2', 0)];
  const first = redeemBenefit(foldWallet(events), 'g1', ctx);
  assert.equal(first.ok, true);
  if (first.ok) events.push(...first.value);
  assert.equal(errorCode(redeemBenefit(foldWallet(events), 'g1', ctx)), 'grant_already_redeemed');
  assert.equal(redeemBenefit(foldWallet(events), 'g2', ctx).ok, true);
  assert.equal(events.filter((e) => e.type === 'BenefitRedeemed').length, 1);
});
