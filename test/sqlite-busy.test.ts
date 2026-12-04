import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openSqliteEventStore } from '../src/adapters/store/sqlite-event-store.ts';
import type { DomainEvent } from '../src/domain/events.ts';
import { ok } from '../src/domain/result.ts';

/** Base ocupada por otro proceso: el adapter espera su turno sin trabar el hilo, y si se pasa del tope, falla con un mensaje claro. */

const HOLDER = join(dirname(fileURLToPath(import.meta.url)), 'support', 'hold-worker.ts');

const event = (id: string): DomainEvent => ({ type: 'CustomerRegistered', customerId: id, at: 1, name: id });

/** Lanza un proceso que retiene el turno de escritura `holdMs` y resuelve cuando ya lo tiene. `closed` resuelve cuando termina. */
function holdWriteLock(file: string, holdMs: number): Promise<{ readonly closed: Promise<void> }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', HOLDER, file, String(holdMs)]);
    const closed = new Promise<void>((done) => child.on('close', () => done()));
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('locked')) resolve({ closed });
    });
    child.on('error', reject);
    child.on('close', (code) => reject(new Error(`el proceso que retiene el turno terminó antes de tomarlo (código ${code}): ${stderr}`)));
  });
}

async function withTempDb(run: (file: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'mysterik-busy-'));
  try {
    const file = join(dir, 'log.db');
    openSqliteEventStore(file).close(); // crea la tabla y el modo WAL antes de competir
    await run(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('base ocupada por otro proceso: transact espera su turno, termina bien cuando el otro suelta y el bucle de eventos sigue vivo', async () => {
  await withTempDb(async (file) => {
    const holder = await holdWriteLock(file, 400);
    const store = openSqliteEventStore(file);
    try {
      let ticks = 0;
      const timer = setInterval(() => ticks++, 10);
      const startedAt = Date.now();
      const result = await store.transact(() => ok([event('c1')]));
      const waited = Date.now() - startedAt;
      clearInterval(timer);
      assert.ok(result.ok);
      assert.equal(result.value.length, 1);
      assert.ok(waited >= 200, `esperó el turno (${waited} ms)`);
      assert.ok(ticks >= 5, `el temporizador de 10 ms corrió ${ticks} veces mientras esperaba: el hilo estuvo libre`);
      assert.equal((await store.readAll()).length, 1);
    } finally {
      store.close();
      await holder.closed;
    }
  });
});

test('base ocupada más allá del tope: transact rechaza con el error de base ocupada y un transact posterior funciona', async () => {
  await withTempDb(async (file) => {
    const holder = await holdWriteLock(file, 1000);
    const store = openSqliteEventStore(file, { busyWaitMs: 200 });
    try {
      await assert.rejects(store.transact(() => ok([event('c1')])), /base de datos estuvo ocupada más de 0,2 segundos/);
      await holder.closed;
      const result = await store.transact(() => ok([event('c2')]));
      assert.ok(result.ok);
      assert.deepEqual((await store.readAll()).map((e) => e.customerId), ['c2']);
    } finally {
      store.close();
    }
  });
});
