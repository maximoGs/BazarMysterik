import { CATEGORIES } from './catalog.ts';
import type { Category } from './catalog.ts';
import type { DomainEvent, PurchaseMade } from './events.ts';

/**
 * Embudo de consumo: las etapas que recorre un cliente desde que se registra hasta que consume.
 * El orden del array es el orden del embudo.
 */
export const FUNNEL_STAGES = ['registro', 'descubrimiento', 'intencion', 'visita', 'consumo'] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

export type FunnelFilter = {
  /** Incluye eventos con at >= fromMs. */
  readonly fromMs?: number;
  /** Incluye eventos con at < toMs. */
  readonly toMs?: number;
  readonly category?: Category;
};

export type FunnelStep = {
  readonly stage: FunnelStage;
  /** Clientes distintos que llegaron a esta etapa. */
  readonly customers: number;
  /** customers / customers de la etapa anterior, entre 0 y 1. null en la primera etapa o si la anterior es 0. */
  readonly conversionFromPrev: number | null;
  /** customers / customers de la primera etapa, entre 0 y 1. null si la primera etapa es 0. */
  readonly conversionFromTop: number | null;
};

export type CategoryConsumption = {
  readonly category: Category;
  readonly purchases: number;
  readonly revenueArs: number;
};

/** Uso de los beneficios, fuera del embudo: un beneficio se puede canjear antes o después de consumir. */
export type RedemptionStats = {
  /** Cantidad de BenefitGranted que pasan el filtro. */
  readonly granted: number;
  /** Cantidad de BenefitRedeemed que pasan el filtro. */
  readonly redeemed: number;
  /** Clientes distintos con al menos un BenefitRedeemed que pasa el filtro. */
  readonly redeemers: number;
};

export type FunnelReport = {
  /** Una entrada por etapa, en el orden de FUNNEL_STAGES. */
  readonly steps: readonly FunnelStep[];
  readonly purchases: number;
  readonly revenueArs: number;
  /** Math.round(revenueArs / purchases); null sin compras. */
  readonly avgTicketArs: number | null;
  /** Solo categorías con al menos una compra, por revenueArs descendente; empates en el orden de CATEGORIES. */
  readonly byCategory: readonly CategoryConsumption[];
  readonly redemption: RedemptionStats;
};

/**
 * Etapa del embudo que un evento evidencia, o null si no evidencia ninguna.
 * - CustomerRegistered                    → 'registro'
 * - MissionViewed                         → 'descubrimiento'
 * - MissionAccepted                       → 'intencion'
 * - ObjectiveCompleted con kind 'arrive'  → 'visita'
 * - PurchaseMade                          → 'consumo'
 */
export function stageOf(event: DomainEvent): FunnelStage | null {
  switch (event.type) {
    case 'CustomerRegistered':
      return 'registro';
    case 'MissionViewed':
      return 'descubrimiento';
    case 'MissionAccepted':
      return 'intencion';
    case 'ObjectiveCompleted':
      return event.kind === 'arrive' ? 'visita' : null;
    case 'PurchaseMade':
      return 'consumo';
    default:
      return null;
  }
}

/**
 * Etapa más avanzada de la que hay evidencia entre los eventos de UN cliente (sin importar el orden).
 * null si entre ellos no hay un CustomerRegistered: no es un cliente registrado.
 * Llegar a una etapa implica haber pasado por las anteriores: quien compró sin aceptar una misión
 * igual descubrió, tuvo intención y visitó.
 */
export function deepestStage(customerEvents: readonly DomainEvent[]): FunnelStage | null {
  if (!customerEvents.some((event) => event.type === 'CustomerRegistered')) return null;
  let deepest = 0;
  for (const event of customerEvents) {
    const stage = stageOf(event);
    if (stage !== null) deepest = Math.max(deepest, FUNNEL_STAGES.indexOf(stage));
  }
  return FUNNEL_STAGES[deepest] ?? null;
}

