/**
 * Catálogo: datos de referencia que no cambian por acción del cliente.
 * Acá solo hay tipos; el contenido de ejemplo vive en src/seed.
 */

export const CATEGORIES = ['bodega', 'fiesta', 'rooftop', 'bar', 'plaza'] as const;
export type Category = (typeof CATEGORIES)[number];

export type GeoPoint = { readonly lat: number; readonly lng: number };

export type Venue = {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  readonly location: GeoPoint;
  readonly blurb: string;
};

/** Algo que se puede comprar en un lugar. Los montos son pesos enteros. */
export type Item = {
  readonly id: string;
  readonly venueId: string;
  readonly name: string;
  readonly priceArs: number;
};

/**
 * Paso de una misión. Cada objetivo es autocontenido: trae la ubicación o el id que necesita
 * para evaluarse, así las decisiones del dominio no consultan el catálogo.
 * `hint` es el texto que el HUD le muestra al jugador.
 */
export type Objective =
  | { readonly kind: 'arrive'; readonly venueId: string; readonly location: GeoPoint; readonly radiusM: number; readonly hint: string }
  | { readonly kind: 'wait'; readonly venueId: string; readonly location: GeoPoint; readonly radiusM: number; readonly seconds: number; readonly hint: string }
  | { readonly kind: 'purchase'; readonly itemId: string; readonly hint: string }
  | { readonly kind: 'reserve_seats'; readonly sessionId: string; readonly minSeats: number; readonly hint: string };

export type ObjectiveKind = Objective['kind'];

export type Reward = {
  readonly xp: number;
  readonly points: number;
  readonly benefitId: string | null;
};

export type Mission = {
  readonly id: string;
  readonly title: string;
  readonly brief: string;
  /** Categoría de consumo a la que apunta la misión; alimenta el embudo y las preferencias. */
  readonly category: Category;
  /** Lugar donde se dibuja la marca de la misión en el mapa. */
  readonly venueId: string;
  readonly minLevel: number;
  /** Al menos un objetivo. Se cumplen en orden. */
  readonly objectives: readonly Objective[];
  readonly reward: Reward;
};

export type Benefit = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly venueId: string;
  readonly category: Category;
  /** Puntos que cuesta reclamarlo desde la wallet. null: solo se obtiene como recompensa de misión. */
  readonly costPoints: number | null;
};

export type Zone = 'vip' | 'general';

export type SeatRow = {
  readonly row: string;
  readonly seats: number;
  readonly zone: Zone;
  readonly priceArs: number;
};

/** Función o turno de un lugar con butacas numeradas, como una sala de cine. */
export type SeatSession = {
  readonly id: string;
  readonly venueId: string;
  readonly label: string;
  readonly rows: readonly SeatRow[];
};

export type Catalog = {
  readonly venues: readonly Venue[];
  readonly items: readonly Item[];
  readonly missions: readonly Mission[];
  readonly benefits: readonly Benefit[];
  readonly sessions: readonly SeatSession[];
};
