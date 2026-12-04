import { CATEGORIES } from './catalog.ts';
import type { Category, Mission } from './catalog.ts';
import { customerName } from './customers.ts';
import type { DomainEvent, PurchaseMade } from './events.ts';
import { deepestStage } from './funnel.ts';
import type { FunnelStage } from './funnel.ts';

/** Segmentos de cliente. El orden del array es el orden en que se informan. */
export const SEGMENTS = ['nuevo', 'explorador', 'ocasional', 'habitue', 'vip', 'dormido'] as const;
export type Segment = (typeof SEGMENTS)[number];

/** Umbrales de clasificación. Son valores iniciales sin calibrar: se ajustan cuando haya datos reales. */
export const SEGMENT_RULES = {
  windowDays: 30,
  habitueMinPurchases: 2,
  vipMinPurchases: 4,
  vipMinSpendArs: 150_000,
} as const;

export const DAY_MS = 86_400_000;

export type CategoryPreference = {
  readonly category: Category;
  readonly amountArs: number;
  /** Porción del gasto histórico del cliente en esta categoría, entre 0 y 1. */
  readonly share: number;
};

export type CustomerProfile = {
  readonly customerId: string;
  readonly name: string;
  readonly segment: Segment;
  /** Compras históricas (cantidad de PurchaseMade). */
  readonly purchases: number;
  readonly lifetimeArs: number;
  /** Compras dentro de la ventana: now - at < windowDays * DAY_MS. */
  readonly purchasesInWindow: number;
  readonly spendInWindowArs: number;
  /** Días enteros desde la última compra: floor((now - at) / DAY_MS). null sin compras. */
  readonly recencyDays: number | null;
  /** Días enteros desde el último evento del cliente, del tipo que sea: floor((now - at) / DAY_MS). 0 sin eventos. */
  readonly inactiveDays: number;
  /** Solo categorías con compras, por amountArs descendente; empates en el orden de CATEGORIES. */
  readonly preferences: readonly CategoryPreference[];
  readonly topCategory: Category | null;
  readonly deepestStage: FunnelStage | null;
};

export type SegmentSummary = {
  readonly segment: Segment;
  readonly customers: number;
  /** customers / total de perfiles, entre 0 y 1; 0 si no hay perfiles. */
  readonly share: number;
  readonly spendInWindowArs: number;
};

/**
 * Perfil de UN cliente a partir de sus eventos (en orden de seq) y del momento actual.
 * `name` sale de su CustomerRegistered ('' si no hay). `deepestStage` es funnel.deepestStage.
 * Segmento: la primera regla que se cumple, en este orden:
 * 1. vip        purchasesInWindow >= vipMinPurchases  O  spendInWindowArs >= vipMinSpendArs
 * 2. habitue    purchasesInWindow >= habitueMinPurchases
 * 3. ocasional  purchasesInWindow >= 1
 * 4. dormido    sin actividad dentro de la ventana: now - (at de su evento más reciente) >= windowDays * DAY_MS
 * 5. explorador aceptó alguna misión (MissionAccepted) o compró alguna vez
 * 6. nuevo      el resto
 * "Evento más reciente" es el de mayor `at`, sea del tipo que sea.
 */
export function profileCustomer(customerId: string, customerEvents: readonly DomainEvent[], now: number): CustomerProfile {
  const purchases = customerEvents.filter((event): event is PurchaseMade => event.type === 'PurchaseMade');
  const lifetimeArs = totalOf(purchases);
  const inWindow = purchases.filter((purchase) => now - purchase.at < SEGMENT_RULES.windowDays * DAY_MS);
  const spendInWindowArs = totalOf(inWindow);
  const lastAt = purchases.reduce((max, purchase) => Math.max(max, purchase.at), Number.NEGATIVE_INFINITY);
  const preferences = preferencesOf(purchases, lifetimeArs);
  const explored = customerEvents.some((event) => event.type === 'MissionAccepted' || event.type === 'PurchaseMade');
  const lastEventAt = customerEvents.reduce((max, event) => Math.max(max, event.at), Number.NEGATIVE_INFINITY);
  const sinceLastEventMs = customerEvents.length === 0 ? 0 : now - lastEventAt;
  return {
    customerId,
    name: customerName(customerEvents) ?? '',
    segment: classify(inWindow.length, spendInWindowArs, customerEvents.length > 0 && sinceLastEventMs >= SEGMENT_RULES.windowDays * DAY_MS, explored),
    purchases: purchases.length,
    lifetimeArs,
    purchasesInWindow: inWindow.length,
    spendInWindowArs,
    recencyDays: purchases.length === 0 ? null : Math.floor((now - lastAt) / DAY_MS),
    inactiveDays: Math.floor(sinceLastEventMs / DAY_MS),
    preferences,
    topCategory: preferences[0]?.category ?? null,
    deepestStage: deepestStage(customerEvents),
  };
}

