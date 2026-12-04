import { renderKpis } from './kpis.js';
import { renderFunnel } from './funnel.js';
import { renderCategories } from './categories.js';
import { renderSegments } from './segments.js';
import { renderCustomers } from './customers.js';
import { mountFilters } from './filters.js';
import { createRefresher } from './refresher.js';
import { el, clear } from '../dom.js';

const REFRESH_MS = 10_000;
const $ = (id) => document.getElementById(id);

let lastErrors = '';
const filters = mountFilters($('filters'), () => refresher.refresh());

const refresher = createRefresher(
  {
    getFilter: () => ({ params: filters.params(), label: filters.describe(), active: filters.isActive(), periodActive: filters.isPeriodActive() }),
    onFunnel(report, filter) {
      renderKpis($('kpis'), report, filter.periodActive);
      renderFunnel($('funnel'), report, filter.active, filter.periodActive);
      renderCategories($('categories'), report.byCategory);
      $('scope').textContent = `Mostrando: ${filter.label}.`;
    },
    onSegments(report) {
      renderSegments($('segments'), report);
      renderCustomers($('customers'), $('customers-caption'), report.customers);
    },
    onErrors(messages) {
      // Un aviso igual al anterior no se vuelve a escribir, para que el lector de pantalla no lo repita.
      const key = messages.join(' | ');
      if (key === lastErrors) return;
      lastErrors = key;
      clear($('errors')).append(
        ...messages.map((message) => el('p', { text: message })),
        ...(messages.length > 0 ? [el('p', { class: 'muted', text: 'Se sigue mostrando lo último que se pudo cargar.' })] : []),
      );
      $('errors').hidden = messages.length === 0;
    },
    onLoading(loading) {
      $('refresh').setAttribute('aria-busy', String(loading));
      if (loading) $('status').textContent = 'Actualizando…';
    },
    onDone(date) {
      $('status').textContent = `Actualizado a las ${date.toLocaleTimeString('es-AR')}`;
    },
    onFailed(date) {
      $('status').textContent = `No se pudo actualizar a las ${date.toLocaleTimeString('es-AR')}`;
    },
  },
  REFRESH_MS,
);

let auto = true;
function applyAuto() {
  refresher.setAuto(auto);
  $('auto').textContent = auto ? 'Pausar actualización automática' : 'Reanudar actualización automática';
  $('auto').setAttribute('aria-pressed', String(!auto));
  $('auto-note').textContent = auto ? 'Se actualiza solo cada 10 segundos.' : 'Actualización automática en pausa.';
}

$('refresh').addEventListener('click', () => refresher.refresh());
$('auto').addEventListener('click', () => {
  auto = !auto;
  applyAuto();
});

applyAuto();
refresher.refresh();
