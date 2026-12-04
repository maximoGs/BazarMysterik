import { el } from '../dom.js';
import { categoryLabel, STATUS_LABELS } from './labels.js';
import { findVenue, missionStatus } from './objective.js';
import { count } from '../plural.js';
import { toast } from './toast.js';

/** Detalle de una misión: relato, objetivos y el botón que corresponde a su estado. El servidor decide si se puede. */
export function renderMissionDetail({ mission, player, catalog, store, onBack, onFocusVenue, onChanged }) {
  const status = missionStatus(player, mission.id);
  const activeIndex = status === 'active' ? player.missions.active.objectiveIndex : -1;
  const venue = findVenue(catalog, mission.venueId);

  // Mientras un pedido está en vuelo su botón queda deshabilitado, así un doble clic no manda el comando dos veces.
  async function whileBusy(button, work) {
    button.disabled = true;
    try {
      await work();
    } finally {
      button.disabled = false;
    }
  }

  async function accept() {
    const outcome = await store.execute({ type: 'acceptMission', missionId: mission.id });
    if (!outcome) return;
    toast('Misión aceptada.', 'ok');
    onChanged();
  }

  async function abandon() {
    if (!window.confirm('¿Abandonar la misión? El progreso de esta misión se pierde.')) return;
    const outcome = await store.execute({ type: 'abandonMission' });
    if (outcome) toast('Abandonaste la misión.', 'info');
  }

  const button = (cls, text, work) => {
    const node = el('button', { type: 'button', class: cls, text });
    node.addEventListener('click', () => whileBusy(node, work));
    return node;
  };

  const objectives = mission.objectives.map((objective, index) => {
    const done = status === 'completed' || (activeIndex >= 0 && index < activeIndex);
    const current = index === activeIndex;
    return el('li', { class: `step${done ? ' is-done' : ''}${current ? ' is-current' : ''}` }, el('span', { text: objective.hint }));
  });

  return [
    el('button', { type: 'button', class: 'link-button', text: 'Volver a las misiones', on: { click: onBack } }),
    el('h2', { class: 'detail-title', text: mission.title }),
    el(
      'p',
      { class: 'detail-meta' },
      el('span', { class: `chip cat-${mission.category}`, text: categoryLabel(mission.category) }),
      el('span', { class: `chip chip-${status}`, text: STATUS_LABELS[status] }),
      mission.minLevel > 1 ? el('span', { class: 'chip', text: `Nivel ${mission.minLevel}` }) : null,
    ),
    el('p', { class: 'detail-brief', text: mission.brief }),
    el('ol', { class: 'steps' }, objectives),
    el('p', { class: 'detail-reward', text: `Recompensa: ${count(mission.reward.points, 'punto', 'puntos')} y ${mission.reward.xp} XP` }),
    el(
      'div',
      { class: 'detail-actions' },
      status === 'active' ? button('btn btn-danger', 'Abandonar misión', abandon) : null,
      status === 'available' || status === 'locked' ? button('btn btn-gold', 'Aceptar misión', accept) : null,
      venue ? el('button', { type: 'button', class: 'btn', text: `Ver ${venue.name} en el mapa`, on: { click: () => onFocusVenue(venue) } }) : null,
    ),
  ];
}
