import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { App } from '../../application/app.ts';
import type { DomainError } from '../../domain/errors.ts';
import type { Result } from '../../domain/result.ts';
import { isJsonContentType, readBody } from './body.ts';
import { ID_PATTERN, parseCommand } from './commands.ts';
import { parseFunnelFilter } from './queries.ts';
import { SECURITY_HEADERS, sendDomainError, sendError, sendJson } from './respond.ts';
import { createStaticResolver, sendStatic } from './static.ts';
import type { StaticResolver } from './static.ts';

/** Adapter de entrada HTTP: valida la forma, llama al puerto `App` y traduce el `Result` según docs/mvp-0.5/API.md. */

export type HttpOptions = { readonly webRoot: string; readonly allowedHosts?: readonly string[] };

export const DEFAULT_ALLOWED_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '[::1]'];

const CRLF = String.fromCharCode(13, 10);

const HOST_HEADER = /^(\[[0-9a-f:.]+\]|[a-z0-9._-]+)(?::\d{1,5})?$/;

/** Nombre del `Host` sin puerto y en minúsculas, o null si falta o está mal formado. */
function hostName(header: string | undefined): string | null {
  const match = HOST_HEADER.exec((header ?? '').toLowerCase());
  return match?.[1] ?? null;
}

type Ctx = { readonly app: App; readonly allowedHosts: ReadonlySet<string>; readonly resolveFile: StaticResolver; readonly req: IncomingMessage; readonly res: ServerResponse };

const methodNotAllowed = (res: ServerResponse, allow: string): void =>
  sendError(res, 'method_not_allowed', 'Método no admitido en esta ruta.', { Allow: allow });

function sendResult<T>(res: ServerResponse, result: Result<T, DomainError>): void {
  if (result.ok) sendJson(res, 200, result.value);
  else sendDomainError(res, result.error);
}

/** Separa ruta y consulta sin que `//x` se lea como un host. Devuelve null si el `%` está mal codificado. */
function splitTarget(target: string): { readonly segments: string[]; readonly decoded: string; readonly query: URLSearchParams } | null {
  const end = target.search(/[?#]/);
  const path = end === -1 ? target : target.slice(0, end);
  const query = end === -1 || target[end] === '#' ? '' : target.slice(end + 1).split('#')[0] ?? '';
  if (!path.startsWith('/')) return null;
  try {
    return { segments: path.split('/').slice(1).map(decodeURIComponent), decoded: decodeURIComponent(path), query: new URLSearchParams(query) };
  } catch {
    return null;
  }
}

/** Un id de la ruta: debe cumplir el mismo patrón que los de los comandos. */
async function byId(ctx: Ctx, id: string | undefined, call: (id: string) => Promise<Result<unknown, DomainError>>): Promise<void> {
  if (id === undefined || !ID_PATTERN.test(id)) return sendError(ctx.res, 'invalid_request', 'El id de la ruta no es válido.');
  sendResult(ctx.res, await call(id));
}

async function postCommand(ctx: Ctx): Promise<void> {
  const { req, res, app } = ctx;
  if (!isJsonContentType(req.headers['content-type'])) {
    req.resume();
    return sendError(res, 'unsupported_media_type', 'El cuerpo tiene que ser application/json.');
  }
  const body = await readBody(req);
  if (body.kind === 'aborted') return;
  if (body.kind === 'too_large') {
    return sendError(res, 'payload_too_large', 'El cuerpo supera los 16 KB.', { Connection: 'close' });
  }
  let json: unknown;
  try {
    json = JSON.parse(body.text);
  } catch {
    return sendError(res, 'invalid_request', 'El cuerpo no es JSON válido.');
  }
  const command = parseCommand(json);
  if (!command.ok) return sendError(res, 'invalid_request', command.error);
  sendResult(res, await app.execute(command.value));
}

async function routeApi(ctx: Ctx, segments: readonly string[], query: URLSearchParams): Promise<void> {
  const { app, res } = ctx;
  const method = ctx.req.method ?? '';
  const [, a, b, c] = segments;
  const n = segments.length;
  if (n === 2 && a === 'commands') return method === 'POST' ? postCommand(ctx) : methodNotAllowed(res, 'POST');
  let handler: (() => Promise<void>) | null = null;
  if (n === 2 && a === 'catalog') handler = async () => sendJson(res, 200, await app.catalog());
  else if (n === 3 && a === 'players') handler = () => byId(ctx, b, (id) => app.player(id));
  else if (n === 4 && a === 'sessions' && c === 'seats') handler = () => byId(ctx, b, (id) => app.seats(id));
  else if (n === 3 && a === 'metrics' && b === 'segments') handler = async () => sendJson(res, 200, await app.segments());
  else if (n === 3 && a === 'metrics' && b === 'funnel') {
    handler = async () => {
      const filter = parseFunnelFilter(query);
      if (!filter.ok) return sendError(res, 'invalid_request', filter.error);
      sendJson(res, 200, await app.funnel(filter.value));
    };
  }
  if (handler === null) return sendError(res, 'not_found', 'Ruta inexistente.');
  if (method !== 'GET') return methodNotAllowed(res, 'GET');
  await handler();
}

async function route(ctx: Ctx): Promise<void> {
  const { req, res } = ctx;
  const host = hostName(req.headers.host);
  if (host === null || !ctx.allowedHosts.has(host)) {
    return sendError(res, 'misdirected_request', 'El Host no corresponde a este servidor.');
  }
  const target = splitTarget(req.url ?? '');
  if (target === null) return sendError(res, 'invalid_request', 'La ruta está mal formada.');
  const { segments, decoded, query } = target;
  const method = req.method ?? '';
  if (segments[0] === 'health' && segments.length === 1) {
    return method === 'GET' ? sendJson(res, 200, { ok: true }) : methodNotAllowed(res, 'GET');
  }
  if (segments[0] === 'api') return routeApi(ctx, segments, query);
  if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed(res, 'GET, HEAD');
  const file = await ctx.resolveFile(decoded);
  if (file === null) return sendError(res, 'not_found', 'No existe.', { 'Cache-Control': 'no-cache' });
  await sendStatic(res, file, method === 'HEAD');
}

/** Crea el servidor sin ponerlo a escuchar: quien lo recibe llama a `listen`. */
export function createHttpServer(app: App, options: HttpOptions): Server {
  const resolveFile = createStaticResolver(options.webRoot);
  const allowedHosts = new Set((options.allowedHosts ?? DEFAULT_ALLOWED_HOSTS).map((h) => h.toLowerCase()));
  const server = createServer({ requireHostHeader: false }, (req, res) => {
    route({ app, allowedHosts, resolveFile, req, res }).catch(() => {
      if (res.headersSent) res.destroy();
      else sendError(res, 'internal_error', 'Error interno.');
    });
  });
  server.on('clientError', (_error, socket) => {
    if (!socket.writable) {
      socket.destroy();
      return;
    }
    const body = JSON.stringify({ error: { code: 'invalid_request', message: 'El pedido está mal formado.' } });
    const headers = { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': String(Buffer.byteLength(body)), Connection: 'close' };
    const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}`);
    socket.end(['HTTP/1.1 400 Bad Request', ...lines, '', body].join(CRLF));
  });
  return server;
}
