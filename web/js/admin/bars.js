import { el } from '../dom.js';

/**
 * Pista con una barra. `ratio` va de 0 a 1 y se recorta; el ancho se pone con la API de estilos
 * (la CSP no admite atributos style). Es decorativa: las cifras siempre están en texto al lado.
 */
export function barTrack(ratio, color) {
  const safe = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const fill = el('span', { class: 'bar-fill' });
  fill.style.setProperty('width', `${(safe * 100).toFixed(2)}%`);
  if (color) fill.style.setProperty('--bar-color', color);
  return el('span', { class: 'bar-track', 'aria-hidden': 'true' }, fill);
}

/** Cuadradito de color que acompaña (nunca reemplaza) a la etiqueta de una categoría. */
export function colorDot(color) {
  const dot = el('span', { class: 'dot', 'aria-hidden': 'true' });
  dot.style.setProperty('background', color);
  return dot;
}
