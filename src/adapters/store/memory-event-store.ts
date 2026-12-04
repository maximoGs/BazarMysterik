import type { EventStore } from '../../application/ports.ts';
import type { StoredEvent } from '../../domain/events.ts';
import { ok } from '../../domain/result.ts';

/**
 * Event store en memoria, para tests y para correr sin disco. Guarda copias profundas de lo que recibe
 * y entrega copias profundas de lo que tiene, así quien llama no puede alterar el log.
 * `transact` no tiene ningún `await` entre leer, decidir y escribir: en un solo hilo eso es atómico.
 */
export function createMemoryEventStore(): EventStore {
  const log: StoredEvent[] = [];

  return {
    async readAll() {
      return structuredClone(log);
    },

    async transact(decide) {
      const decided = decide(structuredClone(log));
      if (!decided.ok) return decided;
      if (decided.value.length === 0) return ok([]);
      const lastSeq = log.length;
      // Se copia todo antes de escribir nada: si una copia falla, el log queda intacto.
      const stored = decided.value.map((event, index): StoredEvent => ({ ...structuredClone(event), seq: lastSeq + index + 1 }));
      log.push(...stored);
      return ok(structuredClone(stored));
    },
  };
}
