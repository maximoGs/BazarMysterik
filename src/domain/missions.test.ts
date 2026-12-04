import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mission } from './catalog.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { EMPTY_MISSIONS, abandonMission, acceptMission, foldMissions, viewMission } from './missions.ts';
import type { MissionsState } from './missions.ts';

const ctx: DecisionContext = { customerId: 'c1', now: 5_000, newId: 'g1' };
const mission: Mission = {
  id: 'm1',
  title: 'Mision uno',
  brief: 'Una mision',
  category: 'bar',
  venueId: 'v1',
  minLevel: 2,
  objectives: [{ kind: 'purchase', itemId: 'i1', hint: 'Compra' }],
  reward: { xp: 10, points: 5, benefitId: null },
};
const base = { customerId: 'c1' };
const accepted = (missionId: string, at = 1): DomainEvent => ({ ...base, at, type: 'MissionAccepted', missionId, category: 'bar' });
const other: MissionsState = { active: { missionId: 'otra', category: 'bar', objectiveIndex: 0, waitStartedAt: null }, completed: [] };
const activeM1: MissionsState = { active: { missionId: 'm1', category: 'bar', objectiveIndex: 0, waitStartedAt: null }, completed: [] };

function expectError(result: { readonly ok: boolean; readonly error?: { readonly code: string } }, code: string): void {
  assert.equal(result.ok, false);
  assert.equal(result.error?.code, code);
}

test('foldMissions: sin eventos el estado es EMPTY_MISSIONS', () => {
  assert.deepEqual(foldMissions([]), EMPTY_MISSIONS);
});

test('foldMissions: MissionAccepted deja la misión activa en el objetivo 0 sin espera', () => {
  assert.deepEqual(foldMissions([accepted('m1')]), {
    active: { missionId: 'm1', category: 'bar', objectiveIndex: 0, waitStartedAt: null },
    completed: [],
  });
});

test('foldMissions: WaitStarted guarda el momento de inicio de la espera', () => {
  const events: DomainEvent[] = [accepted('m1'), { ...base, at: 40, type: 'WaitStarted', missionId: 'm1', objectiveIndex: 0 }];
  assert.equal(foldMissions(events).active?.waitStartedAt, 40);
});

test('foldMissions: WaitInterrupted vuelve waitStartedAt a null', () => {
  const events: DomainEvent[] = [
    accepted('m1'),
    { ...base, at: 40, type: 'WaitStarted', missionId: 'm1', objectiveIndex: 0 },
    { ...base, at: 50, type: 'WaitInterrupted', missionId: 'm1', objectiveIndex: 0 },
  ];
  assert.equal(foldMissions(events).active?.waitStartedAt, null);
});

test('foldMissions: ObjectiveCompleted avanza al índice siguiente y borra la espera', () => {
  const events: DomainEvent[] = [
    accepted('m1'),
    { ...base, at: 40, type: 'WaitStarted', missionId: 'm1', objectiveIndex: 0 },
    { ...base, at: 90, type: 'ObjectiveCompleted', missionId: 'm1', category: 'bar', objectiveIndex: 0, kind: 'wait' },
  ];
  const state = foldMissions(events);
  assert.equal(state.active?.objectiveIndex, 1);
  assert.equal(state.active?.waitStartedAt, null);
});

test('foldMissions: ObjectiveCompleted usa el índice del evento más uno, no un contador propio', () => {
  const events: DomainEvent[] = [
    accepted('m1'),
    { ...base, at: 90, type: 'ObjectiveCompleted', missionId: 'm1', category: 'bar', objectiveIndex: 2, kind: 'purchase' },
  ];
  assert.equal(foldMissions(events).active?.objectiveIndex, 3);
});

test('foldMissions: MissionCompleted limpia la activa y suma a completed en orden', () => {
  const done = (missionId: string, at: number): DomainEvent => ({ ...base, at, type: 'MissionCompleted', missionId, category: 'bar', xp: 1, points: 1 });
  const events = [accepted('m1'), done('m1', 2), accepted('m2', 3), done('m2', 4)];
  assert.deepEqual(foldMissions(events), { active: null, completed: ['m1', 'm2'] });
});

