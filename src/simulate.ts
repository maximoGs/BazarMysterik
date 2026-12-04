import { createSimClock } from './adapters/sim/clock.ts';
import { runSimulation } from './adapters/sim/simulation.ts';
import { createMemoryEventStore } from './adapters/store/memory-event-store.ts';
import { openSqliteEventStore } from './adapters/store/sqlite-event-store.ts';
import { randomIds } from './adapters/system/ids.ts';
import { createApp } from './application/create-app.ts';
import { DAY_MS } from './domain/segments.ts';
import { MENDOZA_CATALOG } from './seed/mendoza.ts';

/** Raíz de composición del simulador: `npm run simulate -- --customers 120 --seed 42 --days 60 --pace 5`. */

const HELP = `Uso: npm run simulate -- [--customers N] [--seed N] [--days N] [--pace MS]
  --customers N  clientes sintéticos (por defecto 120)
  --seed N       semilla del azar (por defecto 42)
  --days N       días hacia atrás en los que se reparte la actividad (por defecto 60)
  --pace MS      pausa real en ms después de cada comando, para dejar lugar a otro proceso que
                 escribe en la misma base, como el servidor (por defecto 5; 0 la saca: con un archivo
                 el simulador acapara el turno de escritura y no conviene tener el servidor
                 atendiendo sobre esa base mientras corre)
La base es MYSTERIK_DB (por defecto data/mysterik.db; :memory: para no guardar nada).`;

const DEFAULT_DB = 'data/mysterik.db';
const MEMORY_DB = ':memory:';

type Limits = { readonly default: number; readonly min: number; readonly max: number };
const OPTIONS = {
  customers: { default: 120, min: 1, max: 10_000 },
  seed: { default: 42, min: 0, max: 4_294_967_295 },
  days: { default: 60, min: 1, max: 3650 },
  pace: { default: 5, min: 0, max: 1000 },
} as const satisfies Record<string, Limits>;
type OptionName = keyof typeof OPTIONS;

/** Lee `--nombre valor` o `--nombre=valor`. Devuelve el mensaje de error si algo no es válido. */
function parseArgs(argv: readonly string[]): Record<OptionName, number> | string {
  const values: Record<OptionName, number> = { customers: OPTIONS.customers.default, seed: OPTIONS.seed.default, days: OPTIONS.days.default, pace: OPTIONS.pace.default };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    const match = /^--([a-z]+)(?:=(.*))?$/.exec(arg);
    const name = match?.[1];
    if (name === undefined || !(name in OPTIONS)) return `Argumento desconocido: "${arg}". Se aceptan --customers, --seed, --days y --pace (--help explica cada uno).`;
    const raw = match?.[2] ?? argv[++i];
    const limits: Limits = OPTIONS[name as OptionName];
    if (raw === undefined || !/^\d{1,10}$/.test(raw) || Number(raw) < limits.min || Number(raw) > limits.max) {
      return `--${name} inválido: "${raw ?? ''}". Tiene que ser un entero entre ${limits.min} y ${limits.max}.`;
    }
    values[name as OptionName] = Number(raw);
  }
  return values;
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(HELP);
  process.exit(0);
}
const parsed = parseArgs(process.argv.slice(2));
if (typeof parsed === 'string') {
  console.error(parsed);
  process.exit(2);
}

const dbPath = process.env['MYSTERIK_DB'] || DEFAULT_DB;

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
if (parsed.pace === 0 && dbPath !== MEMORY_DB) {
  console.log('Aviso: sin pausa (--pace 0) el simulador acapara el turno de escritura de la base; no conviene tener el servidor atendiendo sobre ella mientras corre.');
}
const percent = (part: number, whole: number): string => (whole === 0 ? '-' : `${Math.round((part / whole) * 100)}%`);

try {
  const endMs = Date.now();
  const clock = createSimClock(endMs - parsed.days * DAY_MS);
  const app = createApp({ catalog: MENDOZA_CATALOG, store, clock, ids: randomIds });
  console.log(`Simulando ${parsed.customers} clientes en los últimos ${parsed.days} días (semilla ${parsed.seed}, pausa ${parsed.pace} ms entre comandos, base: ${dbPath})...`);
  const startedAt = Date.now();
  const report = await runSimulation(app, clock, { customers: parsed.customers, seed: parsed.seed, days: parsed.days, paceMs: parsed.pace, endMs });
  const seconds = (Date.now() - startedAt) / 1000;

  const funnel = await app.funnel({});
  const segments = await app.segments();
  const rejected = Object.entries(report.rejected);
  console.log('');
  console.log(`Clientes creados:  ${report.customersCreated}`);
  console.log(`Pausa entre comandos: ${parsed.pace} ms (--pace)`);
  console.log(`Eventos agregados: ${report.eventsAdded} (${report.commands} comandos${rejected.length > 0 ? `, rechazados: ${rejected.map(([code, n]) => `${code} ${n}`).join(', ')}` : ''})`);
  console.log('');
  console.log('Embudo (toda la base, no solo esta corrida):');
  for (const step of funnel.steps) console.log(`  ${step.stage.padEnd(15)} ${String(step.customers).padStart(5)}  ${percent(step.customers, funnel.steps[0]?.customers ?? 0)}`);
  console.log(`  canjes: ${funnel.redemption.redeemed} de ${funnel.redemption.granted} beneficios otorgados, por ${funnel.redemption.redeemers} clientes`);
  console.log(`  compras: ${funnel.purchases}, ingresos: $${funnel.revenueArs}, ticket promedio: ${funnel.avgTicketArs === null ? '-' : `$${funnel.avgTicketArs}`}`);
  console.log('');
  console.log('Segmentos (toda la base):');
  for (const row of segments.summary) console.log(`  ${row.segment.padEnd(15)} ${String(row.customers).padStart(5)}  ${percent(row.customers, segments.customers.length)}`);
  console.log('');
  console.log(`Tiempo: ${seconds.toFixed(1)} s`);
} finally {
  store.close();
}
