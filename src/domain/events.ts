import type { Category, ObjectiveKind } from './catalog.ts';

/**
 * Eventos de dominio: hechos ya ocurridos, inmutables. El log de eventos es la única fuente de verdad;
 * wallet, progreso de misiones, butacas ocupadas, embudo y segmentos se calculan plegando eventos.
 *
 * - `at` es el momento de negocio en epoch ms (UTC). Lo fija quien decide, a partir de DecisionContext.now.
 * - Cada evento lleva lo que las métricas necesitan (por ejemplo `category`), para que los pliegues
 *   no dependan del catálogo.
 * - Un evento publicado no se modifica: si cambia una regla, se agrega un tipo o un campo nuevo.
 */
type Base = { readonly customerId: string; readonly at: number };

export type CustomerRegistered = Base & { readonly type: 'CustomerRegistered'; readonly name: string };

export type MissionViewed = Base & { readonly type: 'MissionViewed'; readonly missionId: string; readonly category: Category };

export type MissionAccepted = Base & { readonly type: 'MissionAccepted'; readonly missionId: string; readonly category: Category };

export type MissionAbandoned = Base & { readonly type: 'MissionAbandoned'; readonly missionId: string; readonly category: Category };

export type WaitStarted = Base & { readonly type: 'WaitStarted'; readonly missionId: string; readonly objectiveIndex: number };

export type WaitInterrupted = Base & { readonly type: 'WaitInterrupted'; readonly missionId: string; readonly objectiveIndex: number };

export type ObjectiveCompleted = Base & {
  readonly type: 'ObjectiveCompleted';
  readonly missionId: string;
  readonly category: Category;
  readonly objectiveIndex: number;
  readonly kind: ObjectiveKind;
};

export type MissionCompleted = Base & {
  readonly type: 'MissionCompleted';
  readonly missionId: string;
  readonly category: Category;
  readonly xp: number;
  readonly points: number;
};

/** Consumo. `pointsEarned` queda fijado al momento de la compra: cambiar la regla no reescribe saldos. */
export type PurchaseMade = Base & {
  readonly type: 'PurchaseMade';
  readonly venueId: string;
  readonly category: Category;
  readonly itemId: string;
  readonly amountArs: number;
  readonly pointsEarned: number;
};

/** Ocupación de butacas. El consumo asociado va en un PurchaseMade aparte, emitido en la misma decisión. */
export type SeatsReserved = Base & {
  readonly type: 'SeatsReserved';
  readonly sessionId: string;
  readonly venueId: string;
  readonly seatIds: readonly string[];
};

/** `costPoints` es 0 cuando el beneficio viene de una misión. */
export type BenefitGranted = Base & {
  readonly type: 'BenefitGranted';
  readonly grantId: string;
  readonly benefitId: string;
  readonly category: Category;
  readonly source: 'mission' | 'claim';
  readonly costPoints: number;
};

export type BenefitRedeemed = Base & {
  readonly type: 'BenefitRedeemed';
  readonly grantId: string;
  readonly benefitId: string;
  readonly category: Category;
};

export type DomainEvent =
  | CustomerRegistered
  | MissionViewed
  | MissionAccepted
  | MissionAbandoned
  | WaitStarted
  | WaitInterrupted
  | ObjectiveCompleted
  | MissionCompleted
  | PurchaseMade
  | SeatsReserved
  | BenefitGranted
  | BenefitRedeemed;

export type EventType = DomainEvent['type'];

/** Evento ya guardado. `seq` lo asigna el store: empieza en 1, crece de a 1 y define el orden de verdad. */
export type StoredEvent = DomainEvent & { readonly seq: number };

/**
 * Lo impuro que una decisión necesita, ya resuelto por la capa application:
 * quién decide, cuándo, y un id nuevo por si la decisión crea algo identificable.
 */
export type DecisionContext = {
  readonly customerId: string;
  readonly now: number;
  readonly newId: string;
};
