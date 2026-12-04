import type { DomainEvent, StoredEvent } from '../domain/events.ts';
import type { Result } from '../domain/result.ts';

/**
 * Puertos manejados (driven): lo que la aplicación necesita del mundo exterior.
 * Cada puerto tiene al menos un adapter en src/adapters.
 */

/**
 * Log de eventos de solo agregado. Es el único puerto de persistencia.
 * Puede haber más de un proceso sobre el mismo log (el servidor y el simulador), así que un adapter:
 * - no guarda copias: cada lectura devuelve lo que hay guardado en ese momento, lo haya escrito quien sea;
 * - si el almacenamiento está ocupado, espera su turno sin trabar el proceso; si la espera supera un tope, lanza una excepción.
 */
export interface EventStore {
  /** Todos los eventos guardados, por seq ascendente. */
  readAll(): Promise<StoredEvent[]>;

  /**
   * Lee, decide y guarda como una sola operación atómica: mientras dura, ningún otro escritor, de este
   * proceso o de otro, puede agregar eventos.
   * 1. Lee todos los eventos guardados, por seq ascendente, y se los pasa a `decide`.
   * 2. Si `decide` devuelve un error, no escribe nada y devuelve ese error.
   * 3. Si devuelve eventos, los agrega al final, todos o ninguno, con seq consecutivos a partir del último
   *    seq guardado + 1 (1 con el log vacío), y los devuelve ya guardados. Con una lista vacía no escribe
   *    nada y devuelve [].
   * `decide` tiene que ser pura y sincrónica: decide solo con los eventos que recibe, y un adapter puede
   * llamarla más de una vez. Si lanza una excepción, no queda nada escrito y la excepción se propaga.
   */
  transact<E>(decide: (events: readonly StoredEvent[]) => Result<readonly DomainEvent[], E>): Promise<Result<StoredEvent[], E>>;
}

/** Hora actual en epoch ms (UTC). */
export interface Clock {
  now(): number;
}

/**
 * Ids nuevos, únicos y difíciles de adivinar. Formato: de 1 a 64 caracteres, solo letras ASCII,
 * dígitos, guion y guion bajo (`^[A-Za-z0-9_-]{1,64}$`), que es lo que acepta la API.
 */
export interface IdGenerator {
  next(): string;
}
