/**
 * Infraestructura de modales compartida por el lugar y las butacas.
 * Un solo modal a la vez: abrir otro reemplaza al actual y el foco vuelve al elemento que lo tenía
 * antes de abrir el primero.
 */
import { el, clear } from '../../dom.js';

let current = null;
let idCounter = 0;

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function teardown(modal) {
  document.removeEventListener('keydown', modal.onKeydown, true);
  modal.backdrop.remove();
  if (current === modal) current = null;
}

/**
 * Abre un modal dentro de #modal-root.
 * @param {{ title: string, className?: string }} options
 * @returns {{ body: HTMLElement, close: () => void, isOpen: () => boolean }}
 */
export function openModal({ title, className = '' }) {
  const root = document.getElementById('modal-root');
  const previous = current;
  const returnFocus = previous ? previous.returnFocus : document.activeElement;
  if (previous) {
    previous.open = false;
    teardown(previous);
  }

  idCounter += 1;
  const titleId = `modal-title-${idCounter}`;
  const body = el('div', { class: 'modal-body' });
  const closeButton = el('button', { type: 'button', class: 'modal-close', 'aria-label': 'Cerrar' }, '×');
  const dialog = el(
    'div',
    { class: `modal-dialog ${className}`.trim(), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    el('header', { class: 'modal-header' }, el('h2', { class: 'modal-title', id: titleId, text: title }), closeButton),
    body,
  );
  const backdrop = el('div', { class: 'modal-backdrop' }, dialog);
  const modal = { backdrop, returnFocus, open: true, onKeydown: null };

  const close = () => {
    if (!modal.open) return;
    modal.open = false;
    teardown(modal);
    if (returnFocus && typeof returnFocus.focus === 'function' && document.contains(returnFocus)) returnFocus.focus();
  };

  modal.onKeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      const items = [...dialog.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  // Cierra solo si el gesto empezó y terminó en el fondo, así arrastrar una selección de texto no cierra.
  let pressedOnBackdrop = false;
  backdrop.addEventListener('mousedown', (event) => {
    pressedOnBackdrop = event.target === backdrop;
  });
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop && pressedOnBackdrop) close();
    pressedOnBackdrop = false;
  });
  closeButton.addEventListener('click', close);
  document.addEventListener('keydown', modal.onKeydown, true);

  clear(root).append(backdrop);
  current = modal;
  closeButton.focus();
  return { body, close, isOpen: () => modal.open };
}
