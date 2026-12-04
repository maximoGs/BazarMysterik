import assert from 'node:assert/strict';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fakeApp, raw, withServer } from './test-support.ts';

test('/ sirve index.html con tipo, nosniff y Cache-Control: no-cache', async () => {
  await withServer(fakeApp().app, async ({ base }) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '<h1>hola</h1>');
    assert.match(res.headers.get('content-type') ?? '', /^text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('content-security-policy') ?? '', /^default-src 'self'/);
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  });
});

test('el tipo de contenido sale de la extensión', async () => {
  await withServer(fakeApp().app, async ({ base, root }) => {
    const types: Record<string, string> = {
      'a.js': 'text/javascript', 'a.css': 'text/css', 'a.json': 'application/json', 'a.png': 'image/png',
      'a.svg': 'image/svg+xml', 'a.ico': 'image/x-icon', 'a.webmanifest': 'application/manifest+json', 'a.html': 'text/html',
    };
    await mkdir(join(root, 'sub'));
    for (const name of Object.keys(types)) await writeFile(join(root, 'sub', name), 'x');
    for (const [name, type] of Object.entries(types)) {
      const res = await fetch(`${base}/sub/${name}`);
      assert.equal(res.status, 200, name);
      assert.ok((res.headers.get('content-type') ?? '').startsWith(type), name);
    }
  });
});

test('HEAD responde las cabeceras sin cuerpo', async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    const res = await raw(port, 'HEAD', '/');
    assert.equal(res.status, 200);
    assert.equal(res.body, '');
    assert.equal(res.headers['content-length'], String('<h1>hola</h1>'.length));
    assert.equal(res.headers['cache-control'], 'no-cache');
  });
});

test('un archivo o una extensión que no existe es 404 not_found con cabeceras', async () => {
  await withServer(fakeApp().app, async ({ port, root }) => {
    await writeFile(join(root, 'notas.txt'), 'x');
    await mkdir(join(root, 'dir.html'));
    for (const path of ['/nada.js', '/notas.txt', '/dir.html', '/sub/', '/index.html/']) {
      const res = await raw(port, 'GET', path);
      assert.equal(res.status, 404, path);
      assert.equal(JSON.parse(res.body).error.code, 'not_found');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
    }
  });
});

test('los intentos de salir de webRoot dan 404 y no leen fuera', async () => {
  await withServer(fakeApp().app, async ({ port, outside }) => {
    const paths = [
      '/../secret.txt', '/..%2fsecret.txt', '/..%2Fsecret.txt', '/%2e%2e/secret.txt', '/%2E%2E%2Fsecret.txt',
      '/..%5csecret.txt', '/..\\secret.txt', '/%2e%2e%5csecret.txt', '/index.html%00.txt', '/%00', '/..%2f..%2fpackage.json',
      '/../package.json', '/....//secret.txt', '/sub/../../secret.txt', '//secret.txt', '/%252e%252e/secret.txt',
      '/' + outside.replaceAll('\\', '/'), '/' + encodeURIComponent(outside),
    ];
    for (const path of paths) {
      const res = await raw(port, 'GET', path);
      assert.ok([400, 404].includes(res.status), `${path} -> ${res.status}`);
      assert.doesNotMatch(res.body, /SECRETO|"name": "mysterik/, path);
    }
    for (const path of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/index.html%00.txt']) {
      assert.equal((await raw(port, 'GET', path)).status, 404, path);
    }
  });
});

test('un enlace simbólico que apunta afuera de webRoot no se sirve', async (t) => {
  await withServer(fakeApp().app, async ({ port, root, outside }) => {
    try {
      await symlink(outside, join(root, 'enlace.json'));
    } catch {
      t.skip('sin permiso para crear enlaces simbólicos');
      return;
    }
    const res = await raw(port, 'GET', '/enlace.json');
    assert.equal(res.status, 404);
    assert.doesNotMatch(res.body, /SECRETO/);
  });
});

test('las rutas de red y de unidad dan 404 rápido, sin tocar el disco ni la red', { timeout: 8000 }, async () => {
  await withServer(fakeApp().app, async ({ port }) => {
    const paths = [
      '///10.255.255.1/share/a.js', '/%2F%2F10.255.255.1/share/a.js', '//10.255.255.1/share/a.js',
      '/C:/Windows/win.ini', '/index.html::$DATA', '/index.html:stream.js',
    ];
    for (const path of paths) {
      const started = Date.now();
      const res = await raw(port, 'GET', path);
      assert.equal(res.status, 404, path);
      assert.ok(Date.now() - started < 500, `${path} tardó ${Date.now() - started} ms`);
    }
  });
});
