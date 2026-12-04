import { TILE_URL } from './map.js';

/** Mapa chico y circular, sin interacción, centrado en el jugador. El punto central lo dibuja el CSS. */
export function createRadar(container, start) {
  const map = L.map(container, {
    center: [start.lat, start.lng],
    zoom: 16,
    zoomControl: false,
    attributionControl: false,
    dragging: false,
    touchZoom: false,
    doubleClickZoom: false,
    scrollWheelZoom: false,
    boxZoom: false,
    keyboard: false,
    tap: false,
  });
  L.tileLayer(TILE_URL, { maxZoom: 19 }).addTo(map);
  return {
    follow: (point) => map.setView([point.lat, point.lng], 16, { animate: false }),
    invalidate: () => map.invalidateSize(),
  };
}
