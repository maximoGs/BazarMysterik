import type { Category, GeoPoint, Mission } from './catalog.ts';
import { domainError } from './errors.ts';
import type { DomainError } from './errors.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { isWithin } from './geo.ts';
import { err, ok } from './result.ts';
import type { Result } from './result.ts';

export type ActiveMission = {
  readonly missionId: string;
  readonly category: Category;
  /** Índice del objetivo en curso dentro de Mission.objectives. */
  readonly objectiveIndex: number;
  /** Momento (epoch ms) en que empezó la espera del objetivo `wait` en curso; null si no hay espera corriendo. */
  readonly waitStartedAt: number | null;
};

/** Progreso de misiones de UN cliente. Un cliente tiene a lo sumo una misión activa, como en un RPG. */
export type MissionsState = {
  readonly active: ActiveMission | null;
  /** Ids de misiones completadas, en el orden en que se completaron. */
  readonly completed: readonly string[];
};

export const EMPTY_MISSIONS: MissionsState = { active: null, completed: [] };

/**
 * Margen para cumplir una espera: el reporte de posición que la cumple tiene que llegar, como mucho, este
 * tiempo después de vencido el plazo. Más tarde no hay evidencia de que el jugador se haya quedado.
 */
export const WAIT_GRACE_MS = 10_000;

/** Algo que pasó en el mundo y puede hacer avanzar la misión activa. */
export type Trigger =
  | { readonly kind: 'position'; readonly position: GeoPoint }
  | { readonly kind: 'purchase'; readonly itemId: string }
  | { readonly kind: 'seats'; readonly sessionId: string; readonly seatCount: number };

/**
 * Pliega los eventos de UN cliente (en orden de seq) en su progreso de misiones.
 * - MissionAccepted     → active = { missionId, category, objectiveIndex: 0, waitStartedAt: null }
 * - WaitStarted         → active.waitStartedAt = event.at
 * - WaitInterrupted     → active.waitStartedAt = null
 * - ObjectiveCompleted  → active.objectiveIndex = event.objectiveIndex + 1, waitStartedAt = null
 * - MissionCompleted    → active = null, completed += missionId
 * - MissionAbandoned    → active = null
 * El resto de los eventos no cambia el estado.
 */
export function foldMissions(customerEvents: readonly DomainEvent[]): MissionsState {
  let active = null as ActiveMission | null;
  const completed: string[] = [];
  for (const event of customerEvents) {
    switch (event.type) {
      case 'MissionAccepted':
        active = { missionId: event.missionId, category: event.category, objectiveIndex: 0, waitStartedAt: null };
        break;
      case 'WaitStarted':
        if (active) active = { ...active, waitStartedAt: event.at };
        break;
      case 'WaitInterrupted':
        if (active) active = { ...active, waitStartedAt: null };
        break;
      case 'ObjectiveCompleted':
        if (active) active = { ...active, objectiveIndex: event.objectiveIndex + 1, waitStartedAt: null };
        break;
      case 'MissionCompleted':
        active = null;
        completed.push(event.missionId);
        break;
      case 'MissionAbandoned':
        active = null;
        break;
      default:
        break;
    }
  }
  return { active, completed };
}

/** Registra que el cliente abrió el detalle de una misión. Siempre [MissionViewed]. */
export function viewMission(mission: Mission, ctx: DecisionContext): DomainEvent[] {
  return [{ type: 'MissionViewed', customerId: ctx.customerId, at: ctx.now, missionId: mission.id, category: mission.category }];
}

/**
 * Aceptar una misión. `level` es el nivel actual del cliente (ver wallet.levelForXp).
 * Reglas, en este orden:
 * 1. la misión ya está en state.completed → `mission_already_completed` (las misiones se juegan una vez)
 * 2. hay una misión activa, sea la misma u otra → `mission_already_active`
 * 3. level < mission.minLevel → `mission_locked`
 * Éxito: [MissionAccepted].
 */
export function acceptMission(
  state: MissionsState,
  level: number,
  mission: Mission,
  ctx: DecisionContext,
): Result<DomainEvent[], DomainError> {
  if (state.completed.includes(mission.id)) {
    return err(domainError('mission_already_completed', 'Esta misión ya se completó.'));
  }
  if (state.active !== null) {
    return err(domainError('mission_already_active', 'Ya hay una misión en curso.'));
  }
  if (level < mission.minLevel) {
    return err(domainError('mission_locked', `Esta misión se habilita en el nivel ${mission.minLevel}.`));
  }
  return ok([{ type: 'MissionAccepted', customerId: ctx.customerId, at: ctx.now, missionId: mission.id, category: mission.category }]);
}

