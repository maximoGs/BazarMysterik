import { openSqliteEventStore } from '../../src/adapters/store/sqlite-event-store.ts';
import type { DomainEvent } from '../../src/domain/events.ts';
import { ok } from '../../src/domain/result.ts';

/**
 * Proceso hijo de test/sqlite-processes.test.ts. Uso: node append-worker.ts <archivo> <etiqueta> <tandas> <eventos por tanda>
 * Cada tanda es una transacción: su decide cuenta cuántos eventos vio y agrega los suyos. El campo `name` de cada
 * evento guarda "eventos vistos + posición en la tanda", que tiene que ser igual a `seq - 1`: solo pasa si nadie
 * escribió entre la lectura y el guardado. Al terminar imprime en una línea de JSON cuántos eventos agregó.
 */
const [file, tag, batchesArg, perBatchArg] = process.argv.slice(2);
const batches = Number(batchesArg);
const perBatch = Number(perBatchArg);
if (file === undefined || tag === undefined || !Number.isInteger(batches) || !Number.isInteger(perBatch)) {
  console.error('uso: append-worker.ts <archivo> <etiqueta> <tandas> <eventos por tanda>');
  process.exit(2);
}

const store = openSqliteEventStore(file);
let added = 0;
try {
  for (let batch = 0; batch < batches; batch++) {
    const result = await store.transact((seen) =>
      ok(
        Array.from({ length: perBatch }, (_, i): DomainEvent => ({
          type: 'CustomerRegistered',
          customerId: `${tag}-${batch}-${i}`,
          at: batch,
          name: String(seen.length + i),
        })),
      ),
    );
    if (!result.ok) throw new Error('transact devolvió un error que decide no produce');
    added += result.value.length;
  }
} finally {
  store.close();
}
console.log(JSON.stringify({ added }));
