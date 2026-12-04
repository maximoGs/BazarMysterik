import type { ServerResponse } from 'node:http';
import type { DomainError } from '../../domain/errors.ts';

/** Respuestas HTTP: cabeceras de seguridad en todas, cuerpo de error único y tabla de estados. */

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export type ApiErrorCode =
  | 'invalid_request'
  | 'not_found'
  | 'method_not_allowed'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'misdirected_request'
  | 'internal_error';

const API_STATUS: Readonly<Record<ApiErrorCode, number>> = {
  invalid_request: 400,
  not_found: 404,
  method_not_allowed: 405,
  payload_too_large: 413,
  unsupported_media_type: 415,
  misdirected_request: 421,
  internal_error: 500,
};

/** Estado HTTP de un error de dominio: `*_not_found` 404, cualquier otra regla 422. */
export function statusForDomainError(code: string): number {
  if (code.endsWith('_not_found')) return 404;
  return 422;
}

/** Escribe la cabecera con las de seguridad y las extras. Una respuesta ya enviada no se vuelve a escribir. */
export function sendRaw(res: ServerResponse, status: number, headers: Record<string, string>, body: string | Buffer): void {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers, 'Content-Length': String(Buffer.byteLength(body)) });
  res.end(body);
}

export function sendJson(res: ServerResponse, status: number, value: unknown, extra: Record<string, string> = {}): void {
  sendRaw(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }, JSON.stringify(value));
}

export function sendError(res: ServerResponse, code: ApiErrorCode, message: string, extra: Record<string, string> = {}): void {
  sendJson(res, API_STATUS[code], { error: { code, message } }, extra);
}

export function sendDomainError(res: ServerResponse, error: DomainError): void {
  sendJson(res, statusForDomainError(error.code), { error: { code: error.code, message: error.message } });
}
