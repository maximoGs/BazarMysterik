import type { Item, Venue } from './catalog.ts';
import type { DecisionContext, DomainEvent } from './events.ts';

/** Pesos de consumo que equivalen a un punto de wallet. */
export const ARS_PER_POINT = 1000;

/** Puntos que otorga un consumo: floor(amountArs / ARS_PER_POINT). Montos negativos o no enteros dan 0. */
export function pointsForAmount(amountArs: number): number {
  if (!Number.isInteger(amountArs) || amountArs < 0) return 0;
  return Math.floor(amountArs / ARS_PER_POINT);
}

/**
 * Compra de un ítem. Precondición (la garantiza application): item.venueId === venue.id.
 * Siempre [PurchaseMade { venueId: venue.id, category: venue.category, itemId: item.id,
 *                         amountArs: item.priceArs, pointsEarned: pointsForAmount(item.priceArs) }].
 */
export function purchaseItem(item: Item, venue: Venue, ctx: DecisionContext): DomainEvent[] {
  return [
    {
      type: 'PurchaseMade',
      customerId: ctx.customerId,
      at: ctx.now,
      venueId: venue.id,
      category: venue.category,
      itemId: item.id,
      amountArs: item.priceArs,
      pointsEarned: pointsForAmount(item.priceArs),
    },
  ];
}
