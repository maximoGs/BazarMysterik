import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_ALLOWED_HOSTS, createHttpServer } from './adapters/http/server.ts';
import { createMemoryEventStore } from './adapters/store/memory-event-store.ts';
import { openSqliteEventStore } from './adapters/store/sqlite-event-store.ts';
import { systemClock } from './adapters/system/clock.ts';
import { randomIds } from './adapters/system/ids.ts';
import { createApp } from './application/create-app.ts';
import { MENDOZA_CATALOG } from './seed/mendoza.ts';

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = '4321';
const DEFAULT_DB = 'data/mysterik.db';
const MEMORY_DB = ':memory:';

function parsePort(raw: string): number | null {
  if (!/^\d{1,5}$/.test(raw)) return null;
  const port = Number(raw);
  return port >= 0 && port <= 65_535 ? port : null;
}

const host = process.env['HOST'] || DEFAULT_HOST;
const dbPath = process.env['MYSTERIK_DB'] || DEFAULT_DB;
const rawPort = process.env['PORT'] || DEFAULT_PORT;
const port = parsePort(rawPort);
if (port === null) {
  console.error(`PORT inválido: "${rawPort}". Tiene que ser un entero entre 0 y 65535.`);
  process.exit(1);
}

/** Nombres de host de `ALLOWED_HOSTS` (separados por coma, sin puerto), o el mensaje de error si alguno no puede ser un nombre. */
function parseAllowedHosts(raw: string | undefined): string[] | string {
  if (raw === undefined || raw === '') return [];
  const names = raw.split(',').map((name) => name.trim().toLowerCase());
  const bad = names.find((name) => !/^[a-z0-9._-]+$/.test(name));
  if (bad === undefined) return names;
  return `ALLOWED_HOSTS inválido: "${bad}" no es un nombre de host. Van nombres separados por coma, sin puerto ni barras (por ejemplo demo.example.com,otro.example.org).`;
}

const extraHosts = parseAllowedHosts(process.env['ALLOWED_HOSTS']);
if (typeof extraHosts === 'string') {
  console.error(extraHosts);
  process.exit(1);
}

function openStore(): ReturnType<typeof openSqliteEventStore> {
  if (dbPath === MEMORY_DB) return { ...createMemoryEventStore(), close() {} };
  try {
    return openSqliteEventStore(dbPath);
  } catch (error) {
    const reason = error instanceof Error ? error.message.split(String.fromCharCode(10))[0] : String(error);
    console.error(`No se pudo abrir la base "${dbPath}": ${reason}`);
    process.exit(1);
  }
}

const store = openStore();
const app = createApp({ catalog: MENDOZA_CATALOG, store, clock: systemClock, ids: randomIds });
const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');
const hostName = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
const allowedHosts = [...new Set([...DEFAULT_ALLOWED_HOSTS, hostName.toLowerCase(), ...extraHosts])];
const server = createHttpServer(app, { webRoot, allowedHosts });

server.on('error', (error) => {
  console.error(`No se pudo escuchar en ${host}:${port}: ${error.message}`);
  store.close();
  process.exit(1);
});

server.listen(port, host, () => {
  const address = server.address();
  const actualPort = typeof address === 'object' && address !== null ? address.port : port;
  console.log(`Mysterik escuchando en http://${host}:${actualPort} (base: ${dbPath})`);
});

function shutdown(): void {
  server.close(() => {
    store.close();
    process.exit(0);
  });
  server.closeAllConnections();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
