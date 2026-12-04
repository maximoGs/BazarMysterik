import { el, clear, formatArs } from '../dom.js';
import { count } from '../plural.js';
import { colorDot } from './bars.js';
import { CATEGORY_LABELS, SEGMENT_LABELS, STAGE_LABELS, categoryColor, labelOf } from './labels.js';

const MAX_ROWS = 50;

/** Espacios, controles, marcas de formato y rellenos que no se ven (U+3164, U+2800, U+115F, U+1160, U+FFA0). */
const INVISIBLE = /[\p{White_Space}\p{Cc}\p{Cf}\p{Zs}\u3164\u2800\u115F\u1160\uFFA0]/gu;
const hasNoVisibleChar = (name) => name.replace(INVISIBLE, '') === '';

const COLUMNS = [
  ['Cliente', false],
  ['Segmento', false],
  ['Compras', true],
  ['Gasto histórico', true],
  ['Gasto en ventana', true],
  ['Días desde la última compra', true],
  ['Días sin actividad', true],
  ['Categoría preferida', false],
  ['Etapa más profunda', false],
];

/** Tabla de clientes (hasta 50). Los nombres los escribió un usuario: entran solo como texto. */
export function renderCustomers(container, captionNode, customers) {
  if (customers.length === 0) {
    captionNode.textContent = '';
    clear(container).append(el('p', { class: 'empty', text: 'Todavía no hay clientes registrados.' }));
    return;
  }
  const shown = customers.slice(0, MAX_ROWS);
  captionNode.textContent =
    customers.length > shown.length
      ? `Los ${shown.length} con mayor gasto histórico, de ${customers.length} clientes.`
      : `${count(customers.length, 'cliente', 'clientes')}, de mayor a menor gasto histórico.`;

  const head = el(
    'tr',
    {},
    COLUMNS.map(([name, numeric]) => el('th', { scope: 'col', class: numeric ? 'num' : null, text: name })),
  );
  const body = shown.map((c) =>
    el(
      'tr',
      {},
      el('th', { scope: 'row', class: 'cust-name', title: hasNoVisibleChar(c.name) ? null : c.name, text: hasNoVisibleChar(c.name) ? '(sin nombre)' : c.name }),
      el('td', {}, el('span', { class: `badge seg-${c.segment}`, text: labelOf(SEGMENT_LABELS, c.segment) })),
      el('td', { class: 'num', text: String(c.purchases) }),
      el('td', { class: 'num', text: formatArs(c.lifetimeArs) }),
      el('td', { class: 'num', text: formatArs(c.spendInWindowArs) }),
      el('td', { class: 'num', text: c.recencyDays === null ? '—' : String(c.recencyDays) }),
      el('td', { class: 'num', text: String(c.inactiveDays) }),
      el('td', {}, c.topCategory === null ? '—' : categoryCell(c.topCategory)),
      el('td', { text: c.deepestStage === null ? '—' : labelOf(STAGE_LABELS, c.deepestStage) }),
    ),
  );
  clear(container).append(
    el(
      'div',
      { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabla de clientes' },
      el('table', {}, el('thead', {}, head), el('tbody', {}, body)),
    ),
  );
}

function categoryCell(category) {
  return el('span', { class: 'row-name' }, colorDot(categoryColor(category)), labelOf(CATEGORY_LABELS, category));
}
