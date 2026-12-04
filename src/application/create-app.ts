import { domainError } from '../domain/errors.ts';
import type { DomainError } from '../domain/errors.ts';
import type { StoredEvent } from '../domain/events.ts';
import { computeFunnel } from '../domain/funnel.ts';
import { err, ok } from '../domain/result.ts';
import type { Result } from '../domain/result.ts';
import type { App, AppDeps, Command, CommandOutcome } from './app.ts';
import { decide } from './decide.ts';
import { buildPlayerView, buildSeatView, buildSegmentsReport } from './views.ts';

/** Arma la aplicación: lee el log, decide con el dominio, guarda en una sola transacción del store y arma las vistas. */
export function createApp(deps: AppDeps): App {
  const { catalog, store, clock, ids } = deps;

  async function execute(command: Command): Promise<Result<CommandOutcome, DomainError>> {
    const now = clock.now();
    const newId = ids.next();
    let seen: readonly StoredEvent[] = [];
    let customerId = '';
    const saved = await store.transact((events) => {
      const decision = decide(command, { catalog, events, now, newId });
      if (!decision.ok) return decision;
      seen = events;
      customerId = decision.value.customerId;
      return ok(decision.value.events);
    });
    if (!saved.ok) return saved;
    const player = buildPlayerView(catalog, [...seen, ...saved.value], customerId, now);
    if (!player.ok) return player;
    return ok({ customerId, events: saved.value, player: player.value });
  }

  return {
    execute,
    async catalog() {
      return catalog;
    },
    async player(customerId) {
      return buildPlayerView(catalog, await store.readAll(), customerId, clock.now());
    },
    async seats(sessionId) {
      const session = catalog.sessions.find((candidate) => candidate.id === sessionId);
      if (!session) return err(domainError('session_not_found', 'No existe una función con ese id.'));
      return ok(buildSeatView(session, await store.readAll()));
    },
    async funnel(filter) {
      return computeFunnel(await store.readAll(), filter);
    },
    async segments() {
      const events = await store.readAll();
      return buildSegmentsReport(events, clock.now());
    },
  };
}
