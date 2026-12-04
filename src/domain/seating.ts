import type { SeatSession, Venue, Zone } from './catalog.ts';
import { domainError } from './errors.ts';
import type { DomainError } from './errors.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { pointsForAmount } from './purchases.ts';
import { err, ok } from './result.ts';
import type { Result } from './result.ts';

export const MAX_SEATS_PER_RESERVATION = 6;

export type SeatDef = {
  /** Fila + número, por ejemplo 'A1'. Los números empiezan en 1. */
  readonly id: string;
  readonly row: string;
  readonly number: number;
  readonly zone: Zone;
  readonly priceArs: number;
};

/** Todas las butacas de una sesión, fila por fila en el orden de session.rows y por número ascendente. */
export function listSeats(session: SeatSession): SeatDef[] {
  const seats: SeatDef[] = [];
  for (const row of session.rows) {
    for (let number = 1; number <= row.seats; number++) {
      seats.push({ id: `${row.row}${number}`, row: row.row, number, zone: row.zone, priceArs: row.priceArs });
    }
  }
  return seats;
}

/** Butacas ya reservadas de una sesión: la unión de seatIds de sus SeatsReserved. Recibe eventos de TODOS los clientes. */
export function takenSeats(events: readonly DomainEvent[], sessionId: string): ReadonlySet<string> {
  const taken = new Set<string>();
  for (const event of events) {
    if (event.type === 'SeatsReserved' && event.sessionId === sessionId) {
      for (const seatId of event.seatIds) taken.add(seatId);
    }
  }
  return taken;
}

/** Id del ítem de consumo que representa las butacas de una sesión en PurchaseMade.itemId. */
export function seatsItemId(sessionId: string): string {
  return `butacas:${sessionId}`;
}

/**
 * Reservar butacas, como en el cine: se eligen y se pagan en el mismo acto.
 * Precondición (la garantiza application): session.venueId === venue.id.
 * Reglas, en este orden:
 * 1. seatIds vacío, con más de MAX_SEATS_PER_RESERVATION o con repetidos → `invalid_seat_selection`
 * 2. algún id no existe en la sesión → `seat_unknown`
 * 3. algún id ya está en `taken` → `seat_taken`
 * Éxito, en este orden:
 *   SeatsReserved { sessionId, venueId, seatIds } (seatIds en el orden pedido) y
 *   PurchaseMade { venueId, category: venue.category, itemId: seatsItemId(session.id),
 *                  amountArs: suma de precios, pointsEarned: pointsForAmount(suma) }.
 */
export function reserveSeats(
  session: SeatSession,
  venue: Venue,
  taken: ReadonlySet<string>,
  seatIds: readonly string[],
  ctx: DecisionContext,
): Result<DomainEvent[], DomainError> {
  if (seatIds.length === 0 || seatIds.length > MAX_SEATS_PER_RESERVATION || new Set(seatIds).size !== seatIds.length) {
    return err(domainError('invalid_seat_selection', `Elegí entre 1 y ${MAX_SEATS_PER_RESERVATION} butacas, sin repetir.`));
  }
  const priceById = new Map(listSeats(session).map((seat) => [seat.id, seat.priceArs]));
  if (seatIds.some((id) => !priceById.has(id))) {
    return err(domainError('seat_unknown', 'Alguna de las butacas elegidas no existe en esta función.'));
  }
  if (seatIds.some((id) => taken.has(id))) {
    return err(domainError('seat_taken', 'Alguna de las butacas elegidas ya está reservada.'));
  }
  const amountArs = seatIds.reduce((sum, id) => sum + (priceById.get(id) ?? 0), 0);
  return ok([
    { type: 'SeatsReserved', customerId: ctx.customerId, at: ctx.now, sessionId: session.id, venueId: venue.id, seatIds: [...seatIds] },
    {
      type: 'PurchaseMade',
      customerId: ctx.customerId,
      at: ctx.now,
      venueId: venue.id,
      category: venue.category,
      itemId: seatsItemId(session.id),
      amountArs,
      pointsEarned: pointsForAmount(amountArs),
    },
  ]);
}
