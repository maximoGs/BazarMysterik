import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** ALLOWED_HOSTS de src/main.ts: se prueba con el proceso de verdad, como lo lanza `npm start`. */

const MAIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'main.ts');

function launch(allowedHosts: string) {
  const env = { ...process.env, MYSTERIK_DB: ':memory:', PORT: '0', HOST: '127.0.0.1', ALLOWED_HOSTS: allowedHosts };
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', MAIN], { env });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const listening = new Promise<number>((resolve, reject) => {
    child.stdout.on('data', () => {
      const match = /127\.0\.0\.1:(\d+)/.exec(stdout);
      if (match?.[1] !== undefined) resolve(Number(match[1]));
    });
    child.on('close', () => reject(new Error(`terminó sin escuchar: ${stderr}`)));
  });
  listening.catch(() => undefined); // si nadie lo espera (el caso de error de arranque), no es un rechazo sin manejar
  const closed = new Promise<{ code: number | null; stderr: string }>((resolve) => child.on('close', (code) => resolve({ code, stderr })));
  return { child, listening, closed };
}

function statusFor(port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: '/health', headers: { host } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode ?? 0));
    });
    req.on('error', reject);
    req.end();
  });
}

test('ALLOWED_HOSTS suma nombres de host (con espacios alrededor) a la lista por defecto', async () => {
  const server = launch('demo.example.com , otro.example.org');
  try {
    const port = await server.listening;
    assert.equal(await statusFor(port, 'demo.example.com'), 200);
    assert.equal(await statusFor(port, 'otro.example.org:8443'), 200);
    assert.equal(await statusFor(port, 'localhost'), 200);
    assert.equal(await statusFor(port, 'intruso.example.net'), 421);
  } finally {
    server.child.kill();
    await server.closed;
  }
});

for (const bad of ['demo.example.com,', 'demo.example.com:8080', 'a b', 'demo/x', ' ']) {
  test(`ALLOWED_HOSTS con una entrada inválida (${JSON.stringify(bad)}): mensaje claro y código 1`, async () => {
    const outcome = await launch(bad).closed;
    assert.equal(outcome.code, 1);
    assert.match(outcome.stderr, /ALLOWED_HOSTS inválido/);
  });
}
