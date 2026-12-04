// W7a americano: the exact whist tables (design §5.2, OWNER 310, rulings 310, 321; rulebook RB7-A1–A4, A6, A10; rows
// X-AM-1, X-AM-2). For n ∈ EXACT_WHIST_SIZES players the schedule has every pair partner exactly once and oppose
// exactly twice: n − 1 rounds when n ≡ 0 (mod 4), n rounds when n ≡ 1 (mod 4), each player sitting out exactly once in
// the latter. Every prefix of it repeats no partnership, so a short night repeats nobody.
//
// Over player INDICES 0..n−1 only; `americano.ts` relabels index i to the i-th of the seeded order. Module-internal: not
// exported from the scheduling barrel.
//
// Source (no test determines the tables, so it is fixed here): a base round developed cyclically.
//   n ≡ 0 (mod 4): over Z_{n−1} plus ∞ (index n − 1); round r adds r to every finite element; n − 1 rounds.
//   n ≡ 1 (mod 4), n ≠ 9: over Z_n; round r adds r; n rounds. The base round omits 0, so element r sits in round r.
//   n = 9: over Z3 × Z3 (Z_9 has no such base round), element (a, b) is index 3a + b; round g adds (⌊g/3⌋, g mod 3)
//   componentwise. The base omits index 0, so index g sits in round g.
// A table [a, b, c, d] is a+c v b+d. The tests check the whist property by counting, not by reading this source.

/** One table: [a, b, c, d] means a+c v b+d. */
type WhistTable = readonly [number, number, number, number];

/** The 11 field sizes with an exact whist table (design §5.2, designer's call). */
export const EXACT_WHIST_SIZES: readonly number[] = [4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24];

/** ∞, the fixed point of an n ≡ 0 development; it maps to index n − 1. */
const INF = -1;

/** The base round per n (∞ written INF; n = 9 in indices 3a + b). */
const BASE: ReadonlyMap<number, readonly WhistTable[]> = new Map<number, readonly WhistTable[]>([
  [4, [[0, 1, INF, 2]]],
  [5, [[1, 2, 4, 3]]],
  [8, [[0, 5, 3, 6], [1, 2, INF, 4]]],
  [9, [[1, 3, 2, 6], [4, 5, 8, 7]]],
  [12, [[0, 9, 10, 3], [1, 7, 5, 4], [2, 6, INF, 8]]],
  [13, [[1, 10, 5, 8], [2, 4, 3, 11], [6, 7, 9, 12]]],
  [16, [[0, 2, 11, 10], [1, 6, 14, 3], [4, 12, 13, 7], [5, 9, INF, 8]]],
  [17, [[1, 3, 12, 5], [2, 6, 14, 13], [4, 9, 7, 10], [8, 11, 16, 15]]],
  [20, [[0, 10, 12, 15], [1, 2, INF, 6], [3, 11, 4, 9], [5, 18, 16, 8], [7, 14, 13, 17]]],
  [21, [[1, 11, 13, 16], [2, 10, 3, 7], [4, 8, 14, 12], [5, 17, 18, 19], [6, 9, 20, 15]]],
  [24, [[0, 21, 22, 12], [1, 15, 18, INF], [2, 19, 4, 9], [3, 5, 11, 16], [6, 14, 10, 7], [8, 17, 13, 20]]],
]);

/** Round `r` of the development of element `x` for field size `n`. */
function develop(n: number, x: number, r: number): number {
  if (n % 4 === 0) return x === INF ? n - 1 : (x + r) % (n - 1);
  if (n === 9) return 3 * ((Math.floor(x / 3) + Math.floor(r / 3)) % 3) + ((x % 3) + (r % 3)) % 3;
  return (x + r) % n;
}

/**
 * The full exact whist schedule over player indices 0..n−1, round by round, or `null` when n is not one of
 * EXACT_WHIST_SIZES. Each table [a, b, c, d] means a+c v b+d. A fresh array on every call (pure data).
 */
export function whistRounds(n: number): readonly (readonly [number, number, number, number])[][] | null {
  const base = BASE.get(n);
  if (base === undefined) return null;
  const length = n % 4 === 0 ? n - 1 : n;
  const rounds: (readonly [number, number, number, number])[][] = [];
  for (let r = 0; r < length; r++) {
    rounds.push(base.map(([a, b, c, d]) => [develop(n, a, r), develop(n, b, r), develop(n, c, r), develop(n, d, r)] as const));
  }
  return rounds;
}
