import type { Catalog, GeoPoint, SeatSession } from '../domain/catalog.ts';
import type { DomainError } from '../domain/errors.ts';
import type { StoredEvent } from '../domain/events.ts';
import type { FunnelFilter, FunnelReport } from '../domain/funnel.ts';
import type { MissionsState } from '../domain/missions.ts';
import type { Result } from '../domain/result.ts';
import type { SeatDef } from '../domain/seating.ts';
import type { CustomerProfile, SegmentSummary } from '../domain/segments.ts';
import type { SEGMENT_RULES } from '../domain/segments.ts';
import type { LevelInfo, Wallet } from '../domain/wallet.ts';
import type { Clock, EventStore, IdGenerator } from './ports.ts';

/**
 * Puerto manejador (driving): todo lo que el mundo exterior puede pedirle al sistema.
 * Lo implementa create-app.ts; lo consumen los adapters de entrada (HTTP, simulador).
 */

/** Lo que recibe `createApp(deps: AppDeps): App`, exportada por src/application/create-app.ts. */
export type AppDeps = {
  readonly catalog: Catalog;
  readonly store: EventStore;
  readonly clock: Clock;
  readonly ids: IdGenerator;
};

/** Intenciones del cliente. Cada una es una decisión atómica sobre el log de eventos. */
export type Command =
  | { readonly type: 'registerCustomer'; readonly name: string }
  | { readonly type: 'viewMission'; readonly customerId: string; readonly missionId: string }
  | { readonly type: 'acceptMission'; readonly customerId: string; readonly missionId: string }
  | { readonly type: 'abandonMission'; readonly customerId: string }
  | { readonly type: 'reportPosition'; readonly customerId: string; readonly position: GeoPoint }
  | { readonly type: 'purchaseItem'; readonly customerId: string; readonly itemId: string }
  | { readonly type: 'reserveSeats'; readonly customerId: string; readonly sessionId: string; readonly seatIds: readonly string[] }
  | { readonly type: 'claimBenefit'; readonly customerId: string; readonly benefitId: string }
  | { readonly type: 'redeemBenefit'; readonly customerId: string; readonly grantId: string };

export type CommandType = Command['type'];

export const COMMAND_TYPES = [
  'registerCustomer',
  'viewMission',
  'acceptMission',
  'abandonMission',
  'reportPosition',
  'purchaseItem',
  'reserveSeats',
  'claimBenefit',
  'redeemBenefit',
] as const satisfies readonly CommandType[];

/** Todo lo que el front necesita para dibujar a un jugador. Se arma plegando sus eventos. */
export type PlayerView = {
  readonly customerId: string;
  readonly name: string;
  /** Hora del servidor (epoch ms) con la que se armó la vista; sirve para la cuenta regresiva de las esperas. */
  readonly now: number;
  readonly wallet: Wallet;
  readonly level: LevelInfo;
  readonly missions: MissionsState;
  /** Ids de las misiones no completadas, ordenadas con segments.rankMissions según el perfil del cliente. */
  readonly recommendedMissionIds: readonly string[];
  /** Ids de las misiones no completadas que el cliente todavía no puede aceptar: mission.minLevel > level.level. */
  readonly lockedMissionIds: readonly string[];
  readonly profile: CustomerProfile;
};

export type CommandOutcome = {
  readonly customerId: string;
  /** Eventos que produjo el comando, ya guardados. Puede venir vacío (por ejemplo, una posición que no cambia nada). */
  readonly events: readonly StoredEvent[];
  /** Vista del jugador después del comando. */
  readonly player: PlayerView;
};

export type SeatInfo = SeatDef & { readonly taken: boolean };

export type SeatView = {
  readonly session: SeatSession;
  /** seating.MAX_SEATS_PER_RESERVATION: cuántas butacas admite una reserva. */
  readonly maxSeats: number;
  /** Todas las butacas en el orden de seating.listSeats, con su ocupación. */
  readonly seats: readonly SeatInfo[];
};

export type SegmentsReport = {
  readonly generatedAt: number;
  readonly rules: typeof SEGMENT_RULES;
  readonly summary: readonly SegmentSummary[];
  readonly customers: readonly CustomerProfile[];
};

/**
 * Semántica de execute, igual para todos los comandos:
 * 1. Toma UNA hora del reloj y UN id nuevo, y con ellos arma el DecisionContext. Lo que sigue (pasos 2 a 5)
 *    ocurre dentro de EventStore.transact, sobre los eventos que el store entrega.
 * 2. `registerCustomer` usa el id nuevo como customerId. En los demás, el cliente tiene que existir
 *    (tener CustomerRegistered en el log) o el resultado es `customer_not_found`.
 * 3. Resuelve ids contra el catálogo (`mission_not_found`, `item_not_found`, `session_not_found`,
 *    `benefit_not_found`) y llama a la función de decisión del dominio que corresponde:
 *      viewMission → missions.viewMission          acceptMission → missions.acceptMission (level = levelForXp(wallet.xp).level)
 *      abandonMission → missions.abandonMission    reportPosition → missions.advanceMission con disparador 'position'
 *      purchaseItem → purchases.purchaseItem       reserveSeats → seating.reserveSeats
 *      claimBenefit → wallet.claimBenefit          redeemBenefit → wallet.redeemBenefit
 *    `reportPosition` sin misión activa no es un error: devuelve un resultado con `events` vacío.
 * 4. Si hay misión activa, después de `purchaseItem` agrega los eventos de missions.advanceMission con
 *    disparador 'purchase', y después de `reserveSeats`, con disparador 'seats' (seatCount = butacas reservadas).
 * 5. Devuelve al store todos los eventos del comando juntos. Leer, decidir y guardar es una sola operación
 *    atómica: dos comandos nunca deciden sobre el mismo estado, así que no hay reintentos ni conflictos.
 * 6. Devuelve los eventos guardados y la vista del jugador ya actualizada.
 * Las posiciones no se guardan: solo queda registro de los objetivos y esperas que una posición dispara.
 *
 * Lo que tiene que hacer quien maneja la app (el front y el simulador):
 * - Mientras haya misión activa, mandar `reportPosition` cada 3 segundos o menos, se mueva o no el jugador.
 *   Las esperas solo avanzan cuando llega una posición: la primera dentro del radio las arranca y una
 *   posterior, ya cumplido el tiempo, las termina.
 *   Si esa posición llega más de missions.WAIT_GRACE_MS después de cumplido el tiempo, la espera vuelve a empezar.
 * - Mandar `viewMission` cada vez que el jugador abre el detalle de una misión. Alimenta la etapa
 *   'descubrimiento' del embudo.
 */
export interface App {
  execute(command: Command): Promise<Result<CommandOutcome, DomainError>>;
  catalog(): Promise<Catalog>;
  /** `customer_not_found` si el id no está registrado. */
  player(customerId: string): Promise<Result<PlayerView, DomainError>>;
  /** `session_not_found` si la sesión no está en el catálogo. */
  seats(sessionId: string): Promise<Result<SeatView, DomainError>>;
  funnel(filter: FunnelFilter): Promise<FunnelReport>;
  segments(): Promise<SegmentsReport>;
}
