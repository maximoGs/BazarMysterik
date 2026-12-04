import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCommand } from './commands.ts';

const valid: readonly unknown[] = [
  { type: 'registerCustomer', name: 'Agus' },
  { type: 'viewMission', customerId: 'c_9f2', missionId: 'la-previa' },
  { type: 'acceptMission', customerId: 'c_9f2', missionId: 'la-previa' },
  { type: 'abandonMission', customerId: 'c_9f2' },
  { type: 'reportPosition', customerId: 'c_9f2', position: { lat: -32.8897, lng: -68.8445 } },
  { type: 'purchaseItem', customerId: 'c_9f2', itemId: 'item:1' },
  { type: 'reserveSeats', customerId: 'c_9f2', sessionId: 'upstairs-sabado', seatIds: ['A1', 'A2'] },
  { type: 'claimBenefit', customerId: 'c_9f2', benefitId: 'b1' },
  { type: 'redeemBenefit', customerId: 'c_9f2', grantId: 'g1' },
];

test('parseCommand: acepta un caso válido por cada tipo de comando', () => {
  for (const body of valid) {
    const result = parseCommand(body);
    assert.deepEqual(result, { ok: true, value: body }, JSON.stringify(body));
  }
});

test('parseCommand: ignora los campos que el comando no define', () => {
  const result = parseCommand({ type: 'abandonMission', customerId: 'c1', extra: 1, __proto__: { x: 1 } });
  assert.deepEqual(result, { ok: true, value: { type: 'abandonMission', customerId: 'c1' } });
});

test('parseCommand: rechaza un cuerpo que no es objeto', () => {
  for (const body of [null, undefined, 'x', 5, true, [], [{ type: 'abandonMission', customerId: 'c1' }]]) {
    assert.equal(parseCommand(body).ok, false, String(body));
  }
});

test('parseCommand: rechaza un type desconocido, ausente o no string', () => {
  for (const type of ['nope', undefined, 5, null, 'constructor', '__proto__']) {
    assert.equal(parseCommand({ type, customerId: 'c1' }).ok, false, String(type));
  }
});

test('parseCommand: rechaza un campo faltante en cada tipo', () => {
  for (const body of valid) {
    const record = body as Record<string, unknown>;
    for (const key of Object.keys(record).filter((k) => k !== 'type')) {
      const { [key]: _removed, ...rest } = record;
      assert.equal(parseCommand(rest).ok, false, `${String(record.type)} sin ${key}`);
    }
  }
});

test('parseCommand: rechaza un campo de tipo equivocado', () => {
  const bad: readonly unknown[] = [
    { type: 'registerCustomer', name: 5 },
    { type: 'abandonMission', customerId: 5 },
    { type: 'abandonMission', customerId: null },
    { type: 'reportPosition', customerId: 'c1', position: 'x' },
    { type: 'reportPosition', customerId: 'c1', position: { lat: '1', lng: 2 } },
    { type: 'reportPosition', customerId: 'c1', position: null },
    { type: 'reserveSeats', customerId: 'c1', sessionId: 's', seatIds: 'A1' },
    { type: 'reserveSeats', customerId: 'c1', sessionId: 's', seatIds: [1] },
  ];
  for (const body of bad) assert.equal(parseCommand(body).ok, false, JSON.stringify(body));
});

test('parseCommand: los ids tienen de 1 a 64 caracteres de A-Z a-z 0-9 : _ -', () => {
  const ok = (id: string) => parseCommand({ type: 'abandonMission', customerId: id }).ok;
  assert.equal(ok('a'.repeat(64)), true);
  assert.equal(ok('Az09:_-'), true);
  for (const id of ['', 'a'.repeat(65), 'a b', 'a/b', 'a.b', 'ñ', 'a\n', '../x']) assert.equal(ok(id), false, JSON.stringify(id));
});

test('parseCommand: el nombre admite hasta 200 caracteres y el dominio decide el resto', () => {
  const ok = (name: string) => parseCommand({ type: 'registerCustomer', name }).ok;
  assert.equal(ok('a'.repeat(200)), true);
  assert.equal(ok(''), true);
  assert.equal(ok('a'.repeat(201)), false);
});

test('parseCommand: la posición exige números finitos dentro de rango', () => {
  const ok = (lat: unknown, lng: unknown) => parseCommand({ type: 'reportPosition', customerId: 'c1', position: { lat, lng } }).ok;
  assert.equal(ok(90, 180), true);
  assert.equal(ok(-90, -180), true);
  for (const [lat, lng] of [[90.1, 0], [-90.1, 0], [0, 180.1], [0, -180.1], [NaN, 0], [0, Infinity], [-Infinity, 0], [null, 0]]) {
    assert.equal(ok(lat, lng), false, `${String(lat)},${String(lng)}`);
  }
});

test('parseCommand: seatIds admite hasta 20 butacas de 1 a 8 caracteres', () => {
  const ok = (seatIds: unknown) => parseCommand({ type: 'reserveSeats', customerId: 'c1', sessionId: 's', seatIds }).ok;
  assert.equal(ok([]), true);
  assert.equal(ok(Array.from({ length: 20 }, (_, i) => `A${i}`)), true);
  assert.equal(ok(Array.from({ length: 21 }, (_, i) => `A${i}`)), false);
  assert.equal(ok(['']), false);
  assert.equal(ok(['A'.repeat(9)]), false);
  assert.equal(ok(['A'.repeat(8)]), true);
});
