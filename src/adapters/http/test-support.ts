import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { connect as netConnect } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { App, Command } from '../../application/app.ts';
import type { FunnelReport } from '../../domain/funnel.ts';
import { ok } from '../../domain/result.ts';
import { createHttpServer } from './server.ts';

/** Apoyo de los tests del adapter: un App falso, un servidor real en puerto efímero y un cliente crudo. */

export type Calls = { readonly commands: Command[]; readonly funnels: unknown[]; readonly ids: string[] };

const emptyFunnel: FunnelReport = { steps: [], purchases: 0, revenueArs: 0, avgTicketArs: null, byCategory: [], redemption: { granted: 0, redeemed: 0, redeemers: 0 } };
const emptyPlayer = { customerId: 'c1', name: 'Agus' } as never;

export function fakeApp(overrides: Partial<App> = {}): { readonly app: App; readonly calls: Calls } {
  const calls: Calls = { commands: [], funnels: [], ids: [] };
  const app: App = {
    execute: async (command) => {
      calls.commands.push(command);
      return ok({ customerId: 'c1', events: [], player: emptyPlayer });
    },
    catalog: async () => ({ venues: [] }) as never,
    player: async (id) => {
      calls.ids.push(id);
      return ok(emptyPlayer);
    },
    seats: async (id) => {
      calls.ids.push(id);
      return ok({ maxSeats: 4, seats: [] } as never);
    },
    funnel: async (filter) => {
      calls.funnels.push(filter);
      return emptyFunnel;
    },
    segments: async () => ({ generatedAt: 1, summary: [], customers: [] }) as never,
    ...overrides,
  };
  return { app, calls };
}

export type Fixture = { readonly base: string; readonly port: number; readonly root: string; readonly outside: string };

/** Levanta el servidor sobre un `webRoot` temporal (con un archivo secreto afuera) y lo limpia al terminar. */
export async function withServer(app: App, run: (fx: Fixture) => Promise<void>, options: { readonly allowedHosts?: readonly string[] } = {}): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'mysterik-http-'));
  const root = join(dir, 'web');
  await mkdir(root);
  await writeFile(join(root, 'index.html'), '<h1>hola</h1>');
  await writeFile(join(dir, 'secret.txt'), 'SECRETO');
  const server = createHttpServer(app, { webRoot: root, ...options });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    await run({ base: `http://127.0.0.1:${port}`, port, root, outside: join(dir, 'secret.txt') });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
}

export type RawResponse = { readonly status: number; readonly headers: Record<string, string | string[] | undefined>; readonly body: string };

/** Pedido sin normalizar la ruta (fetch la normalizaría y taparía los intentos de escape). */
export function raw(port: number, method: string, path: string, headers?: Record<string, string>): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, ...(headers === undefined ? {} : { headers }) }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** Cuerpo JSON de una respuesta, sin tipo: los tests lo inspeccionan campo por campo. */
export async function bodyOf(res: Response): Promise<any> {
  return await res.json();
}

/** Escribe bytes crudos en un socket y devuelve todo lo que el servidor responde hasta que cierra. */
export function rawSocket(port: number, payload: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = netConnect({ host: '127.0.0.1', port }, () => socket.write(payload));
    const chunks: Buffer[] = [];
    socket.on('data', (c: Buffer) => chunks.push(c));
    socket.on('error', reject);
    socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}
