import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { EventStore } from '../../application/ports.ts';
import type { DomainEvent, StoredEvent } from '../../domain/events.ts';
import { err, ok } from '../../domain/result.ts';

/**
 * Contrato del puerto EventStore: cada oración de su comentario es un test.
 * Se registra con la fábrica de cada adapter, así los dos pasan EXACTAMENTE los mismos tests.
 */

export const registered = (customerId: string, at: number): DomainEvent => ({ type: 'CustomerRegistered', customerId, at, name: `Cliente ${customerId}` });

const purchase = (customerId: string, at: number): DomainEvent => ({
  type: 'PurchaseMade',
  customerId,
  at,
  venueId: 'v1',
  category: 'bar',
  itemId: 'entrada',
  amountArs: 5_000,
  pointsEarned: 50,
});

const seats = (customerId: string, at: number): DomainEvent => ({
  type: 'SeatsReserved',
  customerId,
  at,
  sessionId: 's1',
  venueId: 'v1',
  seatIds: ['A1', 'A2'],
});

/** Un evento que no se puede guardar: leer una propiedad falla. Sirve para romper una escritura a mitad de camino. */
function poisoned(): DomainEvent {
  const event = { ...registered('mala', 3) };
  Object.defineProperty(event, 'name', {
    enumerable: true,
    get(): string {
      throw new Error('no se puede guardar');
    },
  });
  return event;
}

type Mutable = { seatIds: string[]; at: number };

/** Agrega `events` sin mirar lo que ya hay: una transacción cuyo decide los devuelve tal cual. */
export const put = (store: EventStore, events: readonly DomainEvent[]) => store.transact(() => ok(events));

