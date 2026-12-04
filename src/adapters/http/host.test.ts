import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeApp, raw, rawSocket, withServer } from './test-support.ts';

const CSP_START = "default-src 'self'";

test('un Host ajeno recibe 421 misdirected_request en la API, en /health y en un estático', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    for (const path of ['/api/metrics/segments', '/health', '/', '/index.html']) {
      const res = await raw(port, 'GET', path, { Host: `evil.example:${port}` });
      assert.equal(res.status, 421, path);
      assert.equal(JSON.parse(res.body).error.code, 'misdirected_request', path);
      assert.equal(res.headers['x-content-type-options'], 'nosniff', path);
      assert.ok(String(res.headers['content-security-policy']).startsWith(CSP_START), path);
    }
  });
});

test('el Host se valida antes que la ruta, el método y el cuerpo', async () => {
  const { app, calls } = fakeApp();
  await withServer(app, async ({ port }) => {
    assert.equal((await raw(port, 'DELETE', '/api/commands', { Host: 'evil.example' })).status, 421);
    assert.equal((await raw(port, 'GET', '/%zz', { Host: 'evil.example' })).status, 421);
    assert.equal(calls.commands.length, 0);
  });
});

test('localhost, 127.0.0.1, [::1] y mayúsculas, con o sin puerto, pasan', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `LOCALHOST:${port}`, 'LocalHost', `[::1]:${port}`, '[::1]']) {
      assert.equal((await raw(port, 'GET', '/health', { Host: host })).status, 200, host);
    }
  });
});

test('Hosts mal formados o que solo se parecen a uno admitido son 421', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    for (const host of ['localhost.evil.example', 'evil.example:80@localhost', 'localhost:abc', '127.0.0.1:1:2', 'xlocalhost', 'localhost@evil.example', '[::1']) {
      assert.equal((await raw(port, 'GET', '/health', { Host: host })).status, 421, host);
    }
  });
});

test('un pedido sin Host (HTTP/1.0 o 1.1) recibe 421', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    for (const version of ['1.0', '1.1']) {
      const text = await rawSocket(port, `GET /health HTTP/${version}\r\nConnection: close\r\n\r\n`);
      assert.match(text, /^HTTP\/1\.1 421 /, version);
      assert.match(text, /"misdirected_request"/, version);
    }
  });
});

test('un host agregado con allowedHosts pasa, y reemplaza a los de por defecto', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    assert.equal((await raw(port, 'GET', '/health', { Host: `Mysterik.Local:${port}` })).status, 200);
    assert.equal((await raw(port, 'GET', '/health', { Host: `localhost:${port}` })).status, 421);
  }, { allowedHosts: ['mysterik.local'] });
});

test('un pedido mal formado recibe 400 invalid_request con las cabeceras de seguridad y cierra', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    for (const payload of ['esto no es http\r\n\r\n', `GET /health HTTP/1.1\r\nHost: localhost\r\nX-Grande: ${'a'.repeat(20_000)}\r\n\r\n`]) {
      const text = await rawSocket(port, payload);
      const [head = '', body = ''] = text.split('\r\n\r\n');
      assert.match(head, /^HTTP\/1\.1 4\d\d /, head);
      assert.match(head, /content-security-policy: default-src 'self'/i);
      assert.match(head, /x-content-type-options: nosniff/i);
      assert.match(head, /connection: close/i);
      assert.equal(JSON.parse(body).error.code, 'invalid_request');
    }
  });
});
