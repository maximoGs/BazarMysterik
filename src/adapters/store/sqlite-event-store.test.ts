import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { ok } from '../../domain/result.ts';
import { eventStoreContract, put, registered } from './event-store.contract.ts';
import { openSqliteEventStore } from './sqlite-event-store.ts';

const dirs: string[] = [];
const opened: { close(): void }[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'mysterik-store-'));
  dirs.push(dir);
  return dir;
}

async function open(file: string): Promise<ReturnType<typeof openSqliteEventStore>> {
  const store = openSqliteEventStore(file);
  opened.push(store);
  return store;
}

after(async () => {
  for (const store of opened) {
    try {
      store.close();
    } catch {
      // ya cerrado por el test
    }
  }
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

eventStoreContract('sqlite en memoria', () => open(':memory:'));
eventStoreContract('sqlite en archivo', async () => open(join(await tempDir(), 'contrato.db')));

describe('sqlite: persistencia y varios procesos', () => {
  test('lo escrito sigue ahí al cerrar y reabrir el archivo', async () => {
    const file = join(await tempDir(), 'log.db');
    const first = await open(file);
    await put(first, [registered('c1', 1), registered('c2', 2)]);
    first.close();
    const second = await open(file);
    assert.deepEqual(await second.readAll(), [
      { ...registered('c1', 1), seq: 1 },
      { ...registered('c2', 2), seq: 2 },
    ]);
    assert.deepEqual(await put(second, [registered('c3', 3)]), { ok: true, value: [{ ...registered('c3', 3), seq: 3 }] });
  });

  test('crea la carpeta del archivo, aunque falten varios niveles', async () => {
    const file = join(await tempDir(), 'a', 'b', 'log.db');
    await open(file);
    assert.equal(existsSync(file), true);
  });

  test('dos instancias sobre el mismo archivo: cada una ve lo que escribió la otra', async () => {
    const file = join(await tempDir(), 'log.db');
    const a = await open(file);
    const b = await open(file);
    await put(a, [registered('c1', 1)]);
    assert.deepEqual(await b.readAll(), [{ ...registered('c1', 1), seq: 1 }]);
    await put(b, [registered('c2', 2)]);
    assert.deepEqual(await a.readAll(), [
      { ...registered('c1', 1), seq: 1 },
      { ...registered('c2', 2), seq: 2 },
    ]);
  });

  test('dos instancias sobre el mismo archivo: el decide de una ve lo que escribió la otra', async () => {
    const file = join(await tempDir(), 'log.db');
    const a = await open(file);
    const b = await open(file);
    await put(a, [registered('c1', 1)]);
    let seenByB: number[] = [];
    await b.transact((events) => {
      seenByB = events.map((event) => event.seq);
      return ok([registered('c2', 2)]);
    });
    assert.deepEqual(seenByB, [1]);
    let seenByA: number[] = [];
    const result = await a.transact((events) => {
      seenByA = events.map((event) => event.seq);
      return ok([registered('c3', 3)]);
    });
    assert.deepEqual(seenByA, [1, 2]);
    assert.deepEqual(result, { ok: true, value: [{ ...registered('c3', 3), seq: 3 }] });
  });
});
