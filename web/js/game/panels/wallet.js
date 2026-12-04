/**
 * Wallet: puntos, nivel, beneficios, catálogo de beneficios y perfil. Se suscribe una sola vez al contexto y
 * redibuja con cada PlayerView sin perder la sección elegida ni la confirmación de canje en curso.
 */
import { el, clear, formatArs, formatPct } from '../../dom.js';
import { count } from '../../plural.js';

const SEGMENT_NAMES = { nuevo: 'Nuevo', explorador: 'Explorador', ocasional: 'Ocasional', habitue: 'Habitué', vip: 'VIP', dormido: 'Dormido' };
const CATEGORY_NAMES = { bodega: 'Bodega', fiesta: 'Fiesta', rooftop: 'Rooftop', bar: 'Bar', plaza: 'Plaza' };
const nameOf = (names, key) => names[key] ?? key;

const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
const SECTIONS = [
  { id: 'grants', label: 'Mis beneficios' },
  { id: 'catalog', label: 'Catálogo' },
  { id: 'profile', label: 'Tu perfil' },
];
const mounted = new WeakMap();

export function mountWallet(container, ctx) {
  mounted.get(container)?.();
  const state = { section: 'grants', confirming: null, busy: new Set() };
  let player = null;
  let shown = ''; // lo último que se dibujó: si no cambió, no se redibuja

  const header = el('div', { class: 'wallet-header' });
  const tabs = el('div', { class: 'wallet-tabs', role: 'tablist', 'aria-label': 'Secciones de la wallet' });
  const panel = el('div', { class: 'wallet-section', role: 'tabpanel' });
  const tabButtons = new Map();
  for (const section of SECTIONS) {
    const button = el('button', {
      type: 'button', role: 'tab', class: 'wallet-tab', id: `wallet-tab-${section.id}`, text: section.label,
      on: { click: () => { state.section = section.id; render(); } },
    });
    tabButtons.set(section.id, button);
    tabs.append(button);
  }
  clear(container).append(el('div', { class: 'wallet-root' }, header, tabs, panel));

  const venueName = (venueId) => ctx.catalog.venues.find((venue) => venue.id === venueId)?.name ?? '';
  const benefitOf = (benefitId) => ctx.catalog.benefits.find((benefit) => benefit.id === benefitId);

  async function run(key, command, onOk) {
    if (state.busy.has(key)) return;
    state.busy.add(key);
    render();
    const outcome = await ctx.execute(command);
    state.busy.delete(key);
    if (outcome) onOk();
    else state.confirming = null; // el servidor rechazó: la vista ya se refrescó, la confirmación quedó vieja
    render();
  }

  const redeem = (grant, benefit) => run(`redeem:${grant.grantId}`, { type: 'redeemBenefit', grantId: grant.grantId }, () => {
    state.confirming = null;
    ctx.toast(`Canjeaste: ${benefit?.title ?? 'beneficio'}.`, 'ok');
  });
  const claim = (benefit) => run(`claim:${benefit.id}`, { type: 'claimBenefit', benefitId: benefit.id }, () => {
    ctx.toast(`Reclamaste: ${benefit.title}. Ya está en tus beneficios.`, 'ok');
  });

  function renderHeader() {
    const { level, wallet } = player;
    const ratio = level.nextLevelXp ? Math.min(1, wallet.xp / level.nextLevelXp) : 1;
    const percent = Math.round(ratio * 100);
    const fill = el('div', { class: 'wallet-xp-fill' });
    fill.style.setProperty('width', `${percent}%`);
    const bar = el('div', {
      class: 'wallet-xp-bar', role: 'progressbar', 'aria-label': 'Experiencia',
      'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
    }, fill);
    clear(header).append(
      el('div', { class: 'wallet-name', text: player.name }),
      el('div', { class: 'wallet-points' },
        el('span', { class: 'wallet-points-value', text: wallet.points }),
        el('span', { class: 'wallet-points-unit', text: wallet.points === 1 ? ' punto' : ' puntos' })),
      el('div', { class: 'wallet-level' },
        el('span', { class: 'wallet-stars', 'aria-hidden': 'true', text: '★'.repeat(level.level) }),
        el('span', { class: 'wallet-level-title', text: `Nivel ${level.level}: ${level.title}` })),
      bar,
      el('div', {
        class: 'wallet-xp-text',
        text: level.nextLevelXp ? `${wallet.xp} de ${level.nextLevelXp} XP para el próximo nivel` : `${wallet.xp} XP, nivel máximo`,
      }),
    );
  }

  function grantRow(grant) {
    const benefit = benefitOf(grant.benefitId);
    const redeemed = grant.redeemedAt !== null;
    const busy = state.busy.has(`redeem:${grant.grantId}`);
    const id = grant.grantId;
    let actions = null;
    if (!redeemed && state.confirming === id) {
      actions = el('div', { class: 'wallet-confirm' },
        el('p', { class: 'wallet-confirm-text', text: 'Canjear no se puede deshacer. ¿Lo usás ahora?' }),
        el('button', {
          type: 'button', class: 'wallet-btn wallet-btn--primary', dataset: { k: `ok:${id}` }, disabled: busy,
          text: busy ? 'Canjeando…' : 'Sí, canjear', on: { click: () => redeem(grant, benefit) },
        }),
        el('button', {
          type: 'button', class: 'wallet-btn', dataset: { k: `no:${id}` }, disabled: busy,
          text: 'Cancelar', on: { click: () => { state.confirming = null; render(); } },
        }));
    } else if (!redeemed) {
      actions = el('button', {
        type: 'button', class: 'wallet-btn wallet-btn--primary', dataset: { k: `ask:${id}` },
        text: 'Canjear', on: { click: () => { state.confirming = id; render(); } },
      });
    }
    return el('li', { class: `wallet-card wallet-card--${grant.category}${redeemed ? ' is-redeemed' : ''}` },
      el('div', { class: 'wallet-card-title', text: benefit?.title ?? grant.benefitId }),
      el('div', { class: 'wallet-card-meta', text: venueName(benefit?.venueId) }),
      el('div', {
        class: `wallet-status ${redeemed ? 'is-redeemed' : 'is-available'}`,
        text: redeemed ? `Canjeado el ${dateFormat.format(grant.redeemedAt)}` : 'Disponible',
      }),
      actions);
  }

  function renderGrants() {
    const grants = player.wallet.grants;
    if (grants.length === 0) {
      return el('p', { class: 'wallet-empty', text: 'Todavía no tenés beneficios. Completá una misión o reclamá uno del catálogo.' });
    }
    const ordered = [...grants.filter((g) => g.redeemedAt === null), ...grants.filter((g) => g.redeemedAt !== null)];
    return el('ul', { class: 'wallet-list' }, ordered.map(grantRow));
  }

  function renderCatalog() {
    return el('ul', { class: 'wallet-list' }, ctx.catalog.benefits.map((benefit) => {
      const busy = state.busy.has(`claim:${benefit.id}`);
      return el('li', { class: `wallet-card wallet-card--${benefit.category}` },
        el('div', { class: 'wallet-card-title', text: benefit.title }),
        el('div', { class: 'wallet-card-meta', text: venueName(benefit.venueId) }),
        el('p', { class: 'wallet-card-desc', text: benefit.description }),
        benefit.costPoints === null
          ? el('div', { class: 'wallet-note', text: 'Se gana en una misión' })
          : el('div', { class: 'wallet-claim' },
              el('span', { class: 'wallet-cost', text: count(benefit.costPoints, 'punto', 'puntos') }),
              el('button', {
                type: 'button', class: 'wallet-btn wallet-btn--primary', dataset: { k: `claim:${benefit.id}` }, disabled: busy,
                text: busy ? 'Reclamando…' : 'Reclamar', on: { click: () => claim(benefit) },
              })));
    }));
  }

  function renderProfile() {
    const { profile } = player;
    const prefs = profile.preferences.length === 0
      ? el('p', { class: 'wallet-empty', text: 'Todavía no hay compras. Tus preferencias aparecen cuando consumas.' })
      : el('ul', { class: 'wallet-prefs' }, profile.preferences.map((pref) => {
          const fill = el('div', { class: `wallet-pref-fill wallet-pref-fill--${pref.category}` });
          fill.style.setProperty('width', `${Math.round(pref.share * 100)}%`);
          return el('li', { class: 'wallet-pref' },
            el('div', { class: 'wallet-pref-head' },
              el('span', { class: 'wallet-pref-name', text: nameOf(CATEGORY_NAMES, pref.category) }),
              el('span', { class: 'wallet-pref-value', text: `${formatPct(pref.share)} · ${formatArs(pref.amountArs)}` })),
            el('div', { class: 'wallet-pref-bar' }, fill));
        }));
    return el('div', { class: 'wallet-profile' },
      el('div', { class: 'wallet-segment' },
        el('span', { class: 'wallet-segment-label', text: 'Tu segmento' }),
        el('span', { class: 'wallet-segment-value', text: nameOf(SEGMENT_NAMES, profile.segment) })),
      el('div', { class: 'wallet-facts', text: `${count(profile.purchases, 'compra', 'compras')} · ${formatArs(profile.lifetimeArs)} en total` }),
      el('h3', { class: 'wallet-subtitle', text: 'Preferencias por categoría' }),
      prefs);
  }

  function render() {
    if (!player) return;
    // Solo lo que la wallet muestra: el resto de la PlayerView (la hora, la misión activa) cambia con cada latido
    // y redibujar reemplazaría los botones en medio de un clic.
    const signature = JSON.stringify([player.name, player.wallet, player.level, player.profile, state.section, state.confirming, [...state.busy]]);
    if (signature === shown) return;
    shown = signature;
    const focused = document.activeElement;
    const focusKey = panel.contains(focused) ? focused.dataset?.k : null;
    renderHeader();
    for (const [id, button] of tabButtons) {
      const selected = id === state.section;
      button.setAttribute('aria-selected', String(selected));
      button.setAttribute('tabindex', selected ? '0' : '-1');
      button.classList.toggle('is-active', selected);
    }
    panel.setAttribute('aria-labelledby', `wallet-tab-${state.section}`);
    clear(panel).append({ grants: renderGrants, catalog: renderCatalog, profile: renderProfile }[state.section]());
    if (focusKey) [...panel.querySelectorAll('button')].find((b) => b.dataset.k === focusKey && !b.disabled)?.focus();
  }

  tabs.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const index = SECTIONS.findIndex((s) => s.id === state.section);
    state.section = SECTIONS[(index + step + SECTIONS.length) % SECTIONS.length].id;
    render();
    tabButtons.get(state.section).focus();
  });

  const unsubscribe = ctx.subscribe((next) => { player = next; render(); });
  mounted.set(container, () => { unsubscribe(); mounted.delete(container); });
}
