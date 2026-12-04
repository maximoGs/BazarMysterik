import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { test } from 'node:test';
import { lexicalTarget } from './static.ts';

/**
 * La contención se decide con el texto de la ruta, antes de cualquier acceso al disco o a la red.
 * Estos tests no dependen del tiempo ni del sistema: si una de estas rutas deja de dar null, el servidor
 * vuelve a poder abrir un recurso de red elegido por quien hace el pedido.
 */

const root = resolve('carpeta-web');

test('lexicalTarget: una ruta de red (UNC) nunca llega al sistema de archivos', () => {
  for (const path of ['///10.255.255.1/share/a.js', '//10.255.255.1/share/a.js', '//servidor/recurso/index.html']) {
    assert.equal(lexicalTarget(root, path), null, path);
  }
});

test('lexicalTarget: rechaza unidades, flujos alternativos, barras invertidas y el byte nulo', () => {
  const nul = String.fromCodePoint(0);
  for (const path of ['/C:/Windows/win.ini', '/index.html::$DATA', '/index.html:stream.js', '/..\\secreto.js', `/a${nul}.js`]) {
    assert.equal(lexicalTarget(root, path), null, JSON.stringify(path));
  }
});

test('lexicalTarget: rechaza lo que sube por encima de la carpeta web', () => {
  for (const path of ['/../package.json', '/js/../../package.json', '/..']) {
    assert.equal(lexicalTarget(root, path), null, path);
  }
});

test('lexicalTarget: una carpeta o una ruta terminada en barra no es un archivo servible', () => {
  assert.equal(lexicalTarget(root, '/js/'), null);
});

test('lexicalTarget: una ruta normal queda dentro de la carpeta web, y la raíz es index.html', () => {
  assert.equal(lexicalTarget(root, '/'), resolve(root, 'index.html'));
  assert.equal(lexicalTarget(root, '/js/game/main.js'), resolve(root, 'js', 'game', 'main.js'));
  assert.equal(lexicalTarget(root, '/js/../css/tokens.css'), resolve(root, 'css', 'tokens.css'));
  assert.ok(lexicalTarget(root, '/admin.html')?.startsWith(root + sep));
});