function totalOf(purchases: readonly PurchaseMade[]): number {
  return purchases.reduce((total, purchase) => total + purchase.amountArs, 0);
}

function preferencesOf(purchases: readonly PurchaseMade[], lifetimeArs: number): CategoryPreference[] {
  const rows: CategoryPreference[] = [];
  for (const category of CATEGORIES) {
    const own = purchases.filter((purchase) => purchase.category === category);
    if (own.length === 0) continue;
    const amountArs = totalOf(own);
    rows.push({ category, amountArs, share: lifetimeArs === 0 ? 0 : amountArs / lifetimeArs });
  }
  return rows.sort((a, b) => b.amountArs - a.amountArs);
}

function classify(inWindow: number, spendInWindowArs: number, inactive: boolean, explored: boolean): Segment {
  if (inWindow >= SEGMENT_RULES.vipMinPurchases || spendInWindowArs >= SEGMENT_RULES.vipMinSpendArs) return 'vip';
  if (inWindow >= SEGMENT_RULES.habitueMinPurchases) return 'habitue';
  if (inWindow >= 1) return 'ocasional';
  if (inactive) return 'dormido';
  return explored ? 'explorador' : 'nuevo';
}

/**
 * Perfil de cada cliente registrado (con CustomerRegistered) a partir de los eventos de TODOS los clientes.
 * Orden: lifetimeArs descendente; empates por customerId ascendente.
 */
export function profileAll(events: readonly DomainEvent[], now: number): CustomerProfile[] {
  const byCustomer = new Map<string, DomainEvent[]>();
  for (const event of events) {
    const list = byCustomer.get(event.customerId);
    if (list) list.push(event);
    else byCustomer.set(event.customerId, [event]);
  }
  const profiles: CustomerProfile[] = [];
  for (const [customerId, customerEvents] of byCustomer) {
    if (customerName(customerEvents) === null) continue;
    profiles.push(profileCustomer(customerId, customerEvents, now));
  }
  return profiles.sort((a, b) => b.lifetimeArs - a.lifetimeArs || (a.customerId < b.customerId ? -1 : a.customerId > b.customerId ? 1 : 0));
}

/** Una entrada por segmento, en el orden de SEGMENTS, incluidos los que quedan en 0. */
export function summarizeSegments(profiles: readonly CustomerProfile[]): SegmentSummary[] {
  return SEGMENTS.map((segment) => {
    const own = profiles.filter((profile) => profile.segment === segment);
    return {
      segment,
      customers: own.length,
      share: profiles.length === 0 ? 0 : own.length / profiles.length,
      spendInWindowArs: own.reduce((total, profile) => total + profile.spendInWindowArs, 0),
    };
  });
}

/**
 * Ordena misiones según las preferencias del cliente: primero las de categorías con mayor `share`.
 * Orden estable: las misiones de una misma categoría, y las de categorías sin compras, conservan el
 * orden en que llegaron; las de categorías sin compras van al final. No modifica el array recibido.
 */
export function rankMissions(missions: readonly Mission[], profile: CustomerProfile): Mission[] {
  const shareOf = (category: Category): number => profile.preferences.find((preference) => preference.category === category)?.share ?? 0;
  return [...missions].sort((a, b) => shareOf(b.category) - shareOf(a.category));
}
