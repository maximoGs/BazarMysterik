/** Selector de butacas tipo sala de cine. El plano viene del servidor; el front solo dibuja y manda. */
import { api } from '../../api.js';
import { el, clear, formatArs } from '../../dom.js';
import { count } from '../../plural.js';
import { openModal } from './modal.js';

export function openSeatPicker(sessionId, ctx) {
  const modal = openModal({ title: 'Elegí tus butacas', className: 'seats-dialog' });
  const selected = new Set();
  let view = null;
  let busy = false;
  let loadToken = 0;

  const content = el('div', { class: 'seats-content' });
  modal.body.append(content);

  async function load() {
    const token = ++loadToken;
    try {
      const next = await api.seats(sessionId);
      if (token !== loadToken || !modal.isOpen()) return;
      view = next;
      for (const seat of view.seats) if (seat.taken) selected.delete(seat.id);
    } catch (error) {
      if (token !== loadToken || !modal.isOpen()) return;
      view = null;
      ctx.toast(error.message, 'error');
    }
    render();
  }

  function toggle(seatId) {
    if (selected.has(seatId)) selected.delete(seatId);
    else if (selected.size >= view.maxSeats) {
      ctx.toast(`Podés reservar hasta ${count(view.maxSeats, 'butaca', 'butacas')}.`, 'info');
      return;
    } else selected.add(seatId);
    render();
  }

  async function reserve() {
    if (busy || selected.size === 0) return;
    busy = true;
    render();
    const seatIds = [...selected];
    const outcome = await ctx.execute({ type: 'reserveSeats', sessionId, seatIds });
    busy = false;
    if (!modal.isOpen()) return;
    if (!outcome) {
      // ctx.execute ya mostró el motivo; si una butaca se ocupó, el plano tiene que reflejarlo.
      await load();
      return;
    }
    const earned = outcome.events.filter((e) => e.type === 'PurchaseMade').reduce((sum, e) => sum + e.pointsEarned, 0);
    ctx.toast(`Reservaste ${seatIds.join(', ')} (simulado).${earned > 0 ? ` Sumaste ${count(earned, 'punto', 'puntos')}.` : ''}`, 'ok');
    modal.close();
  }

  function seatButton(seat) {
    const isSelected = selected.has(seat.id);
    const zone = seat.zone === 'vip' ? 'VIP' : 'General';
    const state = seat.taken ? 'ocupada' : isSelected ? 'elegida' : 'libre';
    return el('button', {
      type: 'button',
      class: `seats-seat seats-seat--${seat.zone}${isSelected ? ' is-selected' : ''}${seat.taken ? ' is-taken' : ''}`,
      disabled: seat.taken || busy,
      'aria-pressed': seat.taken ? null : String(isSelected),
      'aria-label': `Butaca ${seat.id}, ${zone}, ${formatArs(seat.priceArs)}, ${state}`,
      dataset: { seat: seat.id },
      text: seat.number,
      on: { click: () => toggle(seat.id) },
    });
  }

  function legend() {
    const item = (cls, label) => el('li', { class: 'seats-legend-item' }, el('span', { class: `seats-swatch ${cls}`, 'aria-hidden': 'true' }), label);
    return el('ul', { class: 'seats-legend' },
      item('seats-seat--general', 'General'), item('seats-seat--vip', 'VIP'),
      item('is-selected', 'Elegida'), item('is-taken', 'Ocupada'));
  }

  function render() {
    if (!view) {
      clear(content).append(
        el('p', { class: 'seats-status', text: 'Cargando el plano…' }),
      );
      return;
    }
    const rows = new Map();
    for (const seat of view.seats) {
      if (!rows.has(seat.row)) rows.set(seat.row, []);
      rows.get(seat.row).push(seat);
    }
    const chosen = view.seats.filter((seat) => selected.has(seat.id));
    const total = chosen.reduce((sum, seat) => sum + seat.priceArs, 0);
    const focusKey = document.activeElement?.dataset?.seat;
    clear(content).append(
      el('p', { class: 'seats-session', text: view.session.label }),
      el('div', { class: 'seats-stage', 'aria-hidden': 'true', text: 'Escenario' }),
      el('div', { class: 'seats-scroll' },
        el('div', { class: 'seats-grid', role: 'group', 'aria-label': 'Plano de butacas' },
          [...rows].map(([letter, seats]) => el('div', { class: 'seats-row' },
            el('span', { class: 'seats-row-letter', 'aria-hidden': 'true', text: letter }),
            seats.map(seatButton),
            el('span', { class: 'seats-row-zone', text: [...new Set(seats.map((s) => (s.zone === 'vip' ? 'VIP' : 'General')))].join(' / ') }))))),
      legend(),
      el('div', { class: 'seats-summary', 'aria-live': 'polite' },
        el('span', { class: 'seats-count', text: `${selected.size} de ${count(view.maxSeats, 'butaca', 'butacas')}${chosen.length ? `: ${chosen.map((s) => s.id).join(', ')}` : ''}` }),
        el('span', { class: 'seats-total', text: formatArs(total) })),
      el('button', {
        type: 'button', class: 'seats-reserve', disabled: busy || selected.size === 0,
        text: busy ? 'Reservando…' : 'Reservar',
        on: { click: reserve },
      }),
      el('p', { class: 'seats-note', text: 'La reserva es simulada: no se cobra nada.' }),
    );
    if (focusKey) [...content.querySelectorAll('.seats-seat')].find((b) => b.dataset.seat === focusKey && !b.disabled)?.focus();
  }

  render();
  load();
}
