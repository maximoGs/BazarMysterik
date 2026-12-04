import { el } from '../dom.js';
import { distanceM, lerp, offsetM } from './geo.js';

const MAX_TRIP_MS = 3000;

/**
 * Jugador en el mapa: su marca y su movimiento. Un clic viaja en línea recta (nunca más de 3 s);
 * `nudge` da un paso corto; `jumpTo` pone al jugador en un punto (GPS). Al terminar cada viaje llama a `onTripEnd`.
 */
export function createPlayer(map, { start, onMove, onTripEnd }) {
  let position = start;
  let trip = null;

  const icon = L.divIcon({
    html: el('div', { class: 'me' }, el('span', { class: 'me-pulse' }), el('span', { class: 'me-dot' })),
    className: 'me-wrap',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
  const marker = L.marker([start.lat, start.lng], { icon, interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(map);

  function place(next) {
    position = next;
    marker.setLatLng([next.lat, next.lng]);
    onMove(next);
  }

  function stopTrip() {
    if (trip) cancelAnimationFrame(trip.frame);
    trip = null;
  }

  function keepInView(point) {
    if (!map.getBounds().pad(-0.1).contains([point.lat, point.lng])) map.panTo([point.lat, point.lng]);
  }

  /** Viaja hasta `target`. `onArrive` se llama solo si el viaje termina: un clic, una tecla o el GPS lo cancelan. */
  function travelTo(target, onArrive) {
    stopTrip();
    const from = position;
    const meters = distanceM(from, target);
    if (meters < 1) {
      onTripEnd(position);
      onArrive?.();
      return;
    }
    const duration = Math.min(MAX_TRIP_MS, 300 + meters / 5);
    const startedAt = performance.now();
    const current = {};
    trip = current;
    const step = (now) => {
      if (trip !== current) return;
      const k = Math.min(1, (now - startedAt) / duration);
      place(lerp(from, target, k));
      if (k < 1) {
        current.frame = requestAnimationFrame(step);
      } else {
        trip = null;
        onTripEnd(position);
        onArrive?.();
      }
    };
    current.frame = requestAnimationFrame(step);
  }

  function jumpTo(point) {
    stopTrip();
    place(point);
    keepInView(point);
    onTripEnd(point);
  }

  return {
    getPosition: () => position,
    travelTo,
    jumpTo,
    nudge: (northM, eastM) => jumpTo(offsetM(position, northM, eastM)),
  };
}
