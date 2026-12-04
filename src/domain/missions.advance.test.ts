import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GeoPoint, Mission, Objective } from './catalog.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { distanceM } from './geo.ts';
import { EMPTY_MISSIONS, WAIT_GRACE_MS, advanceMission, foldMissions } from './missions.ts';
import type { MissionsState, Trigger } from './missions.ts';

const venue: GeoPoint = { lat: 0, lng: 0 };
const inside: GeoPoint = { lat: 0, lng: 0.0005 }; // unos 55 m
const outside: GeoPoint = { lat: 0, lng: 0.002 }; // unos 222 m
const RADIUS = 100;
const ctx: DecisionContext = { customerId: 'c1', now: 100_000, newId: 'grant-1' };

const arrive: Objective = { kind: 'arrive', venueId: 'v1', location: venue, radiusM: RADIUS, hint: 'Llega' };
const wait: Objective = { kind: 'wait', venueId: 'v1', location: venue, radiusM: RADIUS, seconds: 60, hint: 'Espera' };
const purchase: Objective = { kind: 'purchase', itemId: 'i1', hint: 'Compra' };
const seats: Objective = { kind: 'reserve_seats', sessionId: 's1', minSeats: 2, hint: 'Reserva' };

const missionOf = (objectives: readonly Objective[], benefitId: string | null = null): Mission => ({
  id: 'm1',
  title: 'T',
  brief: 'B',
  category: 'rooftop',
  venueId: 'v1',
  minLevel: 1,
  objectives,
  reward: { xp: 50, points: 20, benefitId },
});

const stateAt = (objectiveIndex: number, waitStartedAt: number | null = null, missionId = 'm1'): MissionsState => ({
  active: { missionId, category: 'rooftop', objectiveIndex, waitStartedAt },
  completed: [],
});
const at = (position: GeoPoint): Trigger => ({ kind: 'position', position });
const completedEvent = (objectiveIndex: number, kind: Objective['kind']): DomainEvent => ({
  type: 'ObjectiveCompleted', customerId: 'c1', at: 100_000, missionId: 'm1', category: 'rooftop', objectiveIndex, kind,
});

test('advanceMission: sin misión activa devuelve []', () => {
  assert.deepEqual(advanceMission(EMPTY_MISSIONS, missionOf([arrive]), at(inside), ctx), []);
});

test('advanceMission: si mission.id no coincide con la activa devuelve []', () => {
  assert.deepEqual(advanceMission(stateAt(0, null, 'otra'), missionOf([arrive]), at(inside), ctx), []);
});

test('advanceMission: arrive con posición dentro del radio cumple el objetivo', () => {
  const [event, ...rest] = advanceMission(stateAt(0), missionOf([arrive, purchase]), at(inside), ctx);
  assert.deepEqual(event, completedEvent(0, 'arrive'));
  assert.equal(rest.length, 0);
});

test('advanceMission: arrive con posición fuera del radio devuelve []', () => {
  assert.deepEqual(advanceMission(stateAt(0), missionOf([arrive, purchase]), at(outside), ctx), []);
});

test('advanceMission: arrive, el borde del radio cuenta como adentro', () => {
  const edge: Objective = { ...arrive, radiusM: distanceM(venue, inside) };
  const events = advanceMission(stateAt(0), missionOf([edge, purchase]), at(inside), ctx);
  assert.deepEqual(events, [completedEvent(0, 'arrive')]);
});

test('advanceMission: wait dentro del radio sin espera corriendo emite [WaitStarted]', () => {
  assert.deepEqual(advanceMission(stateAt(0), missionOf([wait, purchase]), at(inside), ctx), [
    { type: 'WaitStarted', customerId: 'c1', at: 100_000, missionId: 'm1', objectiveIndex: 0 },
  ]);
});

test('advanceMission: wait con espera corriendo y tiempo insuficiente devuelve []', () => {
  const state = stateAt(0, 100_000 - 59_999);
  assert.deepEqual(advanceMission(state, missionOf([wait, purchase]), at(inside), ctx), []);
});

