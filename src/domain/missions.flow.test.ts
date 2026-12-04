import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GeoPoint, Mission } from './catalog.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { EMPTY_MISSIONS, abandonMission, acceptMission, advanceMission, foldMissions } from './missions.ts';
import type { Trigger } from './missions.ts';

const venue: GeoPoint = { lat: -34.6, lng: -58.4 };
const inside: GeoPoint = { lat: -34.6, lng: -58.3995 };
const outside: GeoPoint = { lat: -34.6, lng: -58.396 };

const mission = (benefitId: string | null): Mission => ({
  id: 'm1',
  title: 'Noche completa',
  brief: 'Llega, espera y compra',
  category: 'fiesta',
  venueId: 'v1',
  minLevel: 1,
  objectives: [
    { kind: 'arrive', venueId: 'v1', location: venue, radiusM: 100, hint: 'Llega' },
    { kind: 'wait', venueId: 'v1', location: venue, radiusM: 100, seconds: 30, hint: 'Espera' },
    { kind: 'purchase', itemId: 'i1', hint: 'Compra' },
  ],
  reward: { xp: 40, points: 15, benefitId },
});

/** Juega una secuencia de disparadores: cada paso decide con el estado plegado de lo ocurrido hasta ahí. */
function play(m: Mission, steps: readonly { readonly trigger: Trigger; readonly now: number }[]): DomainEvent[] {
  const ctx = (now: number): DecisionContext => ({ customerId: 'c1', now, newId: `g${now}` });
  const accepted = acceptMission(EMPTY_MISSIONS, 1, m, ctx(0));
  assert.equal(accepted.ok, true);
  const log: DomainEvent[] = accepted.ok ? [...accepted.value] : [];
  for (const { trigger, now } of steps) {
    log.push(...advanceMission(foldMissions(log), m, trigger, ctx(now)));
  }
  return log;
}

const pos = (position: GeoPoint, now: number) => ({ trigger: { kind: 'position', position } as Trigger, now });
const buy = (now: number) => ({ trigger: { kind: 'purchase', itemId: 'i1' } as Trigger, now });

test('flujo: llegar, esperar, salir, volver, cumplir el tiempo y comprar completa la misión sin beneficio', () => {
  const log = play(mission(null), [
    pos(inside, 1_000), // arrive cumplido
    pos(inside, 2_000), // empieza la espera
    pos(inside, 10_000), // todavía falta
    pos(outside, 12_000), // sale: interrumpe
    pos(inside, 20_000), // vuelve: empieza de nuevo
    pos(inside, 49_999), // 29.999 s, no alcanza
    pos(inside, 50_000), // exactamente 30 s: cumple
    buy(60_000),
  ]);
  assert.deepEqual(
    log.map((e) => e.type),
    ['MissionAccepted', 'ObjectiveCompleted', 'WaitStarted', 'WaitInterrupted', 'WaitStarted', 'ObjectiveCompleted', 'ObjectiveCompleted', 'MissionCompleted'],
  );
  assert.deepEqual(foldMissions(log), { active: null, completed: ['m1'] });
});

test('flujo: el plegado a mitad de camino refleja objetivo en curso y espera corriendo', () => {
  const log = play(mission(null), [pos(inside, 1_000), pos(inside, 2_000)]);
  assert.deepEqual(foldMissions(log).active, { missionId: 'm1', category: 'fiesta', objectiveIndex: 1, waitStartedAt: 2_000 });
});

test('flujo: tras interrumpir la espera el plegado deja waitStartedAt en null', () => {
  const log = play(mission(null), [pos(inside, 1_000), pos(inside, 2_000), pos(outside, 3_000)]);
  assert.equal(foldMissions(log).active?.waitStartedAt, null);
  assert.equal(foldMissions(log).active?.objectiveIndex, 1);
});

test('flujo: la interrupción reinicia el reloj, el tiempo anterior no cuenta', () => {
  const log = play(mission(null), [pos(inside, 1_000), pos(inside, 2_000), pos(outside, 3_000), pos(inside, 40_000), pos(inside, 41_000)]);
  assert.equal(log.at(-1)?.type, 'WaitStarted');
  assert.equal(foldMissions(log).active?.objectiveIndex, 1);
});

test('flujo: con beneficio la misión termina con ObjectiveCompleted, MissionCompleted y BenefitGranted', () => {
  const log = play(mission('b1'), [pos(inside, 1_000), pos(inside, 2_000), pos(inside, 32_000), buy(40_000)]);
  assert.deepEqual(log.slice(-3).map((e) => e.type), ['ObjectiveCompleted', 'MissionCompleted', 'BenefitGranted']);
  assert.deepEqual(foldMissions(log), { active: null, completed: ['m1'] });
});

test('flujo: una vez completada, los disparadores siguientes no hacen nada', () => {
  const log = play(mission(null), [pos(inside, 1_000), pos(inside, 2_000), pos(inside, 32_000), buy(40_000), buy(50_000), pos(inside, 60_000)]);
  assert.equal(log.at(-1)?.type, 'MissionCompleted');
});

test('flujo: un disparador fuera de orden no avanza (comprar antes de llegar)', () => {
  const log = play(mission(null), [buy(1_000)]);
  assert.deepEqual(log.map((e) => e.type), ['MissionAccepted']);
});

test('flujo: abandonar a mitad deja al cliente sin activa y los disparadores ya no avanzan nada', () => {
  const m = mission(null);
  const log = play(m, [pos(inside, 1_000)]);
  const abandoned = abandonMission(foldMissions(log), { customerId: 'c1', now: 5_000, newId: 'x' });
  assert.equal(abandoned.ok, true);
  if (abandoned.ok) log.push(...abandoned.value);
  const after = foldMissions(log);
  assert.deepEqual(after, { active: null, completed: [] });
  assert.deepEqual(advanceMission(after, m, pos(inside, 6_000).trigger, { customerId: 'c1', now: 6_000, newId: 'y' }), []);
});

test('flujo: una misión completada no se puede volver a aceptar', () => {
  const log = play(mission(null), [pos(inside, 1_000), pos(inside, 2_000), pos(inside, 32_000), buy(40_000)]);
  const again = acceptMission(foldMissions(log), 9, mission(null), { customerId: 'c1', now: 50_000, newId: 'z' });
  assert.equal(again.ok, false);
  if (!again.ok) assert.equal(again.error.code, 'mission_already_completed');
});
