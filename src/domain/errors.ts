/**
 * Errores de negocio. Viajan como valores dentro de un Result.
 * Los `*_not_found` los produce la capa application al resolver ids contra el catálogo o el log;
 * el resto, las funciones de decisión del dominio.
 */
export type DomainErrorCode =
  | 'invalid_name'
  | 'customer_not_found'
  | 'mission_not_found'
  | 'item_not_found'
  | 'session_not_found'
  | 'benefit_not_found'
  | 'grant_not_found'
  | 'mission_locked'
  | 'mission_already_active'
  | 'mission_already_completed'
  | 'no_active_mission'
  | 'insufficient_points'
  | 'benefit_not_claimable'
  | 'grant_already_redeemed'
  | 'invalid_seat_selection'
  | 'seat_unknown'
  | 'seat_taken';

export type DomainError = { readonly code: DomainErrorCode; readonly message: string };

export const domainError = (code: DomainErrorCode, message: string): DomainError => ({ code, message });
