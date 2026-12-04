import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATEGORIES } from '../src/domain/catalog.ts';
import { MAX_SEATS_PER_RESERVATION } from '../src/domain/seating.ts';
import { LEVELS } from '../src/domain/wallet.ts';
import { MENDOZA_CATALOG as catalog } from '../src/seed/mendoza.ts';

/** Integridad del catálogo de ejemplo: cada referencia apunta a algo que existe. */

const ids = (list: readonly { readonly id: string }[]): string[] => list.map((entry) => entry.id);
const isPositiveInt = (n: number): boolean => Number.isInteger(n) && n > 0;

const venueById = new Map(catalog.venues.map((venue) => [venue.id, venue]));
const itemIds = new Set(ids(catalog.items));
const sessionIds = new Set(ids(catalog.sessions));
const benefitById = new Map(catalog.benefits.map((benefit) => [benefit.id, benefit]));

test('los ids no se repiten dentro de cada colección', () => {
  for (const list of [catalog.venues, catalog.items, catalog.missions, catalog.benefits, catalog.sessions]) {
    assert.equal(new Set(ids(list)).size, list.length);
  }
});

test('lugares: categoría conocida y coordenadas dentro de Mendoza', () => {
  for (const venue of catalog.venues) {
    assert.ok(CATEGORIES.includes(venue.category), venue.id);
    assert.ok(venue.location.lat < -32.5 && venue.location.lat > -33.5, `${venue.id}: latitud`);
    assert.ok(venue.location.lng < -68.5 && venue.location.lng > -69.2, `${venue.id}: longitud`);
  }
});

test('ítems: lugar existente y precio en pesos enteros', () => {
  for (const item of catalog.items) {
    assert.ok(venueById.has(item.venueId), item.id);
    assert.ok(isPositiveInt(item.priceArs), item.id);
  }
});

test('sesiones: lugar existente, filas únicas y precios enteros', () => {
  for (const session of catalog.sessions) {
    assert.ok(venueById.has(session.venueId), session.id);
    assert.ok(session.rows.length > 0, session.id);
    assert.equal(new Set(session.rows.map((row) => row.row)).size, session.rows.length, session.id);
    for (const row of session.rows) {
      assert.ok(isPositiveInt(row.seats) && isPositiveInt(row.priceArs), `${session.id}/${row.row}`);
    }
  }
});

test('beneficios: lugar existente y costo nulo o entero positivo', () => {
  for (const benefit of catalog.benefits) {
    assert.ok(venueById.has(benefit.venueId), benefit.id);
    assert.ok(benefit.costPoints === null || isPositiveInt(benefit.costPoints), benefit.id);
  }
});

test('misiones: referencias válidas y objetivos que se pueden cumplir', () => {
  const maxLevel = Math.max(...LEVELS.map((entry) => entry.level));
  for (const mission of catalog.missions) {
    assert.ok(venueById.has(mission.venueId), mission.id);
    assert.ok(mission.objectives.length > 0, mission.id);
    assert.ok(mission.minLevel >= 1 && mission.minLevel <= maxLevel, mission.id);
    assert.ok(Number.isInteger(mission.reward.xp) && mission.reward.xp >= 0, mission.id);
    assert.ok(Number.isInteger(mission.reward.points) && mission.reward.points >= 0, mission.id);
    if (mission.reward.benefitId !== null) {
      // El BenefitGranted de una misión lleva la categoría de la misión: tiene que ser la del beneficio.
      assert.equal(benefitById.get(mission.reward.benefitId)?.category, mission.category, mission.id);
    }

    for (const objective of mission.objectives) {
      assert.ok(objective.hint.length > 0, mission.id);
      if (objective.kind === 'arrive' || objective.kind === 'wait') {
        assert.deepEqual(objective.location, venueById.get(objective.venueId)?.location, mission.id);
        assert.ok(objective.radiusM > 0, mission.id);
      }
      if (objective.kind === 'wait') assert.ok(isPositiveInt(objective.seconds), mission.id);
      if (objective.kind === 'purchase') assert.ok(itemIds.has(objective.itemId), mission.id);
      if (objective.kind === 'reserve_seats') {
        assert.ok(sessionIds.has(objective.sessionId), mission.id);
        assert.ok(objective.minSeats >= 1 && objective.minSeats <= MAX_SEATS_PER_RESERVATION, mission.id);
      }
    }
  }
});

test('hay misiones para empezar y el nivel más alto que se pide es alcanzable', () => {
  assert.ok(catalog.missions.some((mission) => mission.minLevel === 1));

  // Jugando solo lo desbloqueado en cada vuelta, se llega a desbloquear todo.
  const minXpOf = (level: number): number => LEVELS.find((entry) => entry.level === level)?.minXp ?? Infinity;
  const done = new Set<string>();
  let xp = 0;
  for (;;) {
    const playable = catalog.missions.filter((mission) => !done.has(mission.id) && minXpOf(mission.minLevel) <= xp);
    if (playable.length === 0) break;
    for (const mission of playable) {
      done.add(mission.id);
      xp += mission.reward.xp;
    }
  }
  assert.equal(done.size, catalog.missions.length);
});
