import { el, clear, formatArs, formatPct } from '../dom.js';
import { count } from '../plural.js';
import { barTrack } from './bars.js';
import { SEGMENT_LABELS, labelOf } from './labels.js';

/** Los umbrales salen de `rules` (los manda el servidor); acá solo se redactan. */
function ruleText(segment, rules) {
  const days = rules.windowDays;
  const period = `${days === 1 ? 'el último día' : `los últimos ${days} días`}`;
  switch (segment) {
    case 'nuevo':
      return `Con actividad en ${period}, todavía sin aceptar misiones ni comprar.`;
    case 'explorador':
      return `Con actividad en ${period}; aceptó misiones o compró antes, pero no compró en este período.`;
    case 'ocasional':
      return `Compró en ${period}, menos de ${count(rules.habitueMinPurchases, 'vez', 'veces')}.`;
    case 'habitue':
      return `${count(rules.habitueMinPurchases, 'compra', 'compras')} o más en ${period}.`;
    case 'vip':
      return `${count(rules.vipMinPurchases, 'compra', 'compras')} o más, o ${formatArs(rules.vipMinSpendArs)} o más de gasto, en ${period}.`;
    case 'dormido':
      return `Sin ninguna actividad en ${period}.`;
    default:
      return '';
  }
}

/** Una fila por segmento, en el orden que manda el servidor (incluye los que están en 0). */
export function renderSegments(container, report) {
  const total = report.summary.reduce((sum, s) => sum + s.customers, 0);
  if (total === 0) {
    clear(container).append(el('p', { class: 'empty', text: 'Todavía no hay clientes para clasificar.' }));
    return;
  }
  const head = el(
    'div',
    { class: 'seg-row row-head', 'aria-hidden': 'true' },
    el('span', { text: 'Segmento' }),
    el('span', { text: 'Porción de clientes' }),
    el('span', { class: 'num', text: 'Clientes' }),
    el('span', { class: 'num', text: 'Porción' }),
    el('span', { class: 'num', text: `Gasto, ${count(report.rules.windowDays, 'día', 'días')}` }),
  );
  const rows = report.summary.map((s) =>
    el(
      'div',
      { class: 'seg-row', role: 'listitem' },
      el(
        'div',
        { class: 'seg-main' },
        el('span', { class: 'row-name', text: labelOf(SEGMENT_LABELS, s.segment) }),
        el('span', { class: 'seg-rule muted', text: ruleText(s.segment, report.rules) }),
      ),
      barTrack(s.share, 'var(--info)'),
      el('span', { class: 'num', text: String(s.customers) }),
      el('span', { class: 'num', text: formatPct(s.share) }),
      el('span', { class: 'num', text: formatArs(s.spendInWindowArs) }),
    ),
  );
  clear(container).append(head, el('div', { role: 'list' }, rows));
}