test('foldMissions: MissionAbandoned limpia la activa y no la marca como completada', () => {
  const events: DomainEvent[] = [accepted('m1'), { ...base, at: 2, type: 'MissionAbandoned', missionId: 'm1', category: 'bar' }];
  assert.deepEqual(foldMissions(events), { active: null, completed: [] });
});

test('foldMissions: los demás eventos no cambian el estado', () => {
  const events: DomainEvent[] = [
    { ...base, at: 1, type: 'CustomerRegistered', name: 'Agus' },
    { ...base, at: 2, type: 'MissionViewed', missionId: 'm1', category: 'bar' },
    { ...base, at: 3, type: 'BenefitGranted', grantId: 'g', benefitId: 'b', category: 'bar', source: 'mission', costPoints: 0 },
    { ...base, at: 4, type: 'BenefitRedeemed', grantId: 'g', benefitId: 'b', category: 'bar' },
  ];
  assert.deepEqual(foldMissions(events), EMPTY_MISSIONS);
});

test('foldMissions: una misión abandonada se puede volver a aceptar y completar', () => {
  const events: DomainEvent[] = [
    accepted('m1', 1),
    { ...base, at: 2, type: 'MissionAbandoned', missionId: 'm1', category: 'bar' },
    accepted('m1', 3),
    { ...base, at: 4, type: 'MissionCompleted', missionId: 'm1', category: 'bar', xp: 1, points: 1 },
  ];
  assert.deepEqual(foldMissions(events), { active: null, completed: ['m1'] });
});

test('viewMission: siempre devuelve [MissionViewed] con la categoría de la misión y el contexto', () => {
  assert.deepEqual(viewMission(mission, ctx), [
    { type: 'MissionViewed', customerId: 'c1', at: 5_000, missionId: 'm1', category: 'bar' },
  ]);
});

test('acceptMission: éxito devuelve [MissionAccepted] con categoría, cliente y hora del contexto', () => {
  assert.deepEqual(acceptMission(EMPTY_MISSIONS, 2, mission, ctx), {
    ok: true,
    value: [{ type: 'MissionAccepted', customerId: 'c1', at: 5_000, missionId: 'm1', category: 'bar' }],
  });
});

test('acceptMission: level igual a minLevel alcanza (el borde cuenta como habilitado)', () => {
  assert.equal(acceptMission(EMPTY_MISSIONS, mission.minLevel, mission, ctx).ok, true);
});

test('acceptMission: level menor que minLevel es mission_locked', () => {
  expectError(acceptMission(EMPTY_MISSIONS, 1, mission, ctx), 'mission_locked');
});

test('acceptMission: una misión ya completada es mission_already_completed', () => {
  expectError(acceptMission({ active: null, completed: ['m1'] }, 5, mission, ctx), 'mission_already_completed');
});

test('acceptMission: con otra misión activa es mission_already_active', () => {
  expectError(acceptMission(other, 5, mission, ctx), 'mission_already_active');
});

test('acceptMission: aceptar la misma que ya está activa también es mission_already_active', () => {
  expectError(acceptMission(activeM1, 5, mission, ctx), 'mission_already_active');
});

test('acceptMission: orden de reglas, completada gana sobre activa y sobre bloqueada', () => {
  expectError(acceptMission({ ...other, completed: ['m1'] }, 0, mission, ctx), 'mission_already_completed');
});

test('acceptMission: orden de reglas, activa gana sobre bloqueada', () => {
  expectError(acceptMission(activeM1, 0, mission, ctx), 'mission_already_active');
});

test('abandonMission: sin misión activa es no_active_mission', () => {
  expectError(abandonMission(EMPTY_MISSIONS, ctx), 'no_active_mission');
});

test('abandonMission: con misión activa devuelve [MissionAbandoned] con su id y categoría', () => {
  assert.deepEqual(abandonMission(activeM1, ctx), {
    ok: true,
    value: [{ type: 'MissionAbandoned', customerId: 'c1', at: 5_000, missionId: 'm1', category: 'bar' }],
  });
});
