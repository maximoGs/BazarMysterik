import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GeoPoint } from './catalog.ts';
import { EARTH_RADIUS_M, distanceM, isWithin } from './geo.ts';

const origin: GeoPoint = { lat: 0, lng: 0 };
const oneDegreeEast: GeoPoint = { lat: 0, lng: 1 };
// Un grado de arco sobre un círculo máximo: 2 * pi * 6.371.000 / 360 = 111.194,93 m.
const ONE_DEGREE_M = 111_194.93;

test('distanceM: un punto consigo mismo está a 0 metros', () => {
  assert.equal(distanceM(origin, origin), 0);
  assert.equal(distanceM({ lat: -34.6, lng: -58.4 }, { lat: -34.6, lng: -58.4 }), 0);
});

test('distanceM: un grado de longitud sobre el ecuador son unos 111.195 metros', () => {
  assert.ok(Math.abs(distanceM(origin, oneDegreeEast) - ONE_DEGREE_M) < 1);
});

test('distanceM: un grado de latitud también son unos 111.195 metros', () => {
  assert.ok(Math.abs(distanceM(origin, { lat: 1, lng: 0 }) - ONE_DEGREE_M) < 1);
});

test('distanceM: es simétrica', () => {
  const a = { lat: -34.6037, lng: -58.3816 };
  const b = { lat: -31.4201, lng: -64.1888 };
  assert.equal(distanceM(a, b), distanceM(b, a));
});

test('distanceM: nunca es negativa', () => {
  assert.ok(distanceM({ lat: 10, lng: 20 }, { lat: -10, lng: -20 }) >= 0);
});

test('distanceM: puntos opuestos de la esfera están a pi * radio', () => {
  const expected = Math.PI * EARTH_RADIUS_M;
  assert.ok(Math.abs(distanceM(origin, { lat: 0, lng: 180 }) - expected) < 1);
});

test('distanceM: Buenos Aires a Córdoba ronda los 646 km', () => {
  const d = distanceM({ lat: -34.6037, lng: -58.3816 }, { lat: -31.4201, lng: -64.1888 });
  assert.ok(d > 640_000 && d < 652_000, `distancia ${d}`);
});

test('isWithin: un punto dentro del radio cuenta como adentro', () => {
  assert.equal(isWithin(origin, oneDegreeEast, ONE_DEGREE_M + 10), true);
});

test('isWithin: un punto fuera del radio cuenta como afuera', () => {
  assert.equal(isWithin(origin, oneDegreeEast, ONE_DEGREE_M - 10), false);
});

test('isWithin: el borde del radio cuenta como adentro', () => {
  assert.equal(isWithin(origin, oneDegreeEast, distanceM(origin, oneDegreeEast)), true);
});

test('isWithin: un metro menos que la distancia exacta ya queda afuera', () => {
  assert.equal(isWithin(origin, oneDegreeEast, distanceM(origin, oneDegreeEast) - 1), false);
});

test('isWithin: radio 0 solo acepta el mismo punto', () => {
  assert.equal(isWithin(origin, origin, 0), true);
  assert.equal(isWithin(origin, { lat: 0, lng: 0.0001 }, 0), false);
});
