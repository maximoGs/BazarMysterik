import { el, clear } from '../dom.js';
import { distanceM, formatDistance } from './geo.js';
import { focusOn } from './map.js';
import { currentObjective } from './objective.js';

const TICK_MS = 250;

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Objetivo en pantalla, abajo al centro: el hint en dorado con borde negro, la distancia, la cuenta regresiva
 * de las esperas (con la hora del servidor) y los botones "Ir al objetivo" y "Abrir <lugar>".
 */
export function mountObjective(container, { store, catalog, map, getPosition, onOpenVenue }) {
  let target = null;
  let distanceNode = null;
  let waitNode = null;

  function waitText() {
    const { objective, active } = target;
    if (objective.kind !== 'wait') return '';
    if (!store.isOnline()) return 'Sin conexión: no se puede confirmar el tiempo.';
    if (active.waitStartedAt === null) return `Quedate ${objective.seconds} s dentro del círculo para empezar la espera.`;
    const left = objective.seconds * 1000 - (store.serverNow() - active.waitStartedAt);
    return left > 0 ? `Falta ${formatClock(left)}` : 'Tiempo cumplido: seguí en la zona.';
  }

  function tick() {
    if (!target?.location) return;
    if (distanceNode) distanceNode.textContent = `A ${formatDistance(distanceM(getPosition(), target.location))}`;
    if (waitNode) waitNode.textContent = waitText();
  }

  let shownKey; // undefined hasta el primer dibujo

  function render(player) {
    target = currentObjective(player, catalog);
    const key = target ? `${target.mission.id}|${target.active.objectiveIndex}` : null;
    if (key === shownKey) {
      tick(); // mismo objetivo: no se redibuja, así los botones no pierden el foco con cada latido
      return;
    }
    shownKey = key;
    distanceNode = null;
    waitNode = null;
    clear(container);
    container.hidden = target === null;
    if (!target) return;
    const { mission, objective, venue, location } = target;
    distanceNode = el('span', { class: 'objective-distance' });
    waitNode = objective.kind === 'wait' ? el('p', { class: 'objective-wait' }) : null;
    const needsVenue = (objective.kind === 'purchase' || objective.kind === 'reserve_seats') && venue;
    const showGo = location && (objective.kind === 'arrive' || objective.kind === 'wait');
    container.append(
      el('p', { class: 'objective-mission', text: mission.title }),
      el('p', { class: 'objective-hint', text: objective.hint }),
      ...(waitNode ? [waitNode] : []),
      el(
        'div',
        { class: 'objective-actions' },
        distanceNode,
        showGo ? el('button', { type: 'button', class: 'btn btn-gold', text: 'Ir al objetivo', on: { click: () => focusOn(map, location, 16) } }) : null,
        needsVenue ? el('button', { type: 'button', class: 'btn', text: `Abrir ${venue.name}`, on: { click: () => onOpenVenue(venue.id) } }) : null,
      ),
    );
    tick();
  }

  store.subscribe(render);
  setInterval(tick, TICK_MS);
}
