import type { Benefit, Catalog, Item, Mission, Objective, SeatSession, Venue } from '../domain/catalog.ts';

/**
 * Catálogo de EJEMPLO para el MVP 0.5. Precios, recompensas, butacas y beneficios son inventados para
 * poder probar el flujo: ningún lugar los confirmó. Las coordenadas de las plazas y del Sheraton salen
 * de OpenStreetMap (Nominatim, 2026-12-04); las de Martino Wines y Frankie vienen del index.html
 * anterior, sin verificar; la de La New Rock es un punto de ejemplo porque la fiesta no tiene sede fija.
 */

const plazaIndependencia: Venue = {
  id: 'plaza-independencia',
  name: 'Plaza Independencia',
  category: 'plaza',
  location: { lat: -32.8897243, lng: -68.8444983 },
  blurb: 'El centro de la ciudad. Acá pasa a buscarte la Trafic.',
};

const plazaEspana: Venue = {
  id: 'plaza-espana',
  name: 'Plaza España',
  category: 'plaza',
  location: { lat: -32.8929598, lng: -68.8420275 },
  blurb: 'Mayólicas, bancos y la parada de la Trafic para las noches largas.',
};

const martino: Venue = {
  id: 'martino-wines',
  name: 'Martino Wines',
  category: 'bodega',
  location: { lat: -33.0034, lng: -68.8687 },
  blurb: 'Bodega boutique con restaurante en Luján de Cuyo.',
};

const upstairs: Venue = {
  id: 'la-upstairs',
  name: 'La Upstairs',
  category: 'rooftop',
  location: { lat: -32.8921708, lng: -68.8376741 },
  blurb: 'Rooftop en el piso 17, con la ciudad y la cordillera de fondo.',
};

const frankie: Venue = {
  id: 'frankie-reserva',
  name: 'Frankie en La Reserva',
  category: 'bar',
  location: { lat: -32.8935, lng: -68.8385 },
  blurb: 'Patio cervecero, tapas y previa.',
};

const newRock: Venue = {
  id: 'la-new-rock',
  name: 'La New Rock',
  category: 'fiesta',
  location: { lat: -32.895, lng: -68.845 },
  blurb: 'Fiesta de rock y pop. La sede cambia en cada edición: este punto es de ejemplo.',
};

const venues: readonly Venue[] = [plazaIndependencia, plazaEspana, martino, upstairs, frankie, newRock];

const items: readonly Item[] = [
  { id: 'cubierto-martino', venueId: martino.id, name: 'Cubierto: menú de pasos con maridaje', priceArs: 65_000 },
  { id: 'cata-martino', venueId: martino.id, name: 'Cata guiada de cepas de colección', priceArs: 28_000 },
  { id: 'trago-upstairs', venueId: upstairs.id, name: 'Trago de autor', priceArs: 9_000 },
  { id: 'pinta-frankie', venueId: frankie.id, name: 'Pinta tirada', priceArs: 4_500 },
  { id: 'burger-frankie', venueId: frankie.id, name: 'Burger casera', priceArs: 11_000 },
  { id: 'entrada-new-rock', venueId: newRock.id, name: 'Entrada general', priceArs: 15_000 },
];

const sessions: readonly SeatSession[] = [
  {
    id: 'upstairs-sabado',
    venueId: upstairs.id,
    label: 'Sábado · Noche en la terraza',
    rows: [
      { row: 'A', seats: 6, zone: 'vip', priceArs: 30_000 },
      { row: 'B', seats: 8, zone: 'vip', priceArs: 30_000 },
      { row: 'C', seats: 8, zone: 'general', priceArs: 18_000 },
      { row: 'D', seats: 8, zone: 'general', priceArs: 18_000 },
    ],
  },
  {
    id: 'newrock-proxima',
    venueId: newRock.id,
    label: 'Próxima edición · Sector con butacas',
    rows: [
      { row: 'A', seats: 8, zone: 'vip', priceArs: 25_000 },
      { row: 'B', seats: 8, zone: 'vip', priceArs: 25_000 },
      { row: 'C', seats: 10, zone: 'general', priceArs: 12_000 },
    ],
  },
  {
    id: 'martino-sunset',
    venueId: martino.id,
    label: 'Sunset entre viñedos · Mesas',
    rows: [
      { row: 'A', seats: 4, zone: 'vip', priceArs: 40_000 },
      { row: 'B', seats: 6, zone: 'general', priceArs: 22_000 },
    ],
  },
];

