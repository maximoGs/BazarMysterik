import { el } from '../dom.js';
import { CATEGORY_KEYS, CATEGORY_LABELS, PERIODS } from './labels.js';

const DAY_MS = 86_400_000;

/**
 * Monta los dos selectores dentro de `container` y devuelve cómo leerlos.
 * `onChange` se llama al cambiar cualquiera.
 */
export function mountFilters(container, onChange) {
  const category = el(
    'select',
    { id: 'filter-category' },
    el('option', { value: '', text: 'Todas' }),
    CATEGORY_KEYS.map((key) => el('option', { value: key, text: CATEGORY_LABELS[key] })),
  );
  const period = el(
    'select',
    { id: 'filter-period' },
    PERIODS.map((p) => el('option', { value: p.value, text: p.label })),
  );
  category.addEventListener('change', onChange);
  period.addEventListener('change', onChange);
  container.append(
    el('div', { class: 'field' }, el('label', { for: 'filter-category', text: 'Categoría' }), category),
    el('div', { class: 'field' }, el('label', { for: 'filter-period', text: 'Período' }), period),
  );

  return {
    /** Parámetros para la API. "Últimos N días" se calcula con la hora de ESTE pedido. */
    params() {
      const days = PERIODS.find((p) => p.value === period.value)?.days ?? null;
      return {
        category: category.value || undefined,
        from: days === null ? undefined : Date.now() - days * DAY_MS,
      };
    },
    /** Descripción en palabras del filtro actual, para rotular los datos. */
    describe() {
      const periodLabel = PERIODS.find((p) => p.value === period.value)?.label ?? 'Todo';
      const categoryLabel = category.value === '' ? 'todas las categorías' : CATEGORY_LABELS[category.value];
      return `${categoryLabel}, ${periodLabel.toLowerCase()}`;
    },
    isPeriodActive: () => period.value !== 'all',
    isActive: () => category.value !== '' || period.value !== 'all',
  };
}
