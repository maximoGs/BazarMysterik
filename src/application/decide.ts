import type { Catalog, Mission } from '../domain/catalog.ts';
import { customerName, registerCustomer } from '../domain/customers.ts';
import { domainError } from '../domain/errors.ts';
import type { DomainError } from '../domain/errors.ts';
import type { DecisionContext, DomainEvent, StoredEvent } from '../domain/events.ts';
import { abandonMission, acceptMission, advanceMission, foldMissions, viewMission } from '../domain/missions.ts';
import type { Trigger } from '../domain/missions.ts';
import { purchaseItem } from '../domain/purchases.ts';
import { err, ok } from '../domain/result.ts';
import type { Result } from '../domain/result.ts';
import { reserveSeats, takenSeats } from '../domain/seating.ts';
import { claimBenefit, foldWallet, levelForXp, redeemBenefit } from '../domain/wallet.ts';
import type { Command } from './app.ts';

/** Todo lo que una decisión necesita, ya resuelto: el log leído, una hora y un id nuevo. */
export type Attempt = {
  readonly catalog: Catalog;
  readonly events: readonly StoredEvent[];
  readonly now: number;
  readonly newId: string;
};

export type Decision = { readonly customerId: string; readonly events: DomainEvent[] };

const notFound = (code: 'mission_not_found' | 'item_not_found' | 'session_not_found' | 'benefit_not_found', what: string) =>
  err(domainError(code, `No existe ${what} con ese id.`));

/** Decide un comando sobre el log leído. Devuelve los eventos nuevos (posiblemente ninguno) o un error de negocio. */
export function decide(command: Command, attempt: Attempt): Result<Decision, DomainError> {
  const { catalog, events, now, newId } = attempt;
  if (command.type === 'registerCustomer') {
    const registered = registerCustomer(command.name, { customerId: newId, now, newId });
    return registered.ok ? ok({ customerId: newId, events: registered.value }) : registered;
  }

  const { customerId } = command;
  const own = events.filter((event) => event.customerId === customerId);
  if (customerName(own) === null) return err(domainError('customer_not_found', 'No encontramos a ese cliente.'));
  const ctx: DecisionContext = { customerId, now, newId };
  const missions = foldMissions(own);
  const done = (decided: Result<DomainEvent[], DomainError>): Result<Decision, DomainError> =>
    decided.ok ? ok({ customerId, events: decided.value }) : decided;
  const advance = (trigger: Trigger): DomainEvent[] => {
    const mission = catalog.missions.find((candidate) => candidate.id === missions.active?.missionId);
    return mission ? advanceMission(missions, mission, trigger, ctx) : [];
  };
  const findMission = (id: string): Mission | undefined => catalog.missions.find((mission) => mission.id === id);

  switch (command.type) {
    case 'viewMission': {
      const mission = findMission(command.missionId);
      return mission ? done(ok(viewMission(mission, ctx))) : notFound('mission_not_found', 'una misión');
    }
    case 'acceptMission': {
      const mission = findMission(command.missionId);
      if (!mission) return notFound('mission_not_found', 'una misión');
      return done(acceptMission(missions, levelForXp(foldWallet(own).xp).level, mission, ctx));
    }
    case 'abandonMission':
      return done(abandonMission(missions, ctx));
    case 'reportPosition':
      return done(ok(advance({ kind: 'position', position: command.position })));
    case 'purchaseItem': {
      const item = catalog.items.find((candidate) => candidate.id === command.itemId);
      const venue = catalog.venues.find((candidate) => candidate.id === item?.venueId);
      if (!item || !venue) return notFound('item_not_found', 'un ítem');
      return done(ok([...purchaseItem(item, venue, ctx), ...advance({ kind: 'purchase', itemId: item.id })]));
    }
    case 'reserveSeats': {
      const session = catalog.sessions.find((candidate) => candidate.id === command.sessionId);
      const venue = catalog.venues.find((candidate) => candidate.id === session?.venueId);
      if (!session || !venue) return notFound('session_not_found', 'una función');
      const reserved = reserveSeats(session, venue, takenSeats(events, session.id), command.seatIds, ctx);
      if (!reserved.ok) return reserved;
      const seats: Trigger = { kind: 'seats', sessionId: session.id, seatCount: command.seatIds.length };
      return done(ok([...reserved.value, ...advance(seats)]));
    }
    case 'claimBenefit': {
      const benefit = catalog.benefits.find((candidate) => candidate.id === command.benefitId);
      return benefit ? done(claimBenefit(foldWallet(own), benefit, ctx)) : notFound('benefit_not_found', 'un beneficio');
    }
    case 'redeemBenefit':
      return done(redeemBenefit(foldWallet(own), command.grantId, ctx));
  }
}
