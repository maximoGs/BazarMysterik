/** Nombres para mostrar. Son solo texto: las reglas viven en el servidor. */

export const CATEGORY_LABELS = {
  bodega: 'Bodega',
  fiesta: 'Fiesta',
  rooftop: 'Rooftop',
  bar: 'Bar',
  plaza: 'Plaza',
};

export const categoryLabel = (category) => CATEGORY_LABELS[category] ?? category;

export const STATUS_LABELS = {
  available: 'Disponible',
  locked: 'Bloqueada',
  active: 'En curso',
  completed: 'Completada',
};
