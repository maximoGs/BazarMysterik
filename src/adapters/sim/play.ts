import type { Mission } from '../../domain/catalog.ts';
import { MAX_SEATS_PER_RESERVATION } from '../../domain/seating.ts';
import { SEGMENT_RULES } from '../../domain/segments.ts';
import { farFrom, near } from './actor.ts';
import type { Actor } from './actor.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Misiones que el cliente puede aceptar ahora, de las que más le gustan a las que menos. */
export function availableMissions(actor: Actor, filter: { noSeats?: boolean; startsWithArrive?: boolean }): Mission[] {
  const view = actor.view;
  if (view === null) return [];
  const done = new Set(view.missions.completed);
  return actor.world.catalog.missions
    .filter((mission) => !done.has(mission.id) && mission.minLevel <= view.level.level)
    .filter((mission) => !filter.noSeats || !mission.objectives.some((objective) => objective.kind === 'reserve_seats'))
    .filter((mission) => !filter.startsWithArrive || mission.objectives[0]?.kind === 'arrive')
    .sort((a, b) => actor.taste[b.category] - actor.taste[a.category]);
}

export async function viewSomeMissions(actor: Actor, count: number): Promise<void> {
  const { missions } = actor.world.catalog;
  for (let i = 0; i < count; i++) {
    await actor.sleep(actor.rng.int(1, 6) * MINUTE);
    const mission = actor.rng.weighted(missions.map((candidate) => [candidate, actor.taste[candidate.category]] as const));
    await actor.exec({ type: 'viewMission', customerId: actor.customerId, missionId: mission.id });
  }
}

export async function acceptMission(actor: Actor, mission: Mission): Promise<boolean> {
  if (actor.rng.chance(0.7)) await actor.exec({ type: 'viewMission', customerId: actor.customerId, missionId: mission.id });
  await actor.sleep(actor.rng.int(1, 5) * MINUTE);
  return (await actor.exec({ type: 'acceptMission', customerId: actor.customerId, missionId: mission.id })) !== null;
}

/**
 * Juega la misión activa objetivo por objetivo, mirando siempre en qué objetivo está. Las esperas no esperan:
 * se adelanta el reloj y se vuelve a reportar la posición. Se detiene al llegar al objetivo `maxObjectives`
 * (sin cumplirlo) o si el objetivo es reservar butacas en una sesión que otra misión necesita.
 */
export async function playMission(actor: Actor, mission: Mission, maxObjectives = mission.objectives.length): Promise<void> {
  const { rng } = actor;
  const report = (position: { lat: number; lng: number }): Promise<unknown> =>
    actor.exec({ type: 'reportPosition', customerId: actor.customerId, position });
  for (let guard = 0; guard < 40; guard++) {
    const active = actor.view?.missions.active;
    if (!active || active.missionId !== mission.id || active.objectiveIndex >= maxObjectives) return;
    const objective = mission.objectives[active.objectiveIndex];
    if (objective === undefined) return;
    if (objective.kind === 'arrive') {
      await actor.sleep(rng.int(2, 10) * MINUTE);
      await report(near(rng, objective.location));
    } else if (objective.kind === 'wait') {
      if (active.waitStartedAt === null) {
        await actor.sleep(rng.int(1, 5) * MINUTE);
        await report(near(rng, objective.location));
      } else if (!actor.interrupted && rng.chance(0.15)) {
        actor.interrupted = true;
        await actor.sleep(rng.int(3, 8) * SECOND);
        await report(farFrom(objective.location));
      } else {
        const remaining = active.waitStartedAt + objective.seconds * SECOND - actor.view!.now;
        await actor.sleep(Math.max(0, remaining) + rng.int(1, 6) * SECOND);
        await report(near(rng, objective.location));
      }
    } else if (objective.kind === 'purchase') {
      await actor.sleep(rng.int(1, 8) * MINUTE);
      await actor.exec({ type: 'purchaseItem', customerId: actor.customerId, itemId: objective.itemId });
    } else {
      return;
    }
  }
}

