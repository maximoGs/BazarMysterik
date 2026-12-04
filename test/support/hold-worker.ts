import { DatabaseSync } from 'node:sqlite';

/**
 * Proceso hijo de test/sqlite-busy.test.ts. Uso: node hold-worker.ts <archivo> <ms>
 * Toma el turno de escritura de la base, avisa con una línea "locked", lo retiene <ms> milisegundos y lo suelta.
 */
const [file, msArg] = process.argv.slice(2);
const holdMs = Number(msArg);
if (file === undefined || !Number.isInteger(holdMs)) {
  console.error('uso: hold-worker.ts <archivo> <ms>');
  process.exit(2);
}
const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout = 5000');
db.exec('BEGIN IMMEDIATE');
console.log('locked');
await new Promise((resolve) => setTimeout(resolve, holdMs));
db.exec('COMMIT');
db.close();
