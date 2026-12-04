import { el, clear } from '../dom.js';
import { categoryLabel, STATUS_LABELS } from './labels.js';
import { renderMissionDetail } from './mission-detail.js';
import { findMission, missionStatus } from './objective.js';

/**
 * Panel de misiones, arriba a la izquierda. Lista en el orden de `recommendedMissionIds` (las completadas, al final).
 * Abrir una manda `viewMission` y muestra su detalle. El estado (bloqueada, activa, completada) viene de la vista.
 */
export function mountMissions(container, { store, catalog, onFocusVenue }) {
  let selectedId = null;
  let signature = '';
  const body = el('div', { class: 'missions-body', id: 'missions-body' });
  const count = el('span', { class: 'missions-count' });
  const toggle = el(
    'button',
    {
      type: 'button',
      class: 'missions-toggle',
      'aria-controls': 'missions-body',
      'aria-expanded': 'true',
      on: { click: () => setOpen(container.classList.contains('is-closed')) },
    },
    el('span', { text: 'Misiones' }),
    count,
  );
  container.append(toggle, body);

  function setOpen(open) {
    container.classList.toggle('is-closed', !open);
    toggle.setAttribute('aria-expanded', String(open));
  }
  if (window.matchMedia('(max-width: 720px)').matches) setOpen(false);

  function open(missionId) {
    selectedId = missionId;
    render(store.getPlayer());
    store.execute({ type: 'viewMission', missionId }, { silent: true });
  }

  function back() {
    selectedId = null;
    render(store.getPlayer());
  }

  function row(player, mission) {
    const status = missionStatus(player, mission.id);
    return el(
      'li',
      {},
      el(
        'button',
        { type: 'button', class: `mission-row is-${status}`, on: { click: () => open(mission.id) } },
        el('span', { class: `mission-dot cat-${mission.category}`, 'aria-hidden': 'true' }),
        el(
          'span',
          { class: 'mission-main' },
          el('span', { class: 'mission-title', text: mission.title }),
          el('span', { class: 'mission-sub', text: `${categoryLabel(mission.category)} · ${mission.reward.points} pts · ${mission.reward.xp} XP` }),
        ),
        el('span', { class: `chip chip-${status}`, text: STATUS_LABELS[status] }),
      ),
    );
  }

  function render(player) {
    const ids = [...player.recommendedMissionIds, ...player.missions.completed];
    count.textContent = String(player.recommendedMissionIds.length);
    const mission = selectedId ? findMission(catalog, selectedId) : null;
    clear(body);
    if (mission) {
      body.append(
        ...renderMissionDetail({ mission, player, catalog, store, onBack: back, onFocusVenue, onChanged: back }),
      );
      return;
    }
    const rows = ids.map((id) => findMission(catalog, id)).filter(Boolean);
    body.append(
      rows.length === 0
        ? el('p', { class: 'empty', text: 'No hay misiones por ahora.' })
        : el('ul', { class: 'mission-list' }, rows.map((item) => row(player, item))),
    );
  }

  store.subscribe((player) => {
    const next = JSON.stringify([player.missions, player.recommendedMissionIds, player.lockedMissionIds, player.level.level, selectedId]);
    if (next === signature) return; // los latidos de posición no cambian nada: no se redibuja
    signature = next;
    render(player);
  });
}
