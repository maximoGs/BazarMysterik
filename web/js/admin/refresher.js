import { api } from '../api.js';

/**
 * Pide embudo y segmentos, sin encimar pedidos: si llega otro pedido mientras uno está en vuelo,
 * se encola uno solo y corre al terminar (con el filtro vigente en ese momento).
 * Si un pedido falla, no toca lo ya dibujado: solo avisa del error.
 * Con la actualización automática en pausa no corre ningún timer; "Actualizar" sigue andando.
 *
 * handlers: { getFilter(): {params, label, active}, onFunnel(report, filter), onSegments(report),
 *             onErrors(messages: string[]), onLoading(boolean), onDone(Date), onFailed(Date) }
 */
export function createRefresher(handlers, intervalMs) {
  let running = false;
  let queued = false;
  let timer = null;

  async function run() {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    handlers.onLoading(true);
    try {
      const filter = handlers.getFilter();
      const [funnel, segments] = await Promise.allSettled([api.funnel(filter.params), api.segments()]);
      const errors = [];
      if (funnel.status === 'fulfilled') handlers.onFunnel(funnel.value, filter);
      else errors.push(`Embudo: ${funnel.reason?.message ?? 'no se pudo cargar.'}`);
      if (segments.status === 'fulfilled') handlers.onSegments(segments.value);
      else errors.push(`Segmentos: ${segments.reason?.message ?? 'no se pudo cargar.'}`);
      handlers.onErrors(errors);
      if (errors.length < 2) handlers.onDone(new Date());
      else handlers.onFailed(new Date());
    } catch (error) {
      handlers.onErrors([error?.message ?? 'Error inesperado.']);
      handlers.onFailed(new Date());
    } finally {
      running = false;
      handlers.onLoading(false);
      if (queued) {
        queued = false;
        run();
      }
    }
  }

  return {
    refresh: run,
    /** Activa o pausa la actualización automática. */
    setAuto(enabled) {
      if (timer !== null) clearInterval(timer);
      timer = enabled ? setInterval(run, intervalMs) : null;
    },
  };
}
