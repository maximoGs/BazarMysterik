import { el, clear, formatArs } from '../dom.js';

/** Indicadores de consumo y de uso de beneficios. Un ticket promedio nulo (sin compras) se muestra como "—". */
export function renderKpis(container, report, periodActive = false) {
  const first = report.steps[0];
  const redemption = report.redemption ?? { granted: 0, redeemed: 0, redeemers: 0 };
  const items = [
    [periodActive ? 'Clientes registrados (acumulado)' : 'Clientes registrados', String(first?.customers ?? 0)],
    ['Compras', String(report.purchases)],
    ['Consumo total', formatArs(report.revenueArs)],
    ['Ticket promedio', report.avgTicketArs === null ? '—' : formatArs(report.avgTicketArs)],
    ['Beneficios otorgados', String(redemption.granted)],
    ['Beneficios canjeados', String(redemption.redeemed)],
    ['Clientes que canjearon', String(redemption.redeemers)],
  ];
  clear(container).append(
    ...items.map(([name, value]) => el('div', { class: 'kpi' }, el('dt', { text: name }), el('dd', { text: value }))),
  );
}
