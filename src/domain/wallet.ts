import type { Benefit, Category } from './catalog.ts';
import { domainError } from './errors.ts';
import type { DomainError } from './errors.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { err, ok } from './result.ts';
import type { Result } from './result.ts';

/** Un beneficio concreto en la wallet de un cliente. Se canjea una sola vez. */
export type Grant = {
  readonly grantId: string;
  readonly benefitId: string;
  readonly category: Category;
  readonly source: 'mission' | 'claim';
  readonly grantedAt: number;
  readonly redeemedAt: number | null;
};

/** Wallet de UN cliente. Invariante: points nunca es negativo. */
export type Wallet = {
  readonly points: number;
  readonly xp: number;
  /** En el orden en que se otorgaron. */
  readonly grants: readonly Grant[];
};

export const EMPTY_WALLET: Wallet = { points: 0, xp: 0, grants: [] };

export type LevelInfo = {
  readonly level: number;
  readonly title: string;
  /** XP total con la que se alcanza el nivel siguiente; null en el nivel máximo. */
  readonly nextLevelXp: number | null;
};

/** Tabla de niveles, ordenada por minXp ascendente. */
export const LEVELS = [
  { level: 1, title: 'Turista', minXp: 0 },
  { level: 2, title: 'Vecino', minXp: 100 },
  { level: 3, title: 'Habitué', minXp: 200 },
  { level: 4, title: 'Capo', minXp: 400 },
  { level: 5, title: 'Leyenda', minXp: 800 },
] as const;

/** Nivel que corresponde a una cantidad de XP: el más alto cuyo minXp sea <= xp. XP negativa cuenta como 0. */
export function levelForXp(xp: number): LevelInfo {
  const effective = xp > 0 ? xp : 0;
  let index = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if ((LEVELS[i] as (typeof LEVELS)[number]).minXp <= effective) index = i;
  }
  const current = LEVELS[index] as (typeof LEVELS)[number];
  const next = LEVELS[index + 1];
  return { level: current.level, title: current.title, nextLevelXp: next ? next.minXp : null };
}

/**
 * Pliega los eventos de UN cliente (en orden de seq) en su wallet.
 * - MissionCompleted → points += event.points, xp += event.xp
 * - PurchaseMade     → points += event.pointsEarned
 * - BenefitGranted   → points -= event.costPoints, grants += grant nuevo (redeemedAt null, grantedAt = event.at)
 * - BenefitRedeemed  → el grant con ese grantId pasa a redeemedAt = event.at
 * El resto de los eventos no cambia la wallet.
 */
export function foldWallet(customerEvents: readonly DomainEvent[]): Wallet {
  let points = 0;
  let xp = 0;
  let grants: Grant[] = [];
  for (const event of customerEvents) {
    switch (event.type) {
      case 'MissionCompleted':
        points += event.points;
        xp += event.xp;
        break;
      case 'PurchaseMade':
        points += event.pointsEarned;
        break;
      case 'BenefitGranted':
        points -= event.costPoints;
        grants = [
          ...grants,
          {
            grantId: event.grantId,
            benefitId: event.benefitId,
            category: event.category,
            source: event.source,
            grantedAt: event.at,
            redeemedAt: null,
          },
        ];
        break;
      case 'BenefitRedeemed':
        grants = grants.map((grant) => (grant.grantId === event.grantId ? { ...grant, redeemedAt: event.at } : grant));
        break;
      default:
        break;
    }
  }
  return { points, xp, grants };
}

/**
 * Reclamar un beneficio del catálogo pagando con puntos.
 * Reglas, en este orden:
 * 1. benefit.costPoints es null → `benefit_not_claimable`
 * 2. wallet.points < benefit.costPoints → `insufficient_points`
 * Éxito: [BenefitGranted { grantId: ctx.newId, benefitId, category: benefit.category, source: 'claim', costPoints }].
 * Se puede reclamar el mismo beneficio más de una vez: cada reclamo es un grant distinto.
 */
export function claimBenefit(wallet: Wallet, benefit: Benefit, ctx: DecisionContext): Result<DomainEvent[], DomainError> {
  if (benefit.costPoints === null) {
    return err(domainError('benefit_not_claimable', 'Este beneficio solo se obtiene completando una misión.'));
  }
  if (wallet.points < benefit.costPoints) {
    return err(domainError('insufficient_points', 'No te alcanzan los puntos para reclamar este beneficio.'));
  }
  return ok([
    {
      type: 'BenefitGranted',
      customerId: ctx.customerId,
      at: ctx.now,
      grantId: ctx.newId,
      benefitId: benefit.id,
      category: benefit.category,
      source: 'claim',
      costPoints: benefit.costPoints,
    },
  ]);
}

/**
 * Canjear (usar) un beneficio que ya está en la wallet.
 * Reglas, en este orden:
 * 1. no hay grant con ese grantId → `grant_not_found`
 * 2. el grant ya tiene redeemedAt → `grant_already_redeemed`
 * Éxito: [BenefitRedeemed { grantId, benefitId, category }] con los datos del grant.
 */
export function redeemBenefit(wallet: Wallet, grantId: string, ctx: DecisionContext): Result<DomainEvent[], DomainError> {
  const grant = wallet.grants.find((g) => g.grantId === grantId);
  if (!grant) return err(domainError('grant_not_found', 'No encontramos ese beneficio en tu wallet.'));
  if (grant.redeemedAt !== null) return err(domainError('grant_already_redeemed', 'Ese beneficio ya fue canjeado.'));
  return ok([
    {
      type: 'BenefitRedeemed',
      customerId: ctx.customerId,
      at: ctx.now,
      grantId: grant.grantId,
      benefitId: grant.benefitId,
      category: grant.category,
    },
  ]);
}
