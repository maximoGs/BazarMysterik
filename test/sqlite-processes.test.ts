import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openSqliteEventStore } from '../src/adapters/store/sqlite-event-store.ts';

/** Varios procesos de verdad escribiendo en el mismo archivo SQLite: lo que el test de dos instancias en un hilo no prueba. */

const WORKER = join(dirname(fileURLToPath(import.meta.url)), 'support', 'append-worker.ts');
const PROCESSES = 5;
const BATCHES = 40;
const PER_BATCH = 3;

type Outcome = { readonly code: number | null; readonly stdout: string; readonly stderr: string };

function runWorker(file: string, tag: string): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', WORKER, file, tag, String(BATCHES), String(PER_BATCH)]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('varios procesos con transact a la vez: ninguno falla, el log queda completo de 1 a N sin huecos, y cada decide vio exactamente lo anterior a su evento', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mysterik-procs-'));
  try {
    const file = join(dir, 'log.db');
    openSqliteEventStore(file).close(); // crea la tabla antes de que compitan
    const outcomes = await Promise.all(Array.from({ length: PROCESSES }, (_, i) => runWorker(file, `p${i}`)));

    for (const outcome of outcomes) assert.equal(outcome.code, 0, outcome.stderr);
    const reported = outcomes.map((outcome) => JSON.parse(outcome.stdout) as { added: number });
    const expected = reported.reduce((sum, row) => sum + row.added, 0);
    assert.equal(expected, PROCESSES * BATCHES * PER_BATCH);

    const store = openSqliteEventStore(file);
    try {
      const log = await store.readAll();
      assert.equal(log.length, expected);
      assert.deepEqual(log.map((event) => event.seq), Array.from({ length: expected }, (_, i) => i + 1));
      assert.equal(new Set(log.map((event) => event.customerId)).size, expected, 'no hay eventos repetidos');
      for (const event of log) {
        assert.equal(event.type === 'CustomerRegistered' && Number(event.name), event.seq - 1, `el evento ${event.seq} se decidió sobre un log distinto del que lo precede`);
      }
    } finally {
      store.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
