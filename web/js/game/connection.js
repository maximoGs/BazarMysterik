import { el } from '../dom.js';

/** Aviso persistente de "Sin conexión": aparece tras varios pedidos seguidos sin respuesta y se retira solo al volver. */
export function mountConnection(container, store) {
  container.append(el('p', { class: 'connection-text', text: 'Sin conexión con el servidor. Seguimos intentando; tu misión no avanza hasta que vuelva.' }));
  const apply = (online) => {
    container.hidden = online;
  };
  store.onConnection(apply);
  apply(store.isOnline());
}
