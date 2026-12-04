import { el, clear, formatArs } from '../dom.js';
import { barTrack, colorDot } from './bars.js';
import { CATEGORY_LABELS, categoryColor, labelOf } from './labels.js';

/** Consumo por categoría: barras por monto (la mayor ocupa todo el ancho), con etiqueta siempre visible. */
export function renderCategories(container, byCategory) {
  if (byCategory.length === 0) {
    clear(container).append(el('p', { class: 'empty', text: 'Todavía no hay compras con este filtro.' }));
    return;
  }
  const max = Math.max(...byCategory.map((c) => c.revenueArs));
  const rows = byCategory.map((c) =>
    el(
      'div',
      { class: 'cat-row', role: 'listitem' },
      el('span', { class: 'row-name' }, colorDot(categoryColor(c.category)), labelOf(CATEGORY_LABELS, c.category)),
      barTrack(max > 0 ? c.revenueArs / max : 0, categoryColor(c.category)),
      el('span', { class: 'num', text: formatArs(c.revenueArs) }),
      el('span', { class: 'num muted', text: `${c.purchases} ${c.purchases === 1 ? 'compra' : 'compras'}` }),
    ),
  );
  clear(container).append(el('div', { role: 'list' }, rows));
}
