/**
 * Utilidades de DOM compartidas. El front nunca arma HTML con strings: el texto entra siempre como
 * textContent, así un nombre de cliente no puede inyectar marcado.
 */

/**
 * Crea un elemento. Claves especiales de `props`:
 *   class: string · text: contenido de texto · dataset: { clave: valor } · on: { evento: handler }
 * El resto se asigna como atributo (true → atributo vacío; null, undefined y false se omiten).
 * Los hijos pueden ser nodos, strings o arrays; null, undefined y false se descartan.
 * Para tamaños dinámicos usá node.style.setProperty(...) después de crear el nodo.
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'on') for (const [event, handler] of Object.entries(value)) node.addEventListener(event, handler);
    else if (key === 'style' || key.startsWith('on')) throw new Error(`Atributo no permitido: ${key}`);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

/** Vacía un nodo y lo devuelve. */
export function clear(node) {
  node.replaceChildren();
  return node;
}

const arsFormat = new Intl.NumberFormat('es-AR');

/** 65000 → '$65.000' */
export const formatArs = (amount) => `$${arsFormat.format(amount)}`;

/** 0.4567 → '46%'; null → '—' */
export const formatPct = (ratio) => (ratio === null || ratio === undefined ? '—' : `${Math.round(ratio * 100)}%`);
