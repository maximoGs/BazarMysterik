import type { Catalog, SeatSession } from '../domain/catalog.ts';
import { customerName } from '../domain/customers.ts';
import { domainError } from '../domain/errors.ts';
import type { DomainError } from '../domain/errors.ts';
import type { DomainEvent } from '../domain/events.ts';
import { foldMissions } from '../domain/missions.ts';
import { err, ok } from '../domain/result.ts';
import type { Result } from '../domain/result.ts';
import { MAX_SEATS_PER_RESERVATION, listSeats, takenSeats } from '../domain/seating.ts';
import { SEGMENT_RULES, profileAll, profileCustomer, rankMissions, summarizeSegments } from '../domain/segments.ts';
import { foldWallet, levelForXp } from '../domain/wallet.ts';
import type { PlayerView, SeatView, SegmentsReport } from './app.ts';

/** Vista de un jugador a partir del log completo y la hora con la que se arma. `customer_not_found` si no está registrado. */
export function buildPlayerView(
  catalog: Catalog,
  events: readonly DomainEvent[],
  customerId: string,
  now: number,
): Result<PlayerView, DomainError> {
  const own = events.filter((event) => event.customerId === customerId);
  const name = customerName(own);
  if (name === null) return err(domainError('customer_not_found', 'No encontramos a ese cliente.'));
  const wallet = foldWallet(own);
  const level = levelForXp(wallet.xp);
  const missions = foldMissions(own);
  const profile = profileCustomer(customerId, own, now);
  const pending = catalog.missions.filter((mission) => !missions.completed.includes(mission.id));
  return ok({
    customerId,
    name,
    now,
    wallet,
    level,
    missions,
    recommendedMissionIds: rankMissions(pending, profile).map((mission) => mission.id),
    lockedMissionIds: pending.filter((mission) => mission.minLevel > level.level).map((mission) => mission.id),
    profile,
  });
}

export function buildSeatView(session: SeatSession, events: readonly DomainEvent[]): SeatView {
  const taken = takenSeats(events, session.id);
  return {
    session,
    maxSeats: MAX_SEATS_PER_RESERVATION,
    seats: listSeats(session).map((seat) => ({ ...seat, taken: taken.has(seat.id) })),
  };
}

export function buildSegmentsReport(events: readonly DomainEvent[], now: number): SegmentsReport {
  const customers = profileAll(events, now);
  return { generatedAt: now, rules: SEGMENT_RULES, summary: summarizeSegments(customers), customers };
}
