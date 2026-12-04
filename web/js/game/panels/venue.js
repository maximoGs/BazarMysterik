/** Modal de un lugar: descripción, ítems para comprar (simulado) y sesiones con butacas. */
import { el, formatArs } from '../../dom.js';
import { count } from '../../plural.js';
import { openModal } from './modal.js';
import { openSeatPicker } from './seats.js';

const CATEGORY_LABEL = { bodega: 'Bodega', fiesta: 'Fiesta', rooftop: 'Rooftop', bar: 'Bar', plaza: 'Plaza' };

export function openVenue(venueId, ctx) {
  const venue = ctx.catalog.venues.find((v) => v.id === venueId);
  if (!venue) {
    ctx.toast('Ese lugar no existe en el catálogo.', 'error');
    return;
  }
  const modal = openModal({ title: venue.name, className: 'venue-dialog' });
  const busy = new Set();

  async function buy(item, button) {
    if (busy.has(item.id)) return;
    busy.add(item.id);
    button.disabled = true;
    button.textContent = 'Comprando…';
    const outcome = await ctx.execute({ type: 'purchaseItem', itemId: item.id });
    busy.delete(item.id);
    button.disabled = false;
    button.textContent = 'Comprar';
    if (!outcome) return;
    const purchase = outcome.events.find((event) => event.type === 'PurchaseMade');
    const earned = purchase ? ` Sumaste ${count(purchase.pointsEarned, 'punto', 'puntos')}.` : '';
    ctx.toast(`Compraste ${item.name} por ${formatArs(item.priceArs)} (simulado).${earned}`, 'ok');
  }

  const items = ctx.catalog.items.filter((item) => item.venueId === venue.id);
  const sessions = ctx.catalog.sessions.filter((session) => session.venueId === venue.id);

  const itemList = items.length === 0
    ? el('p', { class: 'venue-empty', text: 'Este lugar no tiene nada a la venta.' })
    : el('ul', { class: 'venue-items' }, items.map((item) => {
        const button = el('button', { type: 'button', class: 'venue-btn venue-btn--primary', text: 'Comprar' });
        button.addEventListener('click', () => buy(item, button));
        return el('li', { class: 'venue-item' },
          el('span', { class: 'venue-item-name', text: item.name }),
          el('span', { class: 'venue-item-price', text: formatArs(item.priceArs) }),
          button);
      }));

  const bookable = sessions.length === 0 ? [] : [
    el('h3', { class: 'venue-subtitle', text: 'Butacas' }),
    el('ul', { class: 'venue-items' }, sessions.map((session) => el('li', { class: 'venue-item venue-item--session' },
      el('span', { class: 'venue-item-name', text: session.label }),
      el('button', {
        type: 'button', class: 'venue-btn', text: 'Elegir butacas',
        on: { click: () => openSeatPicker(session.id, ctx) },
      })))),
  ];

  modal.body.append(
    el('div', { class: `venue-category venue-category--${venue.category}`, text: CATEGORY_LABEL[venue.category] ?? venue.category }),
    el('p', { class: 'venue-blurb', text: venue.blurb }),
    el('h3', { class: 'venue-subtitle', text: 'Para comprar' }),
    itemList,
    el('p', { class: 'venue-note', text: 'La compra es simulada: no se cobra nada.' }),
    ...bookable,
  );
}
