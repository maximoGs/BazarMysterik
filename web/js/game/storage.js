/** Único dato que el front guarda en el navegador: el id del jugador. Si localStorage falla, sigue sin recordarlo. */

const KEY = 'mysterik.customerId';

export function loadCustomerId() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveCustomerId(id) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* sin almacenamiento: el jugador no se recuerda */
  }
}

export function forgetCustomerId() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nada que borrar */
  }
}
