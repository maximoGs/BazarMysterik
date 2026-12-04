import { PLAZA_INDEPENDENCIA } from './geo.js';

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** Mapa principal: toda la ventana, centrado en Plaza Independencia. La atribución visible está en el pie del HTML. */
export function createMap(container) {
  const map = L.map(container, {
    center: [PLAZA_INDEPENDENCIA.lat, PLAZA_INDEPENDENCIA.lng],
    zoom: 15,
    zoomControl: false,
    attributionControl: false,
    keyboard: false,
  });
  L.tileLayer(TILE_URL, { maxZoom: 19 }).addTo(map);

  const resize = () => map.invalidateSize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(container);
  return map;
}

/** Centra el mapa en un punto, acercando al menos hasta `zoom`. */
export function focusOn(map, point, zoom = 16) {
  map.setView([point.lat, point.lng], Math.max(map.getZoom(), zoom), { animate: true });
}
