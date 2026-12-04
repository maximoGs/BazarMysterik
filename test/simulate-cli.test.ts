import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** Línea de comandos del simulador (src/simulate.ts), con el proceso de verdad. */

const SIMULATE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'simulate.ts');

type Outcome = { readonly code: number | null; readonly stdout: string; readonly stderr: string };

function simulate(db: string, args: readonly string[]): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', SIMULATE, ...args], { env: { ...process.env, MYSTERIK_DB: db } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('base que no abre: una línea con la ruta y código 1, sin stack', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mysterik-sim-'));
  try {
    await simulate(join(dir, 'x.db'), ['--customers', '1', '--days', '1']); // crea la carpeta con una base real
    const bad = join(dir, 'x.db', 'adentro', 'log.db'); // "x.db" es un archivo: no se puede crear nada debajo
    const outcome = await simulate(bad, ['--customers', '1']);
    assert.equal(outcome.code, 1);
    assert.match(outcome.stderr, /No se pudo abrir la base/);
    assert.ok(outcome.stderr.includes(bad));
    assert.equal(outcome.stderr.trim().split('\n').length, 1, outcome.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('--pace 0 sobre un archivo: avisa que el simulador acapara el turno de escritura; con :memory: o con pausa no avisa', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mysterik-sim-'));
  try {
    const args = ['--customers', '1', '--days', '1'];
    const sinPausa = await simulate(join(dir, 'a.db'), [...args, '--pace', '0']);
    assert.equal(sinPausa.code, 0, sinPausa.stderr);
    assert.match(sinPausa.stdout, /Aviso: sin pausa/);
    const conPausa = await simulate(join(dir, 'b.db'), [...args, '--pace', '1']);
    assert.equal(conPausa.code, 0, conPausa.stderr);
    assert.doesNotMatch(conPausa.stdout, /Aviso: sin pausa/);
    const enMemoria = await simulate(':memory:', [...args, '--pace', '0']);
    assert.equal(enMemoria.code, 0, enMemoria.stderr);
    assert.doesNotMatch(enMemoria.stdout, /Aviso: sin pausa/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
