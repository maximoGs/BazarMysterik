import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { App } from '../../application/app.ts';
import { err } from '../../domain/result.ts';
import { bodyOf, fakeApp, raw, withServer } from './test-support.ts';

const CSP =
  "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const post = (base: string, body: string, contentType: string | null = 'application/json') =>
  fetch(`${base}/api/commands`, { method: 'POST', body, headers: contentType === null ? {} : { 'content-type': contentType } });

function assertSecurityHeaders(res: Response): void {
  assert.equal(res.headers.get('content-security-policy'), CSP);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
}

test('GET /health responde { ok: true } con las cabeceras de seguridad y sin caché', async () => {
  await withServer(fakeApp().app, async ({ base }) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await bodyOf(res), { ok: true });
    assertSecurityHeaders(res);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
  });
});

test('las rutas GET de lectura llaman al puerto y devuelven su valor', async () => {
  const { app, calls } = fakeApp();
  await withServer(app, async ({ base }) => {
    assert.deepEqual(await bodyOf(await fetch(`${base}/api/catalog`)), { venues: [] });
    assert.equal((await bodyOf(await fetch(`${base}/api/players/c_9f2`))).customerId, 'c1');
    assert.equal((await bodyOf(await fetch(`${base}/api/sessions/upstairs-sabado/seats`))).maxSeats, 4);
    assert.equal((await bodyOf(await fetch(`${base}/api/metrics/segments`))).generatedAt, 1);
    assert.deepEqual(calls.ids, ['c_9f2', 'upstairs-sabado']);
  });
});

test('GET /api/metrics/funnel pasa category, from y to como FunnelFilter', async () => {
  const { app, calls } = fakeApp();
  await withServer(app, async ({ base }) => {
    assert.equal((await fetch(`${base}/api/metrics/funnel`)).status, 200);
    assert.equal((await fetch(`${base}/api/metrics/funnel?category=bar&from=10&to=0`)).status, 200);
    assert.deepEqual(calls.funnels, [{}, { category: 'bar', fromMs: 10, toMs: 0 }]);
  });
});

test('GET /api/metrics/funnel rechaza con 400 los parámetros inválidos', async () => {
  const { app, calls } = fakeApp();
  await withServer(app, async ({ base }) => {
    for (const q of ['category=casino', 'category=', 'from=-1', 'from=1.5', 'from=abc', 'to=1e3', 'to=', 'from=99999999999999999999']) {
      const res = await fetch(`${base}/api/metrics/funnel?${q}`);
      assert.equal(res.status, 400, q);
      assert.equal((await bodyOf(res)).error.code, 'invalid_request', q);
    }
    assert.equal(calls.funnels.length, 0);
  });
});

test('POST /api/commands valida el comando, lo ejecuta y devuelve el CommandOutcome', async () => {
  const { app, calls } = fakeApp();
  await withServer(app, async ({ base }) => {
    const body = JSON.stringify({ type: 'acceptMission', customerId: 'c1', missionId: 'la-previa', extra: 1 });
    const res = await post(base, body, 'application/json; charset=utf-8');
    assert.equal(res.status, 200);
    assert.equal((await bodyOf(res)).customerId, 'c1');
    assertSecurityHeaders(res);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(calls.commands, [{ type: 'acceptMission', customerId: 'c1', missionId: 'la-previa' }]);
  });
});

test('POST /api/commands: JSON mal formado, comando inválido o cuerpo vacío son 400 invalid_request', async () => {
  const { app, calls } = fakeApp();
  await withServer(app, async ({ base }) => {
    const bodies = ['{no es json', '', '[]', 'null', JSON.stringify({ type: 'nope' }), JSON.stringify({ type: 'abandonMission' })];
    for (const body of bodies) {
      const res = await post(base, body);
      assert.equal(res.status, 400, body);
      const json = await bodyOf(res);
      assert.equal(json.error.code, 'invalid_request');
      assert.equal(typeof json.error.message, 'string');
      assertSecurityHeaders(res);
    }
    assert.equal(calls.commands.length, 0);
  });
});

test('POST /api/commands sin content-type JSON es 415', async () => {
  await withServer(fakeApp().app, async ({ base }) => {
    for (const type of [null, 'text/plain', 'application/jsonx', 'application/x-www-form-urlencoded']) {
      const res = await post(base, '{"type":"abandonMission","customerId":"c1"}', type);
      assert.equal(res.status, 415, String(type));
      assert.equal((await bodyOf(res)).error.code, 'unsupported_media_type');
    }
  });
});

