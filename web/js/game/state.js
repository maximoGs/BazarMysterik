import { api } from '../api.js';
import { toast } from './toast.js';

/** Fallos de red seguidos a partir de los cuales se considera que no hay conexión. */
const OFFLINE_AFTER = 3;

/**
 * Único lugar donde vive la PlayerView. El resto de los módulos se suscribe y redibuja.
 * `onLost` se llama si el servidor ya no conoce al jugador (customer_not_found).
 */
export function createStore({ player: initial, onLost }) {
  let player = initial;
  let receivedAt = Date.now();
  let networkFailures = 0;
  const listeners = new Set();
  const outcomeListeners = new Set();
  const connectionListeners = new Set();

  const guard = (fn, ...args) => {
    try {
      fn(...args);
    } catch (error) {
      console.error(error);
    }
  };

  /** Publica la vista. Una vista con `now` anterior a la vigente es una respuesta vieja: se descarta. */
  function setPlayer(next) {
    if (next.now < player.now) return false;
    player = next;
    receivedAt = Date.now();
    for (const listener of [...listeners]) guard(listener, player);
    return true;
  }

  function noteRequest(networkFailed) {
    const wasOffline = networkFailures >= OFFLINE_AFTER;
    networkFailures = networkFailed ? networkFailures + 1 : 0;
    const isOffline = networkFailures >= OFFLINE_AFTER;
    if (wasOffline !== isOffline) for (const listener of [...connectionListeners]) guard(listener, !isOffline);
  }

  /** Tras un rechazo del servidor la vista local puede estar vieja: se vuelve a pedir y se publica. */
  async function refreshAfterRejection() {
    try {
      setPlayer(await api.player(player.customerId));
    } catch {
      /* si tampoco se puede, queda la vista anterior */
    }
  }

  return {
    getPlayer: () => player,
    /** Hora del servidor estimada ahora: PlayerView.now corregido por lo que pasó en este navegador desde que llegó. */
    serverNow: () => player.now + (Date.now() - receivedAt),
    /** false después de varios pedidos seguidos sin respuesta del servidor. */
    isOnline: () => networkFailures < OFFLINE_AFTER,
    /** listener(online: boolean) cuando cambia la conexión. */
    onConnection(listener) {
      connectionListeners.add(listener);
      return () => connectionListeners.delete(listener);
    },
    subscribe(listener) {
      listeners.add(listener);
      guard(listener, player);
      return () => listeners.delete(listener);
    },
    /** listener(outcome, playerAntes) después de cada comando exitoso. */
    onOutcome(listener) {
      outcomeListeners.add(listener);
      return () => outcomeListeners.delete(listener);
    },
    /** Completa customerId, guarda outcome.player y avisa. Con { silent: true } no muestra toast de error. Nunca rechaza. */
    async execute(command, { silent = false } = {}) {
      try {
        const outcome = await api.execute({ ...command, customerId: player.customerId });
        noteRequest(false);
        const before = player;
        setPlayer(outcome.player);
        for (const listener of [...outcomeListeners]) guard(listener, outcome, before);
        return outcome;
      } catch (error) {
        noteRequest(error.code === 'network_error');
        if (error.code === 'customer_not_found') onLost();
        else {
          if (!silent) toast(error.message, 'error');
          if (error.status >= 400 && error.status < 500) await refreshAfterRejection();
        }
        return null;
      }
    },
  };
}