export function eventStoreContract(name: string, create: () => EventStore | Promise<EventStore>): void {
  describe(`contrato EventStore: ${name}`, () => {
    test('un log vacío se lee como lista vacía', async () => {
      const store = await create();
      assert.deepEqual(await store.readAll(), []);
    });

    test('transact asigna seq desde 1 y consecutivos, y devuelve los eventos guardados', async () => {
      const store = await create();
      const first = await put(store, [registered('c1', 1), purchase('c1', 2)]);
      assert.deepEqual(first, { ok: true, value: [{ ...registered('c1', 1), seq: 1 }, { ...purchase('c1', 2), seq: 2 }] });
      const second = await put(store, [seats('c1', 3)]);
      assert.deepEqual(second, { ok: true, value: [{ ...seats('c1', 3), seq: 3 }] });
    });

    test('readAll devuelve todo por seq ascendente, con los eventos idénticos a los escritos', async () => {
      const store = await create();
      await put(store, [registered('c1', 1)]);
      await put(store, [seats('c1', 2), purchase('c1', 3)]);
      assert.deepEqual(await store.readAll(), [
        { ...registered('c1', 1), seq: 1 },
        { ...seats('c1', 2), seq: 2 },
        { ...purchase('c1', 3), seq: 3 },
      ]);
    });

    test('con el log vacío, decide recibe una lista vacía', async () => {
      const store = await create();
      let seen: readonly StoredEvent[] | null = null;
      await store.transact((events) => {
        seen = events;
        return ok([]);
      });
      assert.deepEqual(seen, []);
    });

    test('decide recibe exactamente los eventos guardados, por seq ascendente', async () => {
      const store = await create();
      await put(store, [registered('c1', 1), purchase('c1', 2)]);
      await put(store, [seats('c1', 3)]);
      let seen: readonly StoredEvent[] = [];
      await store.transact((events) => {
        seen = events;
        return ok([]);
      });
      assert.deepEqual(seen, await store.readAll());
      assert.deepEqual(seen.map((event) => event.seq), [1, 2, 3]);
    });

    test('los seq nuevos siguen del último guardado, en transacciones sucesivas', async () => {
      const store = await create();
      await put(store, [registered('c1', 1)]);
      const next = await store.transact((events) => ok([purchase('c1', events.length + 1)]));
      assert.deepEqual(next, { ok: true, value: [{ ...purchase('c1', 2), seq: 2 }] });
    });

    test('si decide devuelve un error, no escribe nada y devuelve ese error tal cual', async () => {
      const store = await create();
      await put(store, [registered('c1', 1)]);
      const failure = { code: 'seat_taken', message: 'ocupada' };
      const result = await store.transact(() => err(failure));
      assert.deepEqual(result, { ok: false, error: failure });
      assert.deepEqual(await store.readAll(), [{ ...registered('c1', 1), seq: 1 }]);
    });

    test('con una lista vacía no escribe nada y devuelve []', async () => {
      const store = await create();
      assert.deepEqual(await put(store, []), { ok: true, value: [] });
      assert.deepEqual(await store.readAll(), []);
      await put(store, [registered('c1', 1)]);
      assert.deepEqual(await put(store, []), { ok: true, value: [] });
      assert.equal((await store.readAll()).length, 1);
    });

    test('todo o nada: si un evento de la lista no se puede guardar, no queda ninguno escrito', async () => {
      const store = await create();
      await put(store, [registered('c1', 1)]);
      await assert.rejects(put(store, [purchase('c1', 2), poisoned(), seats('c1', 4)]));
      assert.deepEqual(await store.readAll(), [{ ...registered('c1', 1), seq: 1 }]);
      const retry = await put(store, [purchase('c1', 2)]);
      assert.deepEqual(retry, { ok: true, value: [{ ...purchase('c1', 2), seq: 2 }] });
    });

    test('si decide lanza una excepción, se propaga y no queda nada escrito', async () => {
      const store = await create();
      await put(store, [registered('c1', 1)]);
      await assert.rejects(
        store.transact(() => {
          throw new Error('bug en decide');
        }),
        /bug en decide/,
      );
      assert.deepEqual(await store.readAll(), [{ ...registered('c1', 1), seq: 1 }]);
      assert.equal((await put(store, [purchase('c1', 2)])).ok, true);
    });

    test('lo que se lee es igual a lo que se escribió, evento por evento', async () => {
      const store = await create();
      const written = [registered('c1', 1), seats('c1', 2), purchase('c1', 3)];
      await put(store, written);
      const read = await store.readAll();
      assert.deepEqual(read.map(({ seq: _seq, ...event }) => event), written);
    });

    test('modificar el evento después de entregarlo a transact no altera el log', async () => {
      const store = await create();
      const event = seats('c1', 1);
      await put(store, [event]);
      (event as unknown as Mutable).seatIds.push('Z9');
      (event as unknown as Mutable).at = 999;
      assert.deepEqual(await store.readAll(), [{ ...seats('c1', 1), seq: 1 }]);
    });

    test('modificar lo que devuelve transact o readAll no altera el log', async () => {
      const store = await create();
      const stored = await put(store, [seats('c1', 1)]);
      assert.equal(stored.ok, true);
      if (stored.ok) {
        const first = stored.value[0] as unknown as Mutable;
        first.seatIds.push('Z9');
        first.at = 999;
      }
      const read = (await store.readAll()) as unknown as Mutable[];
      read[0]?.seatIds.push('Y8');
      if (read[0]) read[0].at = 555;
      read.pop();
      assert.deepEqual(await store.readAll(), [{ ...seats('c1', 1), seq: 1 }]);
    });

    test('modificar lo que recibe decide no altera el log', async () => {
      const store = await create();
      await put(store, [seats('c1', 1)]);
      await store.transact((events) => {
        const first = events[0] as unknown as Mutable;
        first.seatIds.push('Q7');
        first.at = 777;
        return ok([]);
      });
      assert.deepEqual(await store.readAll(), [{ ...seats('c1', 1), seq: 1 }]);
    });

    test('dos lecturas seguidas dan el mismo contenido sin compartir objetos', async () => {
      const store = await create();
      await put(store, [registered('c1', 1)]);
      const a = await store.readAll();
      const b = await store.readAll();
      assert.deepEqual(a, b);
      assert.notEqual(a[0], b[0]);
    });

    test('transacciones concurrentes: cada decide ve lo que dejó la anterior', async () => {
      const store = await create();
      const seen: number[] = [];
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          store.transact((events) => {
            seen.push(events.length);
            return ok([registered(`c${i}`, i)]);
          }),
        ),
      );
      assert.equal(results.every((r) => r.ok), true);
      assert.deepEqual([...seen].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      assert.deepEqual((await store.readAll()).map((e) => e.seq), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });
  });
}