test('advanceMission: wait, exactamente seconds * 1000 ms ya cumple el objetivo', () => {
  const state = stateAt(0, 100_000 - 60_000);
  assert.deepEqual(advanceMission(state, missionOf([wait, purchase]), at(inside), ctx), [completedEvent(0, 'wait')]);
});

test('advanceMission: wait cumple dentro del margen, hasta plazo + WAIT_GRACE_MS inclusive', () => {
  const state = stateAt(0, 100_000 - 60_000 - WAIT_GRACE_MS);
  assert.deepEqual(advanceMission(state, missionOf([wait, purchase]), at(inside), ctx), [completedEvent(0, 'wait')]);
});

test('advanceMission: wait con un reporte un milisegundo después del margen reinicia la espera', () => {
  const state = stateAt(0, 100_000 - 60_000 - WAIT_GRACE_MS - 1);
  assert.deepEqual(advanceMission(state, missionOf([wait, purchase]), at(inside), ctx), [
    { type: 'WaitInterrupted', customerId: 'c1', at: 100_000, missionId: 'm1', objectiveIndex: 0 },
    { type: 'WaitStarted', customerId: 'c1', at: 100_000, missionId: 'm1', objectiveIndex: 0 },
  ]);
});

test('advanceMission: wait reiniciada por reporte tardío deja waitStartedAt = ctx.now al plegar', () => {
  const state = stateAt(0, 0);
  const events = advanceMission(state, missionOf([wait, purchase]), at(inside), ctx);
  const accepted: DomainEvent = { type: 'MissionAccepted', customerId: 'c1', at: 0, missionId: 'm1', category: 'rooftop' };
  const started: DomainEvent = { type: 'WaitStarted', customerId: 'c1', at: 0, missionId: 'm1', objectiveIndex: 0 };
  assert.equal(foldMissions([accepted, started, ...events]).active?.waitStartedAt, ctx.now);
});

test('advanceMission: wait fuera del radio con espera corriendo emite [WaitInterrupted]', () => {
  assert.deepEqual(advanceMission(stateAt(0, 90_000), missionOf([wait, purchase]), at(outside), ctx), [
    { type: 'WaitInterrupted', customerId: 'c1', at: 100_000, missionId: 'm1', objectiveIndex: 0 },
  ]);
});

test('advanceMission: wait fuera del radio sin espera corriendo devuelve []', () => {
  assert.deepEqual(advanceMission(stateAt(0), missionOf([wait, purchase]), at(outside), ctx), []);
});

test('advanceMission: wait fuera del radio nunca cumple, aunque el tiempo ya haya pasado', () => {
  const events = advanceMission(stateAt(0, 0), missionOf([wait, purchase]), at(outside), ctx);
  assert.deepEqual(events.map((e) => e.type), ['WaitInterrupted']);
});

test('advanceMission: purchase con el mismo itemId cumple el objetivo', () => {
  const trigger: Trigger = { kind: 'purchase', itemId: 'i1' };
  assert.deepEqual(advanceMission(stateAt(0), missionOf([purchase, arrive]), trigger, ctx), [completedEvent(0, 'purchase')]);
});

test('advanceMission: purchase de otro itemId devuelve []', () => {
  const trigger: Trigger = { kind: 'purchase', itemId: 'otro' };
  assert.deepEqual(advanceMission(stateAt(0), missionOf([purchase, arrive]), trigger, ctx), []);
});

test('advanceMission: reserve_seats con la misma sesión y seatCount igual a minSeats cumple', () => {
  const trigger: Trigger = { kind: 'seats', sessionId: 's1', seatCount: 2 };
  assert.deepEqual(advanceMission(stateAt(0), missionOf([seats, arrive]), trigger, ctx), [completedEvent(0, 'reserve_seats')]);
});

test('advanceMission: reserve_seats con más butacas que minSeats cumple', () => {
  const trigger: Trigger = { kind: 'seats', sessionId: 's1', seatCount: 5 };
  assert.deepEqual(advanceMission(stateAt(0), missionOf([seats, arrive]), trigger, ctx), [completedEvent(0, 'reserve_seats')]);
});

