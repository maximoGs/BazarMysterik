/**
 * Cliente HTTP del MVP. Es el único punto del front que conoce las rutas (docs/mvp-0.5/API.md).
 * Las respuestas correctas devuelven el valor tal cual; las fallidas lanzan ApiError con el código del servidor.
 */

export class ApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

async function request(path, init) {
  let response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('network_error', 'No se pudo conectar con el servidor.', 0);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) {
    const error = body?.error ?? {};
    throw new ApiError(error.code ?? 'http_error', error.message ?? `Error HTTP ${response.status}`, response.status);
  }
  return body;
}

function query(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text === '' ? '' : `?${text}`;
}

export const api = {
  /** Catalog */
  catalog: () => request('/api/catalog'),
  /** PlayerView */
  player: (customerId) => request(`/api/players/${encodeURIComponent(customerId)}`),
  /** SeatView */
  seats: (sessionId) => request(`/api/sessions/${encodeURIComponent(sessionId)}/seats`),
  /** CommandOutcome. `command` es un Command: { type, ...campos }. */
  execute: (command) =>
    request('/api/commands', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(command),
    }),
  /** FunnelReport. Filtro opcional: { category, from, to } (from y to en epoch ms). */
  funnel: (filter = {}) => request(`/api/metrics/funnel${query(filter)}`),
  /** SegmentsReport */
  segments: () => request('/api/metrics/segments'),
};
