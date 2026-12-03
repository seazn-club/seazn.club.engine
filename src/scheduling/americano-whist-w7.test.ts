// W7a exact whist tables for americano — rulebook RB7-A1–A4, A6, A10; design §5.2 (OWNER 310, rulings 310, 321); rows
// X-AM-1 and X-AM-2 (rules/cross-sport.md). Index level only: T4's `generateAmericano` tests carry the same ids through the
// call (preflight F2). Every expectation comes from the rulebook text, never from americano-whist.ts:
//   - a table [a, b, c, d] is a+c v b+d: partners {a,c} and {b,d}; opponents a–b, a–d, c–b, c–d;
//   - whist (RB7-A2): every unordered pair of the n players partners exactly once and opposes exactly twice;
//   - n−1 rounds when n ≡ 0 (mod 4), n rounds when n ≡ 1 (mod 4), ⌊n/4⌋ tables a round (RB7-A3, A4);
//   - n ≡ 1: each player sits out exactly once; n ≡ 0: nobody sits (RB7-A4, A10);
//   - every prefix of the schedule repeats no partnership (RB7-A6).
// The checker below counts partners and opponents itself from the raw tables.
import { describe, expect, it } from "vitest";
import { EXACT_WHIST_SIZES, whistRounds } from "./americano-whist.ts";

type Table = readonly [number, number, number, number];
type Schedule = readonly (readonly Table[])[];

// RB7-A3/A4: distinct partner pairs = C(n, 2) = n(n−1)/2, written out as the rulebook numbers.
const PAIRS: ReadonlyMap<number, number> = new Map([
  [4, 6], //  4·3/2
  [5, 10], //  5·4/2
  [8, 28], //  8·7/2
  [9, 36], //  9·8/2
  [12, 66], // 12·11/2
  [13, 78], // 13·12/2
  [16, 120], // 16·15/2
  [17, 136], // 17·16/2
  [20, 190], // 20·19/2
  [21, 210], // 21·20/2
  [24, 276], // 24·23/2
]);

/** Full length per the rulebook: n − 1 rounds (n ≡ 0 mod 4) or n rounds (n ≡ 1 mod 4) (RB7-A3, A4). */
const fullLength = (n: number): number => (n % 4 === 0 ? n - 1 : n);

const key = (x: number, y: number): string => (x < y ? `${x}-${y}` : `${y}-${x}`);

function scheduleOf(n: number): Schedule {
  const s = whistRounds(n);
  if (s === null) throw new Error(`whistRounds(${n}) is null`);
  return s;
}

/** Partner and opponent counts per unordered pair over the first `upTo` rounds, counted from the raw tables. */
function tally(schedule: Schedule, upTo = schedule.length): { partners: Map<string, number>; opponents: Map<string, number> } {
  const partners = new Map<string, number>();
  const opponents = new Map<string, number>();
  const bump = (m: Map<string, number>, x: number, y: number): void => {
    m.set(key(x, y), (m.get(key(x, y)) ?? 0) + 1);
  };
  for (const round of schedule.slice(0, upTo)) {
    for (const [a, b, c, d] of round) {
      bump(partners, a, c);
      bump(partners, b, d);
      for (const x of [a, c]) for (const y of [b, d]) bump(opponents, x, y);
    }
  }
  return { partners, opponents };
}

/** Every unordered pair {i, j} of 0..n−1 with its partner and opposition counts; returns the pairs that break whist. */
function whistViolations(n: number, schedule: Schedule): { checked: number; bad: string[] } {
  const { partners, opponents } = tally(schedule);
  const bad: string[] = [];
  let checked = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      checked++;
      const p = partners.get(key(i, j)) ?? 0;
      const o = opponents.get(key(i, j)) ?? 0;
      if (p !== 1 || o !== 2) bad.push(`${i}-${j}: partners ${p}, opposes ${o}`);
    }
  }
  // no pair outside 0..n−1 may appear at all
  for (const k of [...partners.keys(), ...opponents.keys()]) {
    const [x, y] = k.split("-").map(Number) as [number, number];
    if (!(x >= 0 && y < n && x !== y)) bad.push(`out of range ${k}`);
  }
  return { checked, bad };
}

/** RB7-A10 legality: every seat an integer index in 0..n−1, nobody twice in a round; returns who sits. */
function roundProblems(n: number, round: readonly Table[]): { problems: string[]; sitting: number[] } {
  const problems: string[] = [];
  const seated = new Set<number>();
  for (const t of round) {
    const seats = (t as readonly number[]).length; // the type says 4; the runtime value is what is checked
    if (seats !== 4) problems.push(`table of ${seats}`);
    for (const x of t) {
      if (!Number.isInteger(x) || x < 0 || x >= n) problems.push(`bad index ${x}`);
      if (seated.has(x)) problems.push(`${x} seated twice`);
      seated.add(x);
    }
  }
  const sitting: number[] = [];
  for (let i = 0; i < n; i++) if (!seated.has(i)) sitting.push(i);
  return { problems, sitting };
}

