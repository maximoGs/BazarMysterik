import { api } from '../api.js';
import { el, clear } from '../dom.js';

/** Tarjeta de registro sobre el mapa. Resuelve con el CommandOutcome de registerCustomer. */
export function askRegistration(root) {
  return new Promise((resolve) => {
    const input = el('input', { id: 'player-name', name: 'name', type: 'text', maxlength: 40, required: true, autocomplete: 'nickname' });
    const problem = el('p', { class: 'register-error', role: 'alert' });
    const submit = el('button', { type: 'submit', class: 'btn btn-gold', text: 'Empezar a jugar' });
    const form = el(
      'form',
      {
        class: 'register-card',
        on: {
          submit: async (event) => {
            event.preventDefault();
            submit.disabled = true;
            problem.textContent = '';
            try {
              const outcome = await api.execute({ type: 'registerCustomer', name: input.value });
              root.hidden = true;
              resolve(outcome);
            } catch (error) {
              problem.textContent = error.message;
              submit.disabled = false;
            }
          },
        },
      },
      el('h1', { class: 'register-title', text: 'Mysterik' }),
      el('p', { class: 'register-lead', text: 'Salí a recorrer Mendoza, aceptá misiones y ganá beneficios en bodegas, bares y fiestas.' }),
      el('label', { for: 'player-name', text: '¿Cómo te llamás?' }),
      input,
      problem,
      submit,
    );
    clear(root).append(form);
    root.hidden = false;
    input.focus();
  });
}

/** Aviso a pantalla completa cuando no se puede arrancar (sin servidor, por ejemplo). */
export function showNotice(root, message) {
  clear(root).append(
    el(
      'div',
      { class: 'register-card', role: 'alert' },
      el('h1', { class: 'register-title', text: 'Mysterik' }),
      el('p', { class: 'register-lead', text: message }),
      el('button', { type: 'button', class: 'btn btn-gold', text: 'Reintentar', on: { click: () => location.reload() } }),
    ),
  );
  root.hidden = false;
}