test('advanceMission: reserve_seats con menos butacas que minSeats devuelve [] (las reservas no suman)', () => {
  const trigger: Trigger = { kind: 'seats', sessionId: 's1', seatCount: 1 };
  assert.deepEqual(advanceMission(stateAt(0), missionOf([seats, arrive]), trigger, ctx), []);
});

test('advanceMission: reserve_seats de otra sesión devuelve []', () => {
  const trigger: Trigger = { kind: 'seats', sessionId: 's2', seatCount: 4 };
  assert.deepEqual(advanceMission(stateAt(0), missionOf([seats, arrive]), trigger, ctx), []);
});

test('advanceMission: cualquier otra combinación de objetivo y disparador devuelve []', () => {
  const triggers: Trigger[] = [at(inside), { kind: 'purchase', itemId: 'i1' }, { kind: 'seats', sessionId: 's1', seatCount: 9 }];
  const objectives: Objective[] = [arrive, wait, purchase, seats];
  const matching: Record<string, string> = { arrive: 'position', wait: 'position', purchase: 'purchase', reserve_seats: 'seats' };
  for (const objective of objectives) {
    for (const trigger of triggers) {
      if (matching[objective.kind] === trigger.kind) continue;
      const mission = missionOf([objective, arrive]);
      assert.deepEqual(advanceMission(stateAt(0, 0), mission, trigger, ctx), [], `${objective.kind} con ${trigger.kind}`);
    }
  }
});

test('advanceMission: evalúa el objetivo en curso, no el primero de la lista', () => {
  const trigger: Trigger = { kind: 'purchase', itemId: 'i1' };
  assert.deepEqual(advanceMission(stateAt(1), missionOf([arrive, purchase, seats]), trigger, ctx), [completedEvent(1, 'purchase')]);
});

test('advanceMission: un disparador avanza como máximo un objetivo', () => {
  const events = advanceMission(stateAt(0), missionOf([arrive, arrive, purchase]), at(inside), ctx);
  assert.deepEqual(events, [completedEvent(0, 'arrive')]);
});

test('advanceMission: si no es el último objetivo no emite MissionCompleted', () => {
  const events = advanceMission(stateAt(0), missionOf([arrive, purchase], 'b1'), at(inside), ctx);
  assert.deepEqual(events.map((e) => e.type), ['ObjectiveCompleted']);
});

test('advanceMission: el último objetivo agrega MissionCompleted con xp y puntos de la recompensa', () => {
  const events = advanceMission(stateAt(1), missionOf([arrive, purchase]), { kind: 'purchase', itemId: 'i1' }, ctx);
  assert.deepEqual(events, [
    completedEvent(1, 'purchase'),
    { type: 'MissionCompleted', customerId: 'c1', at: 100_000, missionId: 'm1', category: 'rooftop', xp: 50, points: 20 },
  ]);
});

test('advanceMission: con benefitId agrega BenefitGranted después de MissionCompleted, a costo 0 y fuente mission', () => {
  const events = advanceMission(stateAt(0), missionOf([arrive], 'b1'), at(inside), ctx);
  assert.deepEqual(events.map((e) => e.type), ['ObjectiveCompleted', 'MissionCompleted', 'BenefitGranted']);
  assert.deepEqual(events[2], {
    type: 'BenefitGranted', customerId: 'c1', at: 100_000, grantId: 'grant-1', benefitId: 'b1', category: 'rooftop', source: 'mission', costPoints: 0,
  });
});

test('advanceMission: con benefitId null no hay BenefitGranted', () => {
  const events = advanceMission(stateAt(0), missionOf([arrive], null), at(inside), ctx);
  assert.deepEqual(events.map((e) => e.type), ['ObjectiveCompleted', 'MissionCompleted']);
});

test('advanceMission: no muta el estado ni la misión que recibe', () => {
  const state = stateAt(0, 5);
  const mission = missionOf([wait]);
  const stateCopy = structuredClone(state);
  const missionCopy = structuredClone(mission);
  advanceMission(state, mission, at(inside), ctx);
  assert.deepEqual(state, stateCopy);
  assert.deepEqual(mission, missionCopy);
});
