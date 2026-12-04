import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { EventStore } from '../../application/ports.ts';
import type { DomainEvent, StoredEvent } from '../../domain/events.ts';
import { ok } from '../../domain/result.ts';
import type { Result } from '../../domain/result.ts';

/** Espera bloqueante al abrir la base (crear la tabla, pasar a WAL): todavía no se atiende a nadie. */
const OPEN_BUSY_TIMEOUT_MS = 10_000;
/** Espera bloqueante de cada intento de BEGIN IMMEDIATE: chica, porque mientras dura el proceso no atiende nada. */
const ATTEMPT_BUSY_TIMEOUT_MS = 20;
/** Tope total, por defecto, de la espera por el turno de escritura. */
const DEFAULT_BUSY_WAIT_MS = 15_000;
/** Pausa asíncrona entre intentos: base y azar extra, para no sincronizarse con el otro escritor. */
const RETRY_BASE_MS = 10;
const RETRY_JITTER_MS = 20;
const SQLITE_BUSY = 5;

export type SqliteStoreOptions = {
  /** Tope total, en ms, de la espera por el turno de escritura antes de lanzar un error (por defecto 15000). */
  readonly busyWaitMs?: number;
};

const isBusy = (error: unknown): boolean => error instanceof Error && 'errcode' in error && error.errcode === SQLITE_BUSY;
const noop = (): void => undefined;
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type Row = { seq: number; data: string };

const parse = (row: Row): StoredEvent => ({ ...(JSON.parse(row.data) as DomainEvent), seq: row.seq });

/**
 * Event store sobre SQLite (node:sqlite). Dos procesos pueden compartir el archivo:
 * - WAL: los lectores no bloquean al escritor ni al revés.
 * - Si otro proceso tiene el turno de escritura, BEGIN IMMEDIATE se reintenta cediendo el control entre
 *   intentos (el busy_timeout de SQLite es una espera bloqueante: se deja chico) hasta `busyWaitMs`.
 * - transact lee, decide e inserta dentro de un único BEGIN IMMEDIATE, que toma el lock de escritura
 *   antes de leer: nadie más escribe entre la lectura y el COMMIT. La clave primaria de `seq` es la red
 *   de seguridad.
 * - readAll consulta siempre la base: no hay caché.
 */
export function openSqliteEventStore(path: string, options: SqliteStoreOptions = {}): EventStore & { close(): void } {
  const busyWaitMs = options.busyWaitMs ?? DEFAULT_BUSY_WAIT_MS;
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout = ${OPEN_BUSY_TIMEOUT_MS}`);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL) STRICT');

  const selectAll = db.prepare('SELECT seq, data FROM events ORDER BY seq ASC');
  const insert = db.prepare('INSERT INTO events (seq, type, data) VALUES (?, ?, ?)');
  db.exec(`PRAGMA busy_timeout = ${ATTEMPT_BUSY_TIMEOUT_MS}`);
  const readRows = (): StoredEvent[] => (selectAll.all() as Row[]).map(parse);

  // Los transact de este proceso se encolan: una conexión no admite dos transacciones a la vez, ni siquiera entre dos await.
  let queue: Promise<unknown> = Promise.resolve();

  /** Toma el turno de escritura. Solo un error de "ocupado" se reintenta; cualquier otro se propaga. */
  async function beginWrite(): Promise<void> {
    const startedAt = Date.now();
    for (;;) {
      try {
        db.exec('BEGIN IMMEDIATE');
        return;
      } catch (error) {
        if (!isBusy(error)) throw error;
        if (Date.now() - startedAt >= busyWaitMs) {
          throw new Error(`La base de datos estuvo ocupada más de ${(busyWaitMs / 1000).toLocaleString('es-AR')} segundos: otro proceso tiene el turno de escritura.`, { cause: error });
        }
        await pause(RETRY_BASE_MS + Math.random() * RETRY_JITTER_MS);
      }
    }
  }

  return {
    async readAll() {
      return readRows();
    },

    transact(decide) {
      const turn = queue.then(() => transactNow(decide));
      queue = turn.then(noop, noop);
      return turn;
    },

    close() {
      db.close();
    },
  };

  async function transactNow<E>(decide: (events: readonly StoredEvent[]) => Result<readonly DomainEvent[], E>): Promise<Result<StoredEvent[], E>> {
    await beginWrite();
    try {
      const current = readRows();
      const decided = decide(current);
      if (!decided.ok || decided.value.length === 0) {
        db.exec('ROLLBACK');
        return decided.ok ? ok([]) : decided;
      }
      const last = current.at(-1)?.seq ?? 0;
      const stored: StoredEvent[] = [];
      for (const event of decided.value) {
        const seq = last + stored.length + 1;
        const data = JSON.stringify(event);
        insert.run(seq, event.type, data);
        stored.push({ ...(JSON.parse(data) as DomainEvent), seq });
      }
      db.exec('COMMIT');
      return ok(stored);
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }
}
