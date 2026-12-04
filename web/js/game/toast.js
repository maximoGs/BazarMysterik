import { el } from '../dom.js';

const LIFETIME_MS = 4500;

/** Aviso breve abajo a la izquierda. kind: 'info' | 'ok' | 'error'. */
export function toast(message, kind = 'info') {
  const root = document.getElementById('toasts');
  if (!root) return;
  const node = el('div', { class: `toast toast-${kind}`, text: message });
  root.append(node);
  while (root.childElementCount > 4) root.firstElementChild.remove();
  setTimeout(() => node.remove(), LIFETIME_MS);
}
