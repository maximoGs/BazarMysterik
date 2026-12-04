import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAME_MAX_LENGTH, customerName, registerCustomer } from './customers.ts';
import type { DecisionContext, DomainEvent } from './events.ts';

const ctx: DecisionContext = { customerId: 'c1', now: 1_000, newId: 'id1' };

test('registerCustomer: guarda el nombre recortado con el id y la hora del contexto', () => {
  const result = registerCustomer('  Agus  ', ctx);
  assert.deepEqual(result, {
    ok: true,
    value: [{ type: 'CustomerRegistered', customerId: 'c1', at: 1_000, name: 'Agus' }],
  });
});

test('registerCustomer: un nombre vacío o solo de espacios es invalid_name', () => {
  for (const name of ['', '   ', '\n\t']) {
    const result = registerCustomer(name, ctx);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error.code, 'invalid_name');
  }
});

test('registerCustomer: el largo máximo se mide después de recortar', () => {
  assert.equal(registerCustomer(` ${'a'.repeat(NAME_MAX_LENGTH)} `, ctx).ok, true);
  const tooLong = registerCustomer('a'.repeat(NAME_MAX_LENGTH + 1), ctx);
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) assert.equal(tooLong.error.code, 'invalid_name');
});

test('registerCustomer: un nombre hecho solo de caracteres invisibles o de puntuación es invalid_name', () => {
  const zeroWidthSpace = String.fromCodePoint(0x200b);
  const rightToLeftOverride = String.fromCodePoint(0x202e);
  const nulAndBell = String.fromCodePoint(0x00, 0x07);
  for (const name of [zeroWidthSpace.repeat(2), rightToLeftOverride, nulAndBell, '...', `${zeroWidthSpace} ${zeroWidthSpace}`]) {
    const result = registerCustomer(name, ctx);
    assert.equal(result.ok, false, JSON.stringify(name));
    if (!result.ok) assert.equal(result.error.code, 'invalid_name');
  }
});

test('registerCustomer: una letra que no dibuja nada (relleno Hangul) no cuenta como nombre', () => {
  for (const code of [0x115f, 0x1160, 0x3164, 0xffa0]) {
    const filler = String.fromCodePoint(code);
    const alone = registerCustomer(filler.repeat(3), ctx);
    assert.equal(alone.ok, false, `U+${code.toString(16)}`);
    if (!alone.ok) assert.equal(alone.error.code, 'invalid_name');

    const mixed = registerCustomer(`${filler}Agus${filler}`, ctx);
    assert.equal(mixed.ok, true);
    if (mixed.ok) assert.deepEqual(mixed.value[0], { type: 'CustomerRegistered', customerId: 'c1', at: 1_000, name: 'Agus' });
  }
});

test('registerCustomer: saca los caracteres invisibles y de control de un nombre legible', () => {
  const dirty = `${String.fromCodePoint(0x202e)}Ag${String.fromCodePoint(0x00)}us${String.fromCodePoint(0x200b)}`;
  const result = registerCustomer(dirty, ctx);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.value[0], { type: 'CustomerRegistered', customerId: 'c1', at: 1_000, name: 'Agus' });
  }
});

test('registerCustomer: acepta letras con tilde, números y emojis, incluidos los compuestos', () => {
  const family = [0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467].map((code) => String.fromCodePoint(code)).join('');
  for (const name of ['Ñandú', '007', String.fromCodePoint(0x1f377), family]) {
    const result = registerCustomer(name, ctx);
    assert.equal(result.ok, true, name);
    if (result.ok) assert.deepEqual(result.value[0], { type: 'CustomerRegistered', customerId: 'c1', at: 1_000, name });
  }
});

test('customerName: sale del CustomerRegistered, o es null si no hay', () => {
  const events: DomainEvent[] = [
    { type: 'CustomerRegistered', customerId: 'c1', at: 1, name: 'Agus' },
    { type: 'MissionViewed', customerId: 'c1', at: 2, missionId: 'm1', category: 'bar' },
  ];
  assert.equal(customerName(events), 'Agus');
  assert.equal(customerName(events.slice(1)), null);
  assert.equal(customerName([]), null);
});