describe("X-AM-1 exact whist tables (index level)", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-1 RB7-A1: outside the 11 sizes there is no table (0, 3, 6, 25 and non-integers are null); EXACT_WHIST_SIZES lists the 11", () => {
    for (const n of [0, 3, 6, 25, -4, 4.5, Number.NaN]) expect(whistRounds(n), String(n)).toBeNull();
    expect(EXACT_WHIST_SIZES).toHaveLength(11);
    // design §5.2: n ∈ {4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24} (designer's call)
    expect([...EXACT_WHIST_SIZES]).toEqual([4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24]);
    for (const n of EXACT_WHIST_SIZES) expect(whistRounds(n), String(n)).not.toBeNull();
  });

  for (const n of [4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24]) {
    const pairs = PAIRS.get(n)!;
    it(`X-AM-1 RB7-A2 RB7-A3 RB7-A4: n=${n} runs ${fullLength(n)} rounds of ${Math.floor(n / 4)} tables; all ${pairs} pairs partner once and oppose twice`, () => {
      const s = scheduleOf(n);
      expect(s).toHaveLength(fullLength(n));
      for (const round of s) expect(round).toHaveLength(Math.floor(n / 4));
      const { partners } = tally(s);
      expect(partners.size).toBe(pairs);
      const { checked, bad } = whistViolations(n, s);
      expect(checked).toBe(pairs); // anti-vacuity: C(n, 2) pairs checked
      expect(bad).toEqual([]);
      if (n % 4 === 1) {
        // RB7-A4: n ≡ 1, each index sits exactly once across the n rounds
        const sits = new Map<number, number>();
        for (const round of s) for (const x of roundProblems(n, round).sitting) sits.set(x, (sits.get(x) ?? 0) + 1);
        expect(sits.size).toBe(n);
        for (let i = 0; i < n; i++) expect(sits.get(i), `index ${i} sits`).toBe(1);
      }
    });
  }

  it("X-AM-1 RB7-A2: across the 11 sizes 1 156 pairs are checked and none breaks whist", () => {
    // Σ n(n−1)/2 = 6+10+28+36+66+78+120+136+190+210+276 = 1 156
    let total = 0;
    const bad: string[] = [];
    for (const n of EXACT_WHIST_SIZES) {
      const r = whistViolations(n, scheduleOf(n));
      total += r.checked;
      bad.push(...r.bad.map((b) => `n=${n} ${b}`));
    }
    expect(total).toBe(1156);
    expect(bad).toEqual([]);
  });

  it("X-AM-1 RB7-A10: every round is legal (each index at most once, in 0..n−1); n ≡ 0 sits nobody, n ≡ 1 sits exactly one", () => {
    let rounds = 0;
    const problems: string[] = [];
    for (const n of EXACT_WHIST_SIZES) {
      for (const [r, round] of scheduleOf(n).entries()) {
        rounds++;
        const { problems: p, sitting } = roundProblems(n, round);
        problems.push(...p.map((x) => `n=${n} r=${r} ${x}`));
        // n ≡ 0: 4·(n/4) = n seats, nobody sits; n ≡ 1: 4·⌊n/4⌋ = n − 1 seats, one sits
        if (sitting.length !== n % 4) problems.push(`n=${n} r=${r} sits ${sitting.length}`);
      }
    }
    // anti-vacuity: Σ full lengths = 3+5+7+9+11+13+15+17+19+21+23 = 143 rounds
    expect(rounds).toBe(143);
    expect(problems).toEqual([]);
  });

  it("X-AM-1 RB7-A3: 8 players reach all 28 partner pairs in 7 rounds", () => {
    // differential: today 8 players reach 21/28 partner pairs (design §5.2 sim)
    const { partners } = tally(scheduleOf(8));
    expect(partners.size).toBe(28); // 8·7/2
    expect([...partners.values()].every((v) => v === 1)).toBe(true);
  });

  it("X-AM-1: a second call returns the same tables, and editing one result does not reach the next", () => {
    for (const n of EXACT_WHIST_SIZES) {
      const first = whistRounds(n)!;
      const pristine = structuredClone(first);
      expect(whistRounds(n)).toEqual(first);
      (first[0] as Table[])[0] = [0, 0, 0, 0];
      expect(whistRounds(n), `n=${n} after editing an earlier result`).toEqual(pristine);
    }
  });
});

describe("X-AM-2 every prefix of an exact schedule repeats no partner", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-2 RB7-A6: for every n and every prefix R = 1 … full length, zero repeat partners (143 prefixes)", () => {
    let prefixes = 0;
    const repeats: string[] = [];
    for (const n of EXACT_WHIST_SIZES) {
      const s = scheduleOf(n);
      for (let r = 1; r <= fullLength(n); r++) {
        prefixes++;
        const { partners } = tally(s, r);
        for (const [k, v] of partners) if (v > 1) repeats.push(`n=${n} R=${r} ${k}×${v}`);
        // a prefix of R rounds holds R·⌊n/4⌋·2 partnerships, all distinct
        if (partners.size !== r * Math.floor(n / 4) * 2) repeats.push(`n=${n} R=${r} distinct ${partners.size}`);
      }
    }
    // anti-vacuity: 3+5+7+9+11+13+15+17+19+21+23 = 143 prefixes
    expect(prefixes).toBe(143);
    expect(repeats).toEqual([]);
  });
});
