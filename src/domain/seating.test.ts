import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SeatSession, Venue } from './catalog.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { pointsForAmount } from './purchases.ts';
import { MAX_SEATS_PER_RESERVATION, listSeats, reserveSeats, seatsItemId, takenSeats } from './seating.ts';

const ctx: DecisionContext = { customerId: 'c1', now: 9_000, newId: 'id1' };
const venue: Venue = { id: 'v1', name: 'Sala', category: 'fiesta', location: { lat: 0, lng: 0 }, blurb: '' };
const session: SeatSession = {
  id: 's1',
  venueId: 'v1',
  label: 'Noche',
  rows: [
    { row: 'B', seats: 3, zone: 'vip', priceArs: 5_000 },
    { row: 'A', seats: 8, zone: 'general', priceArs: 2_500 },
  ],
};

const reservedEvent = (customerId: string, sessionId: string, seatIds: string[]): DomainEvent => ({
  type: 'SeatsReserved',
  customerId,
  at: 1,
  sessionId,
  venueId: 'v1',
  seatIds,
});

function reserve(taken: ReadonlySet<string>, seatIds: string[]) {
  return reserveSeats(session, venue, taken, seatIds, ctx);
}

function errorCode(result: ReturnType<typeof reserve>): string | null {
  return result.ok ? null : result.error.code;
}

test('listSeats: sigue el orden de session.rows y los números ascienden desde 1', () => {
  const seats = listSeats(session);
  assert.equal(seats.length, 11);
  assert.deepEqual(seats.slice(0, 3).map((s) => s.id), ['B1', 'B2', 'B3']);
  assert.deepEqual(seats.slice(3, 5).map((s) => s.id), ['A1', 'A2']);
  assert.deepEqual(seats[0], { id: 'B1', row: 'B', number: 1, zone: 'vip', priceArs: 5_000 });
  assert.deepEqual(seats[10], { id: 'A8', row: 'A', number: 8, zone: 'general', priceArs: 2_500 });
});

test('listSeats: una sesión sin filas no tiene butacas', () => {
  assert.deepEqual(listSeats({ ...session, rows: [] }), []);
});

test('seatsItemId: identifica las butacas de la sesión', () => {
  assert.equal(seatsItemId('s1'), 'butacas:s1');
});

test('takenSeats: une los seatIds de todos los clientes, solo de la sesión pedida', () => {
  const events: DomainEvent[] = [
    reservedEvent('c1', 's1', ['A1', 'A2']),
    reservedEvent('c2', 's1', ['B1']),
    reservedEvent('c3', 's2', ['A3']),
    { type: 'MissionViewed', customerId: 'c1', at: 2, missionId: 'm', category: 'bar' },
  ];
  assert.deepEqual([...takenSeats(events, 's1')].sort(), ['A1', 'A2', 'B1']);
  assert.deepEqual([...takenSeats(events, 's2')], ['A3']);
  assert.equal(takenSeats(events, 'nada').size, 0);
  assert.equal(takenSeats([], 's1').size, 0);
});

test('reserveSeats: éxito emite primero SeatsReserved (en el orden pedido) y después PurchaseMade', () => {
  const result = reserve(new Set(), ['B2', 'A1']);
  assert.deepEqual(result, {
    ok: true,
    value: [
      { type: 'SeatsReserved', customerId: 'c1', at: 9_000, sessionId: 's1', venueId: 'v1', seatIds: ['B2', 'A1'] },
      {
        type: 'PurchaseMade',
        customerId: 'c1',
        at: 9_000,
        venueId: 'v1',
        category: 'fiesta',
        itemId: 'butacas:s1',
        amountArs: 7_500,
        pointsEarned: 7,
      },
    ],
  });
});

test('reserveSeats: seatIds vacío es invalid_seat_selection', () => {
  assert.equal(errorCode(reserve(new Set(), [])), 'invalid_seat_selection');
});

