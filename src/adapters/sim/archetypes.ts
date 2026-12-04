import { DAY_MS, SEGMENT_RULES } from '../../domain/segments.ts';
import type { Actor } from './actor.ts';
import { TIME, REGULAR_BUDGET, acceptMission, availableMissions, buyLoose, cashIn, playMission, playOneMission, viewSomeMissions } from './play.ts';
import type { Rng } from './rng.ts';

/**
 * Tipos de recorrido. Cada uno se queda en una etapa del embudo o cae en un segmento distinto.
 * - registered: solo se registra.               - viewer: mira misiones.
 * - undecided: acepta y a veces abandona.       - walker: acepta y llega al primer objetivo, nada más.
 * - occasional / regular / vip: compran 1, 2 o 3, y 4 a 6 veces en los últimos días.
 * - lapsed: compró hace más de un mes y no volvió (segmento dormido).
 */
export const ARCHETYPES = ['registered', 'viewer', 'undecided', 'walker', 'occasional', 'regular', 'vip', 'lapsed'] as const;
export type Archetype = (typeof ARCHETYPES)[number];

export const ARCHETYPE_WEIGHTS: Readonly<Record<Archetype, number>> = {
  registered: 10,
  viewer: 10,
  undecided: 10,
  walker: 12,
  occasional: 18,
  regular: 16,
  vip: 8,
  lapsed: 16,
};

/** Ventana de tiempo de una corrida. `horizonMs` deja una hora libre antes del final. */
export type Span = { readonly startMs: number; readonly endMs: number; readonly horizonMs: number };

/** Margen para que una compra caiga con seguridad dentro (o fuera) de la ventana de los segmentos. */
const MARGIN_DAYS = 1;
const RECENT_FROM_DAYS = SEGMENT_RULES.windowDays - MARGIN_DAYS;
const OLD_BEFORE_DAYS = SEGMENT_RULES.windowDays + MARGIN_DAYS;

/** Un recorrido dormido necesita una compra de hace más de ventana + margen: hace falta historia suficiente. */
export const canLapse = (days: number): boolean => days > OLD_BEFORE_DAYS + 1;

/** Reparte N clientes entre los tipos según sus pesos (restos mayores) y los mezcla. */
export function assignArchetypes(count: number, days: number, rng: Rng): Archetype[] {
  const weights = ARCHETYPES.map((name) => [name, name === 'lapsed' && !canLapse(days) ? 0 : ARCHETYPE_WEIGHTS[name]] as const);
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  const shares = weights.map(([name, weight]) => ({ name, exact: (count * weight) / total, whole: Math.floor((count * weight) / total) }));
  const assigned = shares.reduce((sum, share) => sum + share.whole, 0);
  const byRemainder = [...shares].sort((a, b) => b.exact - b.whole - (a.exact - a.whole));
  for (let i = 0; i < count - assigned; i++) (byRemainder[i] as { whole: number }).whole += 1;
  return rng.shuffle(shares.flatMap((share) => Array.from({ length: share.whole }, () => share.name)));
}

/** n horas de visita repartidas en [from, to): una por tramo, en el primer 60% para dejar lugar a jugar. */
function visitTimes(rng: Rng, count: number, from: number, to: number): number[] {
  const slot = (to - from) / count;
  return Array.from({ length: count }, (_, i) => Math.floor(from + i * slot + rng.float() * 0.6 * slot));
}

async function registerNew(actor: Actor): Promise<void> {
  const { rng } = actor;
  const first = rng.pick(['Lucía', 'Mateo', 'Sofía', 'Joaquín', 'Valentina', 'Tomás', 'Camila', 'Bruno', 'Julieta', 'Nicolás', 'Martina', 'Franco']);
  const last = rng.pick(['Gómez', 'Pérez', 'Videla', 'Sosa', 'Ruiz', 'Torres', 'Funes', 'Molina', 'Aguirre', 'Ortiz', 'Quiroga', 'Luna']);
  await actor.exec({ type: 'registerCustomer', name: `${first} ${last}` });
}

/** Recorrido de un cliente que no compra: se queda en alguna etapa del embudo. */
async function browser(actor: Actor, kind: 'registered' | 'viewer' | 'undecided' | 'walker', registerAt: number): Promise<void> {
  const { rng } = actor;
  await actor.sleepUntil(registerAt);
  await registerNew(actor);
  if (actor.customerId === '' || kind === 'registered') return;
  await viewSomeMissions(actor, rng.int(1, 3));
  if (kind === 'viewer') return;
  if (kind === 'undecided') {
    const mission = availableMissions(actor, {})[0];
    if (mission === undefined || !(await acceptMission(actor, mission))) return;
    await actor.sleep(rng.int(30, 180) * TIME.MINUTE);
    if (rng.chance(0.7)) await actor.exec({ type: 'abandonMission', customerId: actor.customerId });
    return;
  }
  const mission = availableMissions(actor, { startsWithArrive: true })[0];
  if (mission === undefined || !(await acceptMission(actor, mission))) return;
  await playMission(actor, mission, 1);
  if (rng.chance(0.4)) await actor.exec({ type: 'abandonMission', customerId: actor.customerId });
}

/** Recorrido de un cliente que compra: primera visita con una misión, y después compras sueltas. */
async function buyer(actor: Actor, kind: 'occasional' | 'regular' | 'vip' | 'lapsed', span: Span): Promise<void> {
  const { rng } = actor;
  const purchases = kind === 'occasional' ? 1 : kind === 'regular' ? rng.int(2, 3) : kind === 'vip' ? rng.int(4, 6) : rng.int(1, 3);
  const from = kind === 'lapsed' ? span.startMs : Math.max(span.startMs, span.endMs - RECENT_FROM_DAYS * DAY_MS);
  const to = kind === 'lapsed' ? span.endMs - OLD_BEFORE_DAYS * DAY_MS : span.horizonMs;
  const visits = visitTimes(rng, purchases, from, to);
  const registerAt = Math.max(span.startMs, (visits[0] ?? from) - rng.int(0, 3 * 24) * TIME.HOUR);
  await actor.sleepUntil(registerAt);
  await registerNew(actor);
  if (actor.customerId === '') return;
  await viewSomeMissions(actor, rng.int(1, 2));
  const budget = kind === 'occasional' || kind === 'regular' ? REGULAR_BUDGET : null;
  for (const [index, visit] of visits.entries()) {
    await actor.sleepUntil(visit);
    if (index === 0 || (kind === 'vip' && index === 1)) await playOneMission(actor);
    if (actor.bought <= index) await buyLoose(actor, budget, kind !== 'regular');
  }
  if (rng.chance(0.55)) await cashIn(actor);
}

export function runJourney(actor: Actor, kind: Archetype, span: Span): Promise<void> {
  if (kind === 'occasional' || kind === 'regular' || kind === 'vip' || kind === 'lapsed') return buyer(actor, kind, span);
  const registerAt = span.startMs + Math.floor(actor.rng.float() * (span.horizonMs - 3 * TIME.HOUR - span.startMs));
  return browser(actor, kind, registerAt);
}
