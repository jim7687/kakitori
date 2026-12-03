// Random choices take the generator as a parameter so that tests can replay a sequence.

export type Rng = () => number;

export const pick = <T>(items: readonly T[], rng: Rng = Math.random): T => items[Math.floor(rng() * items.length)]!;

/** A shuffled copy. One draw per item, in order, then a stable sort: the same draws give the same order. */
export const shuffle = <T>(items: readonly T[], rng: Rng = Math.random): T[] =>
  items
    .map((x) => [rng(), x] as const)
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