test('reserveSeats: exactamente MAX_SEATS_PER_RESERVATION butacas se acepta; una más es invalid_seat_selection', () => {
  const ids = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'];
  assert.equal(MAX_SEATS_PER_RESERVATION, 6);
  assert.equal(reserve(new Set(), ids.slice(0, MAX_SEATS_PER_RESERVATION)).ok, true);
  assert.equal(errorCode(reserve(new Set(), ids.slice(0, MAX_SEATS_PER_RESERVATION + 1))), 'invalid_seat_selection');
});

test('reserveSeats: seatIds repetidos es invalid_seat_selection', () => {
  assert.equal(errorCode(reserve(new Set(), ['A1', 'A2', 'A1'])), 'invalid_seat_selection');
});

test('reserveSeats: un id que no existe en la sesión es seat_unknown', () => {
  assert.equal(errorCode(reserve(new Set(), ['A1', 'Z9'])), 'seat_unknown');
  assert.equal(errorCode(reserve(new Set(), ['A9'])), 'seat_unknown');
  assert.equal(errorCode(reserve(new Set(), ['A0'])), 'seat_unknown');
});

test('reserveSeats: una butaca ya tomada es seat_taken', () => {
  assert.equal(errorCode(reserve(new Set(['A2']), ['A1', 'A2'])), 'seat_taken');
});

test('reserveSeats: orden de reglas, la selección inválida gana sobre seat_unknown y seat_taken', () => {
  assert.equal(errorCode(reserve(new Set(['A1']), ['A1', 'Z9', 'A1'])), 'invalid_seat_selection');
  assert.equal(errorCode(reserve(new Set(['A1']), [])), 'invalid_seat_selection');
});

test('reserveSeats: orden de reglas, seat_unknown gana sobre seat_taken', () => {
  assert.equal(errorCode(reserve(new Set(['A1']), ['A1', 'Z9'])), 'seat_unknown');
  assert.equal(errorCode(reserve(new Set(['A1']), ['Z9', 'A1'])), 'seat_unknown');
});

test('reserveSeats: takenSeats más reserveSeats impiden reservar dos veces la misma butaca', () => {
  const log: DomainEvent[] = [];
  const first = reserve(takenSeats(log, 's1'), ['A1', 'B1']);
  assert.equal(first.ok, true);
  if (first.ok) log.push(...first.value);

  const overlap = reserve(takenSeats(log, 's1'), ['A2', 'B1']);
  assert.equal(errorCode(overlap), 'seat_taken');

  const disjoint = reserve(takenSeats(log, 's1'), ['A2', 'B2']);
  assert.equal(disjoint.ok, true);
  if (disjoint.ok) log.push(...disjoint.value);

  assert.deepEqual([...takenSeats(log, 's1')].sort(), ['A1', 'A2', 'B1', 'B2']);
  const reserved = log.filter((e) => e.type === 'SeatsReserved').flatMap((e) => (e.type === 'SeatsReserved' ? e.seatIds : []));
  assert.equal(new Set(reserved).size, reserved.length);
});

test('reserveSeats: amountArs y pointsEarned coinciden con los precios de las filas', () => {
  const ids = ['B1', 'B2', 'A1', 'A2', 'A3'];
  const result = reserve(new Set(), ids);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const byId = new Map(listSeats(session).map((s) => [s.id, s.priceArs]));
  const expected = ids.reduce((sum, id) => sum + (byId.get(id) ?? 0), 0);
  const purchase = result.value.find((e) => e.type === 'PurchaseMade');
  assert.equal(purchase?.type === 'PurchaseMade' ? purchase.amountArs : -1, expected);
  assert.equal(purchase?.type === 'PurchaseMade' ? purchase.pointsEarned : -1, pointsForAmount(expected));
  assert.equal(expected, 17_500);
});

test('reserveSeats: no muta los argumentos', () => {
  const ids = Object.freeze(['A1']);
  const taken: ReadonlySet<string> = new Set(['B1']);
  const result = reserveSeats(session, venue, taken, ids, ctx);
  assert.equal(result.ok, true);
  assert.deepEqual([...taken], ['B1']);
  if (result.ok && result.value[0]?.type === 'SeatsReserved') {
    assert.notEqual(result.value[0].seatIds, ids);
  }
});
