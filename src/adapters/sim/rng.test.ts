import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from './rng.ts';

test('la misma semilla da la misma secuencia y otra semilla, otra distinta', () => {
  const take = (seed: number): number[] => {
    const rng = createRng(seed);
    return Array.from({ length: 8 }, () => rng.int(0, 1_000_000));
  };
  assert.deepEqual(take(5), take(5));
  assert.notDeepEqual(take(5), take(6));
});

test('int respeta los límites incluidos y float queda en [0, 1)', () => {
  const rng = createRng(1);
  const seen = new Set<number>();
  for (let i = 0; i < 500; i++) {
    const n = rng.int(3, 6);
    assert.ok(n >= 3 && n <= 6);
    seen.add(n);
    const f = rng.float();
    assert.ok(f >= 0 && f < 1);
  }
  assert.deepEqual([...seen].sort(), [3, 4, 5, 6]);
});

test('weighted nunca elige un peso 0 y respeta las proporciones', () => {
  const rng = createRng(9);
  const counts = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 3000; i++) counts[rng.weighted<'a' | 'b' | 'c'>([['a', 1], ['b', 3], ['c', 0]])] += 1;
  assert.equal(counts.c, 0);
  assert.ok(counts.b > counts.a * 2 && counts.b < counts.a * 4);
});

test('shuffle conserva los elementos sin tocar el original y fork da una secuencia propia', () => {
  const rng = createRng(2);
  const original = [1, 2, 3, 4, 5, 6];
  assert.deepEqual([...rng.shuffle(original)].sort(), original);
  assert.deepEqual(original, [1, 2, 3, 4, 5, 6]);
  const child = rng.fork();
  assert.notEqual(child.int(0, 1e9), rng.int(0, 1e9));
});
