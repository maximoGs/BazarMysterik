import { el } from '../dom.js';

/** Wallet a la vista, arriba a la derecha: puntos, estrellas de nivel, título y barra de XP hasta nextLevelXp. */
export function mountWalletHud(container, store, drawer) {
  const points = el('span', { class: 'hud-points' });
  const stars = el('span', { class: 'hud-stars', 'aria-hidden': 'true' });
  const title = el('span', { class: 'hud-level-title' });
  const xpText = el('span', { class: 'hud-xp-text' });
  const fill = el('span', { class: 'hud-bar-fill' });
  const name = el('span', { class: 'hud-name' });

  const toggle = el('button', {
    type: 'button',
    class: 'hud-wallet-toggle',
    'aria-expanded': 'false',
    'aria-controls': drawer.id,
    text: 'Wallet',
    on: {
      click: () => {
        const open = drawer.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(open));
      },
    },
  });

  container.append(
    el(
      'div',
      { class: 'hud-block' },
      el('div', { class: 'hud-row' }, name, stars, title),
      el('div', { class: 'hud-bar', role: 'presentation' }, fill),
      el('div', { class: 'hud-row hud-row-small' }, xpText),
    ),
    el('div', { class: 'hud-cash' }, el('span', { class: 'hud-points-label', text: 'Puntos' }), points),
    toggle,
  );

  store.subscribe((player) => {
    const { wallet, level } = player;
    const next = level.nextLevelXp;
    name.textContent = player.name;
    points.textContent = new Intl.NumberFormat('es-AR').format(wallet.points);
    stars.textContent = '★'.repeat(level.level);
    title.textContent = `Nivel ${level.level} · ${level.title}`;
    fill.style.setProperty('width', `${next === null ? 100 : Math.min(100, (wallet.xp / next) * 100)}%`);
    xpText.textContent = next === null ? `${wallet.xp} XP · nivel máximo` : `${wallet.xp} / ${next} XP`;
  });
}
