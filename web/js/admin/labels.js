/** Etiquetas en español y colores. Los valores que viajan a la API son siempre las claves originales. */

export const STAGE_LABELS = {
  registro: 'Registro',
  descubrimiento: 'Descubrimiento',
  intencion: 'Intención',
  visita: 'Visita',
  consumo: 'Consumo',
};

export const SEGMENT_LABELS = {
  nuevo: 'Nuevo',
  explorador: 'Explorador',
  ocasional: 'Ocasional',
  habitue: 'Habitué',
  vip: 'VIP',
  dormido: 'Dormido',
};

export const CATEGORY_LABELS = {
  bodega: 'Bodega',
  fiesta: 'Fiesta',
  rooftop: 'Rooftop',
  bar: 'Bar',
  plaza: 'Plaza',
};

/** Opciones del filtro de categoría (las CATEGORIES del dominio, en su orden). */
export const CATEGORY_KEYS = Object.keys(CATEGORY_LABELS);

export const PERIODS = [
  { value: 'all', label: 'Todo', days: null },
  { value: '7', label: 'Últimos 7 días', days: 7 },
  { value: '30', label: 'Últimos 30 días', days: 30 },
];

/** Etiqueta legible; si llega una clave desconocida se muestra tal cual. */
export const labelOf = (map, key) => map[key] ?? String(key);

export const categoryColor = (category) => `var(--cat-${category}, var(--muted))`;