/** Abandonar la misión activa. Sin misión activa → `no_active_mission`. Éxito: [MissionAbandoned]. */
export function abandonMission(state: MissionsState, ctx: DecisionContext): Result<DomainEvent[], DomainError> {
  if (state.active === null) return err(domainError('no_active_mission', 'No hay una misión activa.'));
  const { missionId, category } = state.active;
  return ok([{ type: 'MissionAbandoned', customerId: ctx.customerId, at: ctx.now, missionId, category }]);
}

/**
 * Hace avanzar la misión activa ante un disparador. `mission` debe ser la misión activa del cliente.
 * Devuelve [] si no hay misión activa, si `mission.id` no coincide con la activa o si el disparador
 * no afecta al objetivo en curso. Un disparador avanza como máximo un objetivo.
 *
 * Según el objetivo en curso (mission.objectives[state.active.objectiveIndex]):
 * - `arrive` + position: dentro del radio (geo.isWithin, borde incluido) → objetivo cumplido.
 * - `wait` + position, dentro del radio, con transcurrido = ctx.now - waitStartedAt y plazo = seconds * 1000:
 *     · sin espera corriendo (waitStartedAt null)         → [WaitStarted]
 *     · transcurrido < plazo                              → []
 *     · plazo <= transcurrido <= plazo + WAIT_GRACE_MS    → objetivo cumplido
 *     · transcurrido > plazo + WAIT_GRACE_MS              → [WaitInterrupted, WaitStarted]
 *       (pasó demasiado sin reportar: la espera vuelve a empezar desde ctx.now)
 * - `wait` + position, fuera del radio:
 *     · con espera corriendo → [WaitInterrupted]        · si no → []
 * - `purchase` + purchase con el mismo itemId → objetivo cumplido.
 * - `reserve_seats` + seats con el mismo sessionId y seatCount >= minSeats → objetivo cumplido.
 *   (seatCount son las butacas de ESA reserva: dos reservas de una butaca no suman dos.)
 * - cualquier otra combinación → [].
 *
 * "Objetivo cumplido" emite ObjectiveCompleted (con `kind` y `objectiveIndex` del objetivo).
 * Si era el último objetivo, en la misma lista y en este orden se agregan:
 *   MissionCompleted { xp, points } con los valores de mission.reward, y, si reward.benefitId no es null,
 *   BenefitGranted { grantId: ctx.newId, benefitId, category: mission.category, source: 'mission', costPoints: 0 }.
 * Todos los eventos llevan customerId = ctx.customerId y at = ctx.now.
 */
export function advanceMission(
  state: MissionsState,
  mission: Mission,
  trigger: Trigger,
  ctx: DecisionContext,
): DomainEvent[] {
  const active = state.active;
  if (active === null || active.missionId !== mission.id) return [];
  const objective = mission.objectives[active.objectiveIndex];
  if (objective === undefined) return [];
  const base = { customerId: ctx.customerId, at: ctx.now, missionId: mission.id };

  const completeObjective = (): DomainEvent[] => {
    const events: DomainEvent[] = [
      { ...base, type: 'ObjectiveCompleted', category: mission.category, objectiveIndex: active.objectiveIndex, kind: objective.kind },
    ];
    if (active.objectiveIndex === mission.objectives.length - 1) {
      const { xp, points, benefitId } = mission.reward;
      events.push({ ...base, type: 'MissionCompleted', category: mission.category, xp, points });
      if (benefitId !== null) {
        events.push({
          customerId: ctx.customerId,
          at: ctx.now,
          type: 'BenefitGranted',
          grantId: ctx.newId,
          benefitId,
          category: mission.category,
          source: 'mission',
          costPoints: 0,
        });
      }
    }
    return events;
  };

  if (objective.kind === 'arrive' && trigger.kind === 'position') {
    return isWithin(trigger.position, objective.location, objective.radiusM) ? completeObjective() : [];
  }
  if (objective.kind === 'wait' && trigger.kind === 'position') {
    const startedAt = active.waitStartedAt;
    if (!isWithin(trigger.position, objective.location, objective.radiusM)) {
      return startedAt === null ? [] : [{ ...base, type: 'WaitInterrupted', objectiveIndex: active.objectiveIndex }];
    }
    const started: DomainEvent = { ...base, type: 'WaitStarted', objectiveIndex: active.objectiveIndex };
    if (startedAt === null) return [started];
    const elapsed = ctx.now - startedAt;
    const deadline = objective.seconds * 1000;
    if (elapsed < deadline) return [];
    if (elapsed <= deadline + WAIT_GRACE_MS) return completeObjective();
    return [{ ...base, type: 'WaitInterrupted', objectiveIndex: active.objectiveIndex }, started];
  }
  if (objective.kind === 'purchase' && trigger.kind === 'purchase') {
    return trigger.itemId === objective.itemId ? completeObjective() : [];
  }
  if (objective.kind === 'reserve_seats' && trigger.kind === 'seats') {
    return trigger.sessionId === objective.sessionId && trigger.seatCount >= objective.minSeats ? completeObjective() : [];
  }
  return [];
}