function passesFilter(event: DomainEvent, filter: FunnelFilter): boolean {
  if (filter.category !== undefined && 'category' in event && event.category !== filter.category) return false;
  if (filter.toMs !== undefined && event.at >= filter.toMs) return false;
  if (event.type === 'CustomerRegistered') return true;
  return filter.fromMs === undefined || event.at >= filter.fromMs;
}

function consumptionByCategory(purchases: readonly PurchaseMade[]): CategoryConsumption[] {
  const rows: CategoryConsumption[] = [];
  for (const category of CATEGORIES) {
    const own = purchases.filter((purchase) => purchase.category === category);
    if (own.length === 0) continue;
    rows.push({ category, purchases: own.length, revenueArs: own.reduce((sum, purchase) => sum + purchase.amountArs, 0) });
  }
  return rows.sort((a, b) => b.revenueArs - a.revenueArs);
}

/**
 * Embudo, consumo y canjes sobre los eventos de TODOS los clientes.
 *
 * Qué eventos pasan el filtro:
 * - `category` se aplica a los eventos que llevan campo `category`; los que no lo llevan pasan siempre.
 * - La ventana (fromMs incluido, toMs excluido) se aplica a todos los eventos, con una excepción:
 *   a CustomerRegistered solo se le aplica toMs. Así el embudo mide, sobre los clientes registrados
 *   hasta el fin de la ventana, hasta dónde llegaron dentro de ella.
 *
 * Cada cliente cuenta en su etapa más avanzada (deepestStage sobre sus eventos que pasan el filtro) y en
 * todas las anteriores. Por eso `customers` nunca crece de una etapa a la siguiente, la primera etapa son
 * todos los clientes registrados hasta toMs, y la última son exactamente los clientes distintos con al
 * menos una compra que pasa el filtro.
 * purchases, revenueArs, avgTicketArs, byCategory y redemption se calculan sobre los eventos que pasan
 * el filtro, sean de quien sean.
 */
export function computeFunnel(events: readonly DomainEvent[], filter: FunnelFilter): FunnelReport {
  const byCustomer = new Map<string, DomainEvent[]>();
  const purchases: PurchaseMade[] = [];
  let granted = 0;
  let redeemed = 0;
  const redeemers = new Set<string>();
  for (const event of events) {
    if (!passesFilter(event, filter)) continue;
    const list = byCustomer.get(event.customerId);
    if (list) list.push(event);
    else byCustomer.set(event.customerId, [event]);
    if (event.type === 'PurchaseMade') purchases.push(event);
    else if (event.type === 'BenefitGranted') granted++;
    else if (event.type === 'BenefitRedeemed') {
      redeemed++;
      redeemers.add(event.customerId);
    }
  }
  const reached = FUNNEL_STAGES.map(() => 0);
  for (const customerEvents of byCustomer.values()) {
    const deepest = deepestStage(customerEvents);
    if (deepest === null) continue;
    for (let i = 0; i <= FUNNEL_STAGES.indexOf(deepest); i++) reached[i] = (reached[i] ?? 0) + 1;
  }
  const top = reached[0] ?? 0;
  const steps = FUNNEL_STAGES.map((stage, i): FunnelStep => {
    const customers = reached[i] ?? 0;
    const prev = i === 0 ? 0 : (reached[i - 1] ?? 0);
    return {
      stage,
      customers,
      conversionFromPrev: i === 0 || prev === 0 ? null : customers / prev,
      conversionFromTop: top === 0 ? null : customers / top,
    };
  });
  const revenueArs = purchases.reduce((sum, purchase) => sum + purchase.amountArs, 0);
  return {
    steps,
    purchases: purchases.length,
    revenueArs,
    avgTicketArs: purchases.length === 0 ? null : Math.round(revenueArs / purchases.length),
    byCategory: consumptionByCategory(purchases),
    redemption: { granted, redeemed, redeemers: redeemers.size },
  };
}