/** Acepta y juega una misión entera que el simulador pueda cumplir; si queda a medias, la abandona. */
export async function playOneMission(actor: Actor): Promise<void> {
  const mission = availableMissions(actor, { noSeats: true })[0];
  if (mission === undefined || !(await acceptMission(actor, mission))) return;
  await playMission(actor, mission);
  if (actor.view?.missions.active) await actor.exec({ type: 'abandonMission', customerId: actor.customerId });
}

/** Tope de gasto para no volverse vip por monto sin quererlo; null si no hay tope. */
export type Budget = number | null;
const withinBudget = (actor: Actor, budget: Budget, amountArs: number): boolean => budget === null || actor.spentArs + amountArs < budget;

export const REGULAR_BUDGET: Budget = SEGMENT_RULES.vipMinSpendArs;

/** Una compra suelta (fuera de misión): un ítem según su gusto o, a veces, butacas en una sesión que sobra. */
export async function buyLoose(actor: Actor, budget: Budget, allowSeats: boolean): Promise<void> {
  await actor.sleep(actor.rng.int(5, 90) * MINUTE);
  if (allowSeats && actor.rng.chance(0.2) && (await reserveSpareSeats(actor, budget))) return;
  const { catalog } = actor.world;
  const options = catalog.items
    .map((item) => ({ item, category: catalog.venues.find((venue) => venue.id === item.venueId)?.category }))
    .filter((option) => option.category !== undefined && withinBudget(actor, budget, option.item.priceArs))
    .map((option) => [option.item, actor.taste[option.category!] + 0.02] as const);
  if (options.length === 0) return;
  const item = actor.rng.weighted(options);
  await actor.exec({ type: 'purchaseItem', customerId: actor.customerId, itemId: item.id });
}

/** Reserva butacas solo en sesiones que ninguna misión necesita y mientras quede más de la mitad libre. */
async function reserveSpareSeats(actor: Actor, budget: Budget): Promise<boolean> {
  const { catalog, neededSessions, app } = actor.world;
  const spare = catalog.sessions.filter((session) => !neededSessions.has(session.id));
  if (spare.length === 0) return false;
  const session = actor.rng.weighted(
    spare.map((candidate) => [candidate, actor.taste[catalog.venues.find((venue) => venue.id === candidate.venueId)?.category ?? 'plaza'] + 0.02] as const),
  );
  for (let attempt = 0; attempt < 3; attempt++) {
    const view = await app.seats(session.id);
    if (!view.ok) return false;
    const free = view.value.seats.filter((seat) => !seat.taken);
    const count = Math.min(actor.rng.int(1, Math.min(3, MAX_SEATS_PER_RESERVATION)), free.length);
    if (count === 0 || (view.value.seats.length - free.length + count) * 2 >= view.value.seats.length) return false;
    const start = actor.rng.int(0, free.length - count);
    const chosen = free.slice(start, start + count);
    if (!withinBudget(actor, budget, chosen.reduce((sum, seat) => sum + seat.priceArs, 0))) return false;
    const seatIds = chosen.map((seat) => seat.id);
    if ((await actor.exec({ type: 'reserveSeats', customerId: actor.customerId, sessionId: session.id, seatIds })) !== null) return true;
  }
  return false;
}

/** Al final del recorrido: a veces reclama un beneficio con sus puntos y a veces canjea uno que tiene. */
export async function cashIn(actor: Actor): Promise<void> {
  const { rng } = actor;
  await actor.sleep(rng.int(5, 12 * 60) * MINUTE);
  const claimable = actor.world.catalog.benefits.filter((benefit) => benefit.costPoints !== null && benefit.costPoints <= (actor.view?.wallet.points ?? 0));
  if (claimable.length > 0 && rng.chance(0.4)) {
    const benefit = rng.weighted(claimable.map((candidate) => [candidate, actor.taste[candidate.category] + 0.02] as const));
    await actor.exec({ type: 'claimBenefit', customerId: actor.customerId, benefitId: benefit.id });
    await actor.sleep(rng.int(10, 120) * MINUTE);
  }
  const pending = actor.view?.wallet.grants.filter((grant) => grant.redeemedAt === null) ?? [];
  if (pending.length > 0 && rng.chance(0.6)) {
    await actor.exec({ type: 'redeemBenefit', customerId: actor.customerId, grantId: rng.pick(pending).grantId });
  }
}

export const TIME = { SECOND, MINUTE, HOUR };
