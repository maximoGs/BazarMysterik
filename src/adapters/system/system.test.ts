import assert from 'node:assert/strict';
import { test } from 'node:test';
import { systemClock } from './clock.ts';
import { randomIds } from './ids.ts';

test('systemClock.now devuelve epoch ms de la hora real', () => {
  const before = Date.now();
  const now = systemClock.now();
  const after = Date.now();
  assert.equal(Number.isInteger(now), true);
  assert.ok(now >= before && now <= after);
});

test('randomIds.next cumple el formato del puerto: 1 a 64 caracteres de letras, dígitos, guion y guion bajo', () => {
  for (let i = 0; i < 200; i += 1) assert.match(randomIds.next(), /^[A-Za-z0-9_-]{1,64}$/);
});

test('randomIds.next no repite ids', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 10_000; i += 1) ids.add(randomIds.next());
  assert.equal(ids.size, 10_000);
});

test('randomIds.next es difícil de adivinar: al menos 16 caracteres', () => {
  assert.ok(randomIds.next().length >= 16);
});