test('POST /api/commands con más de 16 KB es 413 payload_too_large, también sin content-length', async () => {
  const { app, calls } = fakeApp();
  await withServer(app, async ({ base }) => {
    const big = JSON.stringify({ type: 'registerCustomer', name: 'a', pad: 'x'.repeat(16 * 1024) });
    const res = await post(base, big);
    assert.equal(res.status, 413);
    assert.equal((await bodyOf(res)).error.code, 'payload_too_large');
    const text = `{"type":"registerCustomer","name":"a","pad":"${'x'.repeat(20_000)}"}`;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(text));
        c.close();
      },
    });
    const init = { method: 'POST', body: stream, headers: { 'content-type': 'application/json' }, duplex: 'half' };
    const chunked = await fetch(`${base}/api/commands`, init as RequestInit);
    assert.equal(chunked.status, 413);
    assert.equal(calls.commands.length, 0);
    assert.equal((await post(base, JSON.stringify({ type: 'registerCustomer', name: 'ok' }))).status, 200);
  });
});

test('los errores de dominio se traducen según la tabla de estados', async () => {
  const cases: readonly [string, number][] = [
    ['customer_not_found', 404], ['mission_not_found', 404], ['item_not_found', 404], ['session_not_found', 404],
    ['benefit_not_found', 404], ['grant_not_found', 404],
    ['invalid_name', 422], ['mission_locked', 422], ['seat_taken', 422], ['insufficient_points', 422],
  ];
  for (const [code, status] of cases) {
    const failure = err({ code, message: `msg ${code}` } as never);
    const app = fakeApp({ execute: async () => failure, player: async () => failure, seats: async () => failure }).app;
    await withServer(app, async ({ base }) => {
      const res = await post(base, JSON.stringify({ type: 'abandonMission', customerId: 'c1' }));
      assert.equal(res.status, status, code);
      assert.deepEqual(await bodyOf(res), { error: { code, message: `msg ${code}` } });
      assert.equal((await fetch(`${base}/api/players/c1`)).status, status, code);
      assert.equal((await fetch(`${base}/api/sessions/s1/seats`)).status, status, code);
    });
  }
});

test('si el App lanza, responde 500 internal_error sin filtrar detalles y sigue atendiendo', async () => {
  const boom = async (): Promise<never> => {
    throw new Error('secreto-interno /ruta/privada');
  };
  const app: App = fakeApp({ catalog: boom, execute: boom, funnel: boom }).app;
  await withServer(app, async ({ base }) => {
    const responses = [await fetch(`${base}/api/catalog`), await post(base, JSON.stringify({ type: 'registerCustomer', name: 'a' })), await fetch(`${base}/api/metrics/funnel`)];
    for (const res of responses) {
      assert.equal(res.status, 500);
      const text = await res.text();
      assert.doesNotMatch(text, /secreto|privada|Error:|at /);
      assert.equal(JSON.parse(text).error.code, 'internal_error');
      assertSecurityHeaders(res);
    }
    assert.equal((await fetch(`${base}/health`)).status, 200);
  });
});

test('método no admitido es 405 method_not_allowed con Allow', async () => {
  await withServer(fakeApp().app, async ({ base }) => {
    const cases: readonly [string, string][] = [
      ['POST', '/health'], ['DELETE', '/api/catalog'], ['PUT', '/api/commands'], ['GET', '/api/commands'],
      ['POST', '/api/players/c1'], ['POST', '/api/metrics/segments'], ['PATCH', '/index.html'], ['POST', '/'],
    ];
    for (const [method, path] of cases) {
      const res = await fetch(`${base}${path}`, { method });
      assert.equal(res.status, 405, `${method} ${path}`);
      assert.equal((await bodyOf(res)).error.code, 'method_not_allowed');
      assert.ok(res.headers.get('allow'));
      assertSecurityHeaders(res);
    }
  });
});

test('rutas /api desconocidas son 404 not_found; ids mal formados o % mal codificado son 400', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    for (const path of ['/api', '/api/nada', '/api/players', '/api/players/c1/extra', '/api/sessions/s1']) {
      const res = await raw(port, 'GET', path);
      assert.equal(res.status, 404, path);
      assert.equal(JSON.parse(res.body).error.code, 'not_found');
    }
    const bad = ['/api/players/%', '/api/players/%zz', '/api/players/a%20b', '/api/players/' + 'a'.repeat(65), '/health%', '/%E0%A4%A', '/api/sessions/%00/seats'];
    for (const path of bad) {
      const res = await raw(port, 'GET', path);
      assert.equal(res.status, 400, path);
      assert.equal(JSON.parse(res.body).error.code, 'invalid_request');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
    }
  });
});
