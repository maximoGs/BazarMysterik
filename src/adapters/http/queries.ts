import { CATEGORIES } from '../../domain/catalog.ts';
import type { Category } from '../../domain/catalog.ts';
import type { FunnelFilter } from '../../domain/funnel.ts';
import type { Result } from '../../domain/result.ts';
import { err, ok } from '../../domain/result.ts';

/** Traducción de la consulta de `/api/metrics/funnel` a un `FunnelFilter`. */

function epochMs(value: string, name: string): Result<number, string> {
  const parsed = /^\d{1,15}$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(parsed) ? ok(parsed) : err(`El parámetro "${name}" tiene que ser un entero mayor o igual a 0.`);
}

const isCategory = (value: string): value is Category => (CATEGORIES as readonly string[]).includes(value);

export function parseFunnelFilter(query: URLSearchParams): Result<FunnelFilter, string> {
  const category = query.get('category');
  const from = query.get('from');
  const to = query.get('to');
  if (category !== null && !isCategory(category)) {
    return err(`El parámetro "category" tiene que ser uno de: ${CATEGORIES.join(', ')}.`);
  }
  const fromMs = from === null ? null : epochMs(from, 'from');
  if (fromMs !== null && !fromMs.ok) return fromMs;
  const toMs = to === null ? null : epochMs(to, 'to');
  if (toMs !== null && !toMs.ok) return toMs;
  return ok({
    ...(category === null ? {} : { category }),
    ...(fromMs === null ? {} : { fromMs: fromMs.value }),
    ...(toMs === null ? {} : { toMs: toMs.value }),
  });
}
