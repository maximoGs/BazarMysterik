/** Generador pseudoaleatorio con semilla (mulberry32). Mismo seed, misma secuencia, en cualquier máquina. */
export type Rng = {
  /** Número en [0, 1). */
  float(): number;
  /** Entero en [min, max], ambos incluidos. */
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** Elige según pesos; un peso 0 nunca sale. Con todos los pesos en 0 elige el primero. */
  weighted<T>(options: readonly (readonly [T, number])[]): T;
  /** Copia mezclada (Fisher-Yates); no toca el original. */
  shuffle<T>(items: readonly T[]): T[];
  /** Un generador nuevo e independiente, derivado de este. */
  fork(): Rng;
};

export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const float = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min: number, max: number): number => min + Math.floor(float() * (max - min + 1));
  const rng: Rng = {
    float,
    int,
    chance: (probability) => float() < probability,
    pick<T>(items: readonly T[]): T {
      return items[int(0, items.length - 1)] as T;
    },
    weighted<T>(options: readonly (readonly [T, number])[]): T {
      const total = options.reduce((sum, [, weight]) => sum + weight, 0);
      let roll = float() * total;
      for (const [value, weight] of options) {
        if (weight <= 0) continue;
        if (roll < weight) return value;
        roll -= weight;
      }
      return (options.find(([, weight]) => weight > 0) ?? options[0])?.[0] as T;
    },
    shuffle<T>(items: readonly T[]): T[] {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = int(0, i);
        [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
      }
      return copy;
    },
    fork: () => createRng(Math.floor(float() * 4_294_967_296)),
  };
  return rng;
}
