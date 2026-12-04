import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { SECURITY_HEADERS } from './respond.ts';

/** Archivos estáticos: solo lo que, resuelta la ruta y los enlaces, queda dentro de `webRoot`. */

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

export type StaticFile = { readonly path: string; readonly contentType: string; readonly size: number };

export type StaticResolver = (decodedPath: string) => Promise<StaticFile | null>;

/**
 * Decide la contención mirando solo el texto de la ruta, sin tocar `fs`: rechaza lo que podría salir de
 * `root` o nombrar una ruta de red, una unidad o un flujo alternativo. Ninguna llamada a `fs` puede recibir
 * una ruta que no haya pasado antes por acá.
 */
export function lexicalTarget(root: string, decodedPath: string): string | null {
  if (decodedPath.includes('\0') || decodedPath.includes('\\') || decodedPath.includes(':')) return null;
  if (decodedPath !== '/' && decodedPath.endsWith('/')) return null;
  const relative = decodedPath === '/' ? 'index.html' : decodedPath.slice(1);
  if (relative === '' || relative.startsWith('/')) return null;
  const target = resolve(root, relative);
  return target.startsWith(root + sep) ? target : null;
}

/**
 * Resolutor de estáticos de `webRoot` (se resuelve una sola vez). `decodedPath` ya está decodificado (empieza con `/`).
 * Primero decide la contención con la ruta como texto; recién después llama a `fs` y vuelve a comprobar tras los enlaces.
 */
export function createStaticResolver(webRoot: string): StaticResolver {
  const root = resolve(webRoot);
  let realRoot: Promise<string> | null = null;
  return async (decodedPath) => {
    const lexical = lexicalTarget(root, decodedPath);
    if (lexical === null) return null;
    const contentType = CONTENT_TYPES[extname(lexical).toLowerCase()];
    if (contentType === undefined) return null;
    try {
      realRoot ??= realpath(root);
      const base = await realRoot.catch((error: unknown) => {
        realRoot = null;
        throw error;
      });
      const target = await realpath(lexical);
      if (!target.startsWith(base + sep)) return null;
      const info = await stat(target);
      return info.isFile() ? { path: target, contentType, size: info.size } : null;
    } catch {
      return null;
    }
  };
}

/** Envía el archivo (sin cuerpo si es HEAD). Si falla a mitad de camino, corta la conexión. */
export async function sendStatic(res: ServerResponse, file: StaticFile, headOnly: boolean): Promise<void> {
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': file.contentType,
    'Content-Length': String(file.size),
    'Cache-Control': 'no-cache',
  });
  if (headOnly) {
    res.end();
    return;
  }
  try {
    await pipeline(createReadStream(file.path), res);
  } catch {
    res.destroy();
  }
}
