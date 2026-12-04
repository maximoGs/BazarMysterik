import type { GeoPoint } from './catalog.ts';

/** Radio terrestre medio en metros, el que usa la fórmula de haversine. */
export const EARTH_RADIUS_M = 6_371_000;

/** Distancia en metros entre dos puntos sobre la esfera (haversine). Simétrica y nunca negativa. */
export function distanceM(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** true si `a` está a `radiusM` metros o menos de `b`. El borde cuenta como adentro. */
export function isWithin(a: GeoPoint, b: GeoPoint, radiusM: number): boolean {
  return distanceM(a, b) <= radiusM;
}
