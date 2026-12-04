import { el, clear, formatPct } from '../dom.js';
import { barTrack } from './bars.js';
import { STAGE_LABELS, labelOf } from './labels.js';

/**
 * Embudo: el ancho de cada barra es proporcional a la PRIMERA etapa; la conversión que se
 * muestra al lado es respecto de la etapa ANTERIOR (null → "—"). Sin clientes, estado vacío.
 */
export function renderFunnel(container, report, filterActive, periodActive = false) {
  const top = report.steps[0]?.customers ?? 0;
  if (top === 0) {
    clear(container).append(el('p', { class: 'empty', text: emptyText(filterActive) }));
    return;
  }
  const head = el(
    'div',
    { class: 'funnel-row row-head', 'aria-hidden': 'true' },
    el('span', { text: 'Etapa' }),
    el('span', { text: 'Clientes que llegaron' }),
    el('span', { class: 'num', text: 'Clientes' }),
    el('span', { class: 'num', text: 'Sobre la etapa anterior' }),
  );
  const rows = report.steps.map((step, i) =>
    el(
      'div',
      { class: 'funnel-row', role: 'listitem' },
      el('span', { class: 'row-name', text: stageName(step.stage, i === 0 && periodActive) }),
      barTrack(step.customers / top, 'var(--gold)'),
      el('span', { class: 'num', text: String(step.customers) }),
      el('span', { class: 'num', text: formatPct(step.conversionFromPrev) }),
    ),
  );
  clear(container).append(head, el('div', { role: 'list' }, rows));
}

function stageName(stage, cumulative) {
  const name = labelOf(STAGE_LABELS, stage);
  return cumulative ? `${name} (acumulado)` : name;
}

function emptyText(filterActive) {
  return filterActive
    ? 'Ningún cliente cumple este filtro. Probá con otra categoría o con un período más largo.'
    : 'Todavía no hay clientes. Jugá una misión desde el juego o corré npm run simulate para cargar datos de prueba.';
}
