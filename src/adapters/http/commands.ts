import type { Command } from '../../application/app.ts';
import type { Result } from '../../domain/result.ts';
import { err, ok } from '../../domain/result.ts';

/** Traduce un cuerpo desconocido a un `Command` tipado. Solo valida la forma; las reglas de negocio son del dominio. */

export const ID_PATTERN = /^[A-Za-z0-9:_-]{1,64}$/;
export const NAME_MAX_CHARS = 200;
export const SEAT_IDS_MAX = 20;
export const SEAT_ID_MAX_CHARS = 8;

type Fields = Readonly<Record<string, unknown>>;
type Parsed<T> = Result<T, string>;

const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

function id(fields: Fields, key: string): Parsed<string> {
  const value = fields[key];
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    return err(`El campo "${key}" tiene que ser un texto de 1 a 64 caracteres (letras, números, : _ -).`);
  }
  return ok(value);
}

function name(fields: Fields): Parsed<string> {
  const value = fields.name;
  if (typeof value !== 'string' || value.length > NAME_MAX_CHARS) {
    return err(`El campo "name" tiene que ser un texto de hasta ${NAME_MAX_CHARS} caracteres.`);
  }
  return ok(value);
}

function coordinate(value: unknown, limit: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function position(fields: Fields): Parsed<{ readonly lat: number; readonly lng: number }> {
  const raw = fields.position;
  const lat = isRecord(raw) ? coordinate(raw.lat, 90) : null;
  const lng = isRecord(raw) ? coordinate(raw.lng, 180) : null;
  if (lat === null || lng === null) {
    return err('El campo "position" necesita lat entre -90 y 90, y lng entre -180 y 180.');
  }
  return ok({ lat, lng });
}

function seatIds(fields: Fields): Parsed<readonly string[]> {
  const raw = fields.seatIds;
  const valid =
    Array.isArray(raw) &&
    raw.length <= SEAT_IDS_MAX &&
    raw.every((s) => typeof s === 'string' && s.length >= 1 && s.length <= SEAT_ID_MAX_CHARS);
  if (!valid) return err(`El campo "seatIds" tiene que ser una lista de hasta ${SEAT_IDS_MAX} textos de 1 a ${SEAT_ID_MAX_CHARS} caracteres.`);
  return ok([...(raw as readonly string[])]);
}

export function parseCommand(body: unknown): Parsed<Command> {
  if (!isRecord(body)) return err('El cuerpo tiene que ser un objeto JSON.');
  const customer = id(body, 'customerId');
  switch (body.type) {
    case 'registerCustomer': {
      const n = name(body);
      return n.ok ? ok({ type: 'registerCustomer', name: n.value }) : n;
    }
    case 'abandonMission':
      return customer.ok ? ok({ type: 'abandonMission', customerId: customer.value }) : customer;
    case 'viewMission':
    case 'acceptMission': {
      const mission = id(body, 'missionId');
      if (!customer.ok) return customer;
      return mission.ok ? ok({ type: body.type, customerId: customer.value, missionId: mission.value }) : mission;
    }
    case 'reportPosition': {
      const p = position(body);
      if (!customer.ok) return customer;
      return p.ok ? ok({ type: 'reportPosition', customerId: customer.value, position: p.value }) : p;
    }
    case 'purchaseItem': {
      const item = id(body, 'itemId');
      if (!customer.ok) return customer;
      return item.ok ? ok({ type: 'purchaseItem', customerId: customer.value, itemId: item.value }) : item;
    }
    case 'reserveSeats': {
      const session = id(body, 'sessionId');
      const seats = seatIds(body);
      if (!customer.ok) return customer;
      if (!session.ok) return session;
      return seats.ok ? ok({ type: 'reserveSeats', customerId: customer.value, sessionId: session.value, seatIds: seats.value }) : seats;
    }
    case 'claimBenefit': {
      const benefit = id(body, 'benefitId');
      if (!customer.ok) return customer;
      return benefit.ok ? ok({ type: 'claimBenefit', customerId: customer.value, benefitId: benefit.value }) : benefit;
    }
    case 'redeemBenefit': {
      const grant = id(body, 'grantId');
      if (!customer.ok) return customer;
      return grant.ok ? ok({ type: 'redeemBenefit', customerId: customer.value, grantId: grant.value }) : grant;
    }
    default:
      return err('El campo "type" no es un comando conocido.');
  }
}
