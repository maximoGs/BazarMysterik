import { el } from '../dom.js';
import { focusOn } from './map.js';
import { toast } from './toast.js';

const STEP_M = 25;
const DIRECTIONS = {
  ArrowUp: [1, 0],
  w: [1, 0],
  ArrowDown: [-1, 0],
  s: [-1, 0],
  ArrowLeft: [0, -1],
  a: [0, -1],
  ArrowRight: [0, 1],
  d: [0, 1],
};

const GPS_ERRORS = {
  1: 'No diste permiso para usar tu ubicación.',
  2: 'No se pudo determinar tu ubicación.',
  3: 'Tu ubicación tardó demasiado en llegar.',
};

/** Entradas del jugador: clic en el mapa, flechas o WASD, botones de zoom y centrado, y el GPS. Devuelve `isGpsOn()`. */
export function mountControls({ container, map, player }) {
  let watchId = null;
  let firstFix = true;
  const gpsOn = () => watchId !== null;

  function manualBlocked() {
    if (!gpsOn()) return false;
    toast('Dejá de usar el GPS para moverte a mano.', 'info');
    return true;
  }

  map.on('click', (event) => {
    if (!manualBlocked()) player.travelTo({ lat: event.latlng.lat, lng: event.latlng.lng });
  });

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]')) return;
    if (document.getElementById('modal-root')?.childElementCount) return;
    const direction = DIRECTIONS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!direction) return;
    event.preventDefault();
    if (!manualBlocked()) player.nudge(direction[0] * STEP_M, direction[1] * STEP_M);
  });

  const gpsButton = el('button', { type: 'button', class: 'ctl ctl-wide', 'aria-pressed': 'false', text: 'Usar mi GPS' });

  function stopGps() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    gpsButton.setAttribute('aria-pressed', 'false');
    gpsButton.textContent = 'Usar mi GPS';
  }

  function startGps() {
    firstFix = true;
    gpsButton.setAttribute('aria-pressed', 'true');
    gpsButton.textContent = 'Dejar el GPS';
    watchId = navigator.geolocation.watchPosition(
      (fix) => {
        const point = { lat: fix.coords.latitude, lng: fix.coords.longitude };
        player.jumpTo(point);
        if (firstFix) focusOn(map, point, 16);
        firstFix = false;
      },
      (error) => {
        toast(GPS_ERRORS[error.code] ?? 'Falló el GPS.', 'error');
        stopGps();
      },
      { enableHighAccuracy: true, maximumAge: 2000 },
    );
  }

  gpsButton.addEventListener('click', () => (gpsOn() ? stopGps() : startGps()));

  const button = (label, text, onClick) => el('button', { type: 'button', class: 'ctl', 'aria-label': label, text, on: { click: onClick } });
  container.append(
    button('Acercar el mapa', '+', () => map.zoomIn()),
    button('Alejar el mapa', '−', () => map.zoomOut()),
    el('button', { type: 'button', class: 'ctl ctl-wide', text: 'Centrar en mí', on: { click: () => focusOn(map, player.getPosition(), 16) } }),
    ...('geolocation' in navigator ? [gpsButton] : []),
  );
  return { isGpsOn: gpsOn };
}
