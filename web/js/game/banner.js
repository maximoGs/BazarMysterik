import { el, clear } from '../dom.js';
import { count } from '../plural.js';
import { findMission } from './objective.js';

const SHOW_MS = 4000;

/** Cartel de misión superada: se muestra cuando un comando devuelve un evento MissionCompleted. */
export function mountBanner(container, store, catalog) {
  let timer = null;

  store.onOutcome((outcome, before) => {
    const done = outcome.events.filter((event) => event.type === 'MissionCompleted');
    if (done.length === 0) return;
    const parts = [];
    const benefits = outcome.events.filter((event) => event.type === 'BenefitGranted');
    for (const event of done) {
      const mission = findMission(catalog, event.missionId);
      parts.push(
        el('p', { class: 'banner-kicker', text: 'Misión superada' }),
        el('p', { class: 'banner-title', text: mission?.title ?? event.missionId }),
        el('p', { class: 'banner-reward', text: `+${count(event.points, 'punto', 'puntos')} · +${event.xp} XP` }),
      );
    }
    for (const event of benefits) {
      const benefit = catalog.benefits.find((item) => item.id === event.benefitId);
      parts.push(el('p', { class: 'banner-benefit', text: `Beneficio: ${benefit?.title ?? event.benefitId}` }));
    }
    const level = outcome.player.level;
    if (level.level > before.level.level) {
      parts.push(el('p', { class: 'banner-level', text: `¡Subiste al nivel ${level.level}: ${level.title}!` }));
    }
    clear(container).append(...parts);
    container.hidden = false;
    container.classList.remove('is-shown');
    void container.offsetWidth; // reinicia la animación si llega otro cartel seguido
    container.classList.add('is-shown');
    clearTimeout(timer);
    timer = setTimeout(() => {
      container.hidden = true;
    }, SHOW_MS);
  });
}
