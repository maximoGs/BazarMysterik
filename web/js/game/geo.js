/** Geometría mínima para mover al jugador. Distancias en metros. */

export const PLAZA_INDEPENDENCIA = { lat: -32.8897243, lng: -68.8444983 };

const EARTH_M = 6371000;
const rad = (deg) => (deg * Math.PI) / 180;

export function distanceM(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lerp(a, b, k) {
  return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k };
}

/** Desplaza un punto `northM` metros al norte y `eastM` al este. */
export function offsetM(point, northM, eastM) {
  const dLat = (northM / EARTH_M) * (180 / Math.PI);
  const dLng = (eastM / (EARTH_M * Math.cos(rad(point.lat)))) * (180 / Math.PI);
  return { lat: point.lat + dLat, lng: point.lng + dLng };
}

export function formatDistance(m) {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}