const benefits: readonly Benefit[] = [
  {
    id: 'trafic-bonificada',
    title: 'Traslado en Trafic bonificado',
    description: 'Un viaje de ida a la fiesta sin cargo.',
    venueId: newRock.id,
    category: 'fiesta',
    costPoints: null,
  },
  {
    id: 'descorche-martino',
    title: 'Descorche sin cargo',
    description: 'Llevá tu botella y descorchala en la mesa.',
    venueId: martino.id,
    category: 'bodega',
    costPoints: null,
  },
  {
    id: 'copa-bienvenida-martino',
    title: 'Copa de bienvenida',
    description: 'Una copa de la casa al llegar.',
    venueId: martino.id,
    category: 'bodega',
    costPoints: 40,
  },
  {
    id: 'trago-cortesia-upstairs',
    title: 'Trago de cortesía',
    description: 'Un trago de autor a elección.',
    venueId: upstairs.id,
    category: 'rooftop',
    costPoints: 30,
  },
  {
    id: 'acceso-sin-fila-new-rock',
    title: 'Acceso sin fila',
    description: 'Entrás por el acceso rápido.',
    venueId: newRock.id,
    category: 'fiesta',
    costPoints: 25,
  },
  {
    id: 'dos-por-uno-frankie',
    title: '2x1 en pintas',
    description: 'Pedís una pinta y te llevás dos.',
    venueId: frankie.id,
    category: 'bar',
    costPoints: 15,
  },
];

/** Segundos de espera de la Trafic. Cortos a propósito: es una demo. */
const TRAFIC_WAIT_SECONDS = 20;

const arrive = (venue: Venue, radiusM: number, hint: string): Objective => ({
  kind: 'arrive',
  venueId: venue.id,
  location: venue.location,
  radiusM,
  hint,
});

const waitAt = (venue: Venue, radiusM: number, seconds: number, hint: string): Objective => ({
  kind: 'wait',
  venueId: venue.id,
  location: venue.location,
  radiusM,
  seconds,
  hint,
});

const missions: readonly Mission[] = [
  {
    id: 'la-previa',
    title: 'La Previa',
    brief: 'La noche arranca en la plaza. Llegá a Plaza Independencia y esperá la Trafic sin alejarte.',
    category: 'fiesta',
    venueId: plazaIndependencia.id,
    minLevel: 1,
    objectives: [
      arrive(plazaIndependencia, 120, 'Andá a Plaza Independencia'),
      waitAt(plazaIndependencia, 120, TRAFIC_WAIT_SECONDS, 'Esperá la Trafic sin salir de la plaza'),
    ],
    reward: { xp: 60, points: 10, benefitId: 'trafic-bonificada' },
  },
  {
    id: 'ronda-en-frankie',
    title: 'Ronda en Frankie',
    brief: 'Toda historia empieza con una pinta. Pasá por Frankie y pedí la primera.',
    category: 'bar',
    venueId: frankie.id,
    minLevel: 1,
    objectives: [
      arrive(frankie, 80, 'Andá a Frankie en La Reserva'),
      { kind: 'purchase', itemId: 'pinta-frankie', hint: 'Comprá una pinta tirada' },
    ],
    reward: { xp: 50, points: 5, benefitId: null },
  },
  {
    id: 'el-cubierto',
    title: 'El Cubierto',
    brief: 'En Luján de Cuyo hay una mesa con tu nombre. Llegá a Martino Wines y comprá tu cubierto.',
    category: 'bodega',
    venueId: martino.id,
    minLevel: 2,
    objectives: [
      arrive(martino, 150, 'Andá a Martino Wines'),
      { kind: 'purchase', itemId: 'cubierto-martino', hint: 'Comprá un cubierto del menú de pasos' },
    ],
    reward: { xp: 120, points: 30, benefitId: 'descorche-martino' },
  },
  {
    id: 'butacas-en-las-alturas',
    title: 'Butacas en las Alturas',
    brief: 'El piso 17 se llena rápido. Elegí tus butacas para el sábado y subí a la terraza.',
    category: 'rooftop',
    venueId: upstairs.id,
    minLevel: 2,
    objectives: [
      { kind: 'reserve_seats', sessionId: 'upstairs-sabado', minSeats: 2, hint: 'Reservá al menos 2 butacas juntas para el sábado' },
      arrive(upstairs, 80, 'Subí a La Upstairs'),
    ],
    reward: { xp: 100, points: 20, benefitId: 'trago-cortesia-upstairs' },
  },
  {
    id: 'la-noche-mas-larga',
    title: 'La Noche Más Larga',
    brief: 'Plaza, Trafic, fiesta. Hacé el recorrido completo hasta La New Rock y entrá.',
    category: 'fiesta',
    venueId: newRock.id,
    minLevel: 3,
    objectives: [
      arrive(plazaEspana, 120, 'Andá a Plaza España'),
      waitAt(plazaEspana, 120, TRAFIC_WAIT_SECONDS, 'Esperá la Trafic sin salir de la plaza'),
      arrive(newRock, 150, 'Bajate en La New Rock'),
      { kind: 'purchase', itemId: 'entrada-new-rock', hint: 'Comprá tu entrada' },
    ],
    reward: { xp: 200, points: 40, benefitId: 'acceso-sin-fila-new-rock' },
  },
];

export const MENDOZA_CATALOG: Catalog = { venues, items, missions, benefits, sessions };
