const INTERVAL_MS = 2000;

/**
 * Latido de posición. Con misión activa manda `reportPosition` cada 2 segundos, se mueva o no el jugador,
 * y `pulse()` lo adelanta al terminar un viaje. Nunca hay dos pedidos en vuelo: si llega un `pulse` mientras
 * uno viaja, se manda uno más apenas vuelva.
 */
export function startHeartbeat({ store, getPosition }) {
  let inFlight = false;
  let queued = false;

  async function send(fromTrip) {
    if (!store.getPlayer().missions.active) return;
    if (inFlight) {
      if (fromTrip) queued = true;
      return;
    }
    inFlight = true;
    try {
      const { lat, lng } = getPosition();
      await store.execute({ type: 'reportPosition', position: { lat, lng } }, { silent: true });
    } finally {
      inFlight = false;
    }
    if (queued) {
      queued = false;
      send(false);
    }
  }

  setInterval(() => send(false), INTERVAL_MS);
  return { pulse: () => send(true) };
}
