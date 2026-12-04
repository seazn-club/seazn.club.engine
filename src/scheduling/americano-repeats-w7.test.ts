// W7a americano: fewest repeats — design §5.2, calls 18, 23 (OWNER 310, 325); rulebook RB7-A5, A5a, A6, E4; §12 row "12
// players, 2 courts"; rows X-AM-3, X-AM-12 (rules/cross-sport.md). n = 4…31 here; n = 32 is americano-repeats-32-w7.test.ts
// (pre-flight F10: the heaviest cells in their own file, 20 s a file).
// Every expected number is derived in its comment from the rulebook, never from americano.ts:
//   - the bar T(n, c) = min(⌊n(n−1)/(4c*)⌋, n − 1), c* = min(c, ⌊n/4⌋) (RB7-A5a, ruling 325; derived in the testkit's
//     noRepeatBar): zero repeat partners for every R ≤ T. A fresh draw is one index schedule relabelled per seed
//     (Interfaces), so the sweep at drawSeed 1 proves the bar for every seed, and the seed set checks the relabelling;
//   - R ≤ T below T: each draw's round k depends only on rounds before k, and a draw is restarted only when a round
//     ≤ min(R, T) repeats, so a prefix of a draw that meets the bar at R = T meets it at R too: the sweep at R = T covers
//     every R ≤ T;
//   - X-AM-12 (RB7-A5 "then most distinct opponents"): no single-pair swap between two courts lowers a round's Σ O.
import { describe, expect, it, vi } from "vitest";
import { EngineError } from "../core/errors.ts";
import { generateAmericano, redrawAmericano } from "./americano.ts";
import {
  barCell,
  EXACT_SIZES,
  field,
  isNearFull,
  legalityProblems,
  noRepeatBar,
  nonExactCourts,
  partnerRepeats,
  seedSetProblems,
  swapProblems,
  warningProblems,
} from "./__tests__/americano-sequence-model.ts";

/** Full exact length per the rulebook: n − 1 rounds (n ≡ 0 mod 4) or n rounds (n ≡ 1 mod 4) (RB7-A3, A4). */
const fullLength = (n: number): number => (n % 4 === 0 ? n - 1 : n);

describe("X-AM-3 zero repeat partners through the bar, then fewest repeats (n = 4…31)", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-3 RB7-E8: rounds 0 is refused before any search (R13: the empty case first)", () => {
    let thrown: unknown;
    try {
      generateAmericano(field(10), { courtCount: 2, rounds: 0, drawSeed: 1 });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(EngineError);
    expect((thrown as EngineError).data).toEqual({ reason: "round_range_invalid", fromRound: 1, toRound: 0 });
  });

  it("X-AM-3 RB7-A5a RB7-E4: the 101 non-exact cells n = 4…31: R = T zero repeats (2c*·T pairs); R = n the first T rounds repeat-free, legal, B1", { timeout: 20_000 }, () => {
    // cells Σ_{n=4}^{31} ⌊n/4⌋ = 4·(1+…+7) = 112, minus the 11 exact cells (n exact, c = ⌊n/4⌋) = 101; n = 32 adds 8 → 109
    let cells = 0;
    let rounds = 0;
    const problems: string[] = [];
    const repeatsAtN: Record<string, number> = {};
    for (let n = 4; n <= 31; n++) {
      for (const c of nonExactCourts(n)) {
        const cell = barCell(generateAmericano, n, c);
        problems.push(...cell.problems);
        repeatsAtN[`${n}/${c}`] = cell.repeatsAtN; // logged for the reference agent (RB7-A5's bound is its check)
        rounds += cell.rounds;
        cells++;
      }
    }
    expect(problems).toEqual([]);
    expect(cells).toBe(101);
    expect(Object.keys(repeatsAtN)).toHaveLength(101);
    expect(rounds).toBeGreaterThan(cells * 2); // every cell drew T + n ≥ 1 + 4 rounds
  });

  it("X-AM-3 seed set: seeds 1–3 on 98 cells and 1–50 on the near-full (25, 6), (28, 7), (29, 7): 444 distinct (cell, seed) draws, zero repeats, one index schedule each", { timeout: 20_000 }, () => {
    // near-full = not exact, n ≡ 0 or 1 (mod 4), c = ⌊n/4⌋: 25, 28, 29 here (32 in its own file); 101 − 3 = 98 other cells
    // pairs = 98·3 + 3·50 = 294 + 150 = 444; with n = 32's 7·3 + 50 = 71 → 515 (pre-flight F16: no seed counted twice)
    const drawn = new Set<string>();
    const problems: string[] = [];
    let nearFull = 0;
    for (let n = 4; n <= 31; n++) {
      for (const c of nonExactCourts(n)) {
        const seeds = Array.from({ length: isNearFull(n, c) ? 50 : 3 }, (_, i) => i + 1);
        nearFull += isNearFull(n, c) ? 1 : 0;
        const { schedule } = barCell(generateAmericano, n, c);
        problems.push(...seedSetProblems(generateAmericano, n, c, seeds, schedule));
        for (const s of seeds) drawn.add(`${n}/${c}/${s}`);
      }
    }
    expect(problems).toEqual([]);
    expect(nearFull).toBe(3);
    expect(drawn.size).toBe(444);
  });

  it("X-AM-3: a fresh module (no schedule kept) drawing seed 7 first maps back to seed 1's schedule (4 cells: the seed never enters the search)", { timeout: 20_000 }, async () => {
    // the module keeps one schedule per (n, c*, R); a module that had not yet seen a cell must still compute the seed-free one
    const cells: [number, number][] = [
      [25, 6],
      [28, 7],
      [29, 7],
      [30, 4],
    ];
    const expected = cells.map(([n, c]) => barCell(generateAmericano, n, c).schedule);
    vi.resetModules();
    const fresh = await import("./americano.ts");
    expect(fresh.generateAmericano).not.toBe(generateAmericano); // a new module instance, so a new (empty) store
    const problems = cells.flatMap(([n, c], i) => seedSetProblems(fresh.generateAmericano, n, c, [7], expected[i]!));
    expect(problems).toEqual([]);
    expect(expected).toHaveLength(4);
  });

  it("X-AM-3 RB7-A5a: a long night still opens repeat-free — n = 5…16 on 1 court, R = 3n: the first T rounds repeat no partner (12 cells)", { timeout: 20_000 }, () => {
    // the bar binds the first T rounds of any R (the R = n sweep's reading, plan T5); past it only legality and B1
    let cells = 0;
    const problems: string[] = [];
    for (let n = 5; n <= 16; n++) {
      const players = field(n);
      const T = noRepeatBar(n, 1); // min(⌊n(n−1)/4⌋, n − 1) = n − 1 for n ≥ 5
      const rounds = generateAmericano(players, { courtCount: 1, rounds: 3 * n, drawSeed: 1 });
      if (partnerRepeats(rounds.slice(0, T)) !== 0) problems.push(`n=${n}: ${partnerRepeats(rounds.slice(0, T))} repeats in the first ${T}`);
      problems.push(...legalityProblems(players, 1, rounds).map((p) => `n=${n}: ${p}`), ...warningProblems(rounds).map((p) => `n=${n}: ${p}`));
      cells++;
    }
    expect(problems).toEqual([]);
    expect(cells).toBe(12);
  });

  it("X-AM-3 RB7-E4: courts past ⌊n/4⌋ seat nobody: courtCount ⌊n/4⌋ + 2 deep-equals courtCount ⌊n/4⌋ for (10, 2), (14, 3), (23, 5) (3)", () => {
    let checked = 0;
    for (const [n, c] of [
      [10, 2],
      [14, 3],
      [23, 5],
    ] as const) {
      expect(Math.floor(n / 4)).toBe(c);
      const players = field(n);
      expect(generateAmericano(players, { courtCount: c + 2, rounds: n, drawSeed: 4 }), `n=${n}`).toEqual(generateAmericano(players, { courtCount: c, rounds: n, drawSeed: 4 }));
      checked++;
    }
    expect(checked).toBe(3);
  });

  it("X-AM-3 RB7-A5a §12: 12 players, 2 courts → 4 byes a round, T = min(⌊132/8⌋, 11) = 11 rounds with zero repeat partners (44 pairs)", () => {
    // differential: today 12 players reach 33/66 partner pairs in 11 rounds (design §5.2, the pivot rotation)
    // 12 is an exact size but c = 2 < ⌊12/4⌋ = 3, so not the exact case (RB7-E4); k = 12 − 8 = 4 byes a round
    const players = field(12);
    expect(noRepeatBar(12, 2)).toBe(11);
    const rounds = generateAmericano(players, { courtCount: 2, rounds: 11, drawSeed: 1 });
    expect(legalityProblems(players, 2, rounds)).toEqual([]);
    expect(rounds.every((r) => r.byes.length === 4)).toBe(true);
    expect(partnerRepeats(rounds)).toBe(0);
    const pairs = new Set(rounds.flatMap((r) => r.matches.flatMap((m) => [m.team1.join("|"), m.team2.join("|")])));
    expect(pairs.size).toBe(44); // 11 rounds × 2 courts × 2 partnerships, all distinct
  });

  it("X-AM-3 RB7-A6 review focus 5: 8 players, 2 courts, 9 rounds → rounds 1–7 hold all 28 pairs once; rounds 8–9 legal, each repeat flagged", () => {
    // 8 is exact (c = 2 = ⌊8/4⌋): 7 whist rounds partner all 8·7/2 = 28 pairs once (RB7-A4); rounds 8 and 9 must repeat:
    // every pair is used, so each of their 4 partnerships repeats and each round warns "partner_repeat"
    const players = field(8);
    const rounds = generateAmericano(players, { courtCount: 2, rounds: 9, drawSeed: 1 });
    expect(legalityProblems(players, 2, rounds)).toEqual([]);
    expect(partnerRepeats(rounds.slice(0, 7))).toBe(0);
    expect(new Set(rounds.slice(0, 7).flatMap((r) => r.matches.flatMap((m) => [m.team1.join("|"), m.team2.join("|")]))).size).toBe(28);
    expect(partnerRepeats(rounds.slice(7), rounds.slice(0, 7))).toBe(8); // 2 rounds × 4 partnerships, each a repeat
    expect(rounds.map((r) => r.warnings)).toEqual([[], [], [], [], [], [], [], ["partner_repeat"], ["partner_repeat"]]);
    expect(warningProblems(rounds)).toEqual([]);
  });
});

describe("X-AM-12 then most distinct opponents: no single-pair swap between two courts lowers a round's opponent repeats", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-12 RB7-A5: every round with c* ≥ 2 of the R = n draws of the 101 non-exact cells n ≤ 31", { timeout: 20_000 }, () => {
    // rounds with c* ≥ 2: each cell with c ≥ 2 draws n rounds, every one with c courts
    let rounds = 0;
    let courtPairs = 0;
    const problems: string[] = [];
    for (let n = 8; n <= 31; n++) {
      for (const c of nonExactCourts(n).filter((c) => c >= 2)) {
        const checked = swapProblems(generateAmericano(field(n), { courtCount: c, rounds: n, drawSeed: 1 }));
        problems.push(...checked.problems.map((p) => `n=${n} c=${c}: ${p}`));
        rounds += checked.rounds;
        courtPairs += checked.courtPairs;
      }
    }
    expect(problems).toEqual([]);
    // with q = ⌊n/4⌋, n = 4q … 4q + 3 sum to 16q + 6, so Σ_{n=8}^{31} n·(q − 1) = Σ_{q=2}^{7} (q − 1)(16q + 6)
    // = 38 + 108 + 210 + 344 + 510 + 708 = 1 918; the exact cells (c = ⌊n/4⌋ ≥ 2) remove Σ n over 8, 9, 12, 13, 16, 17, 20,
    // 21, 24 = 140 → 1 778 rounds
    expect(rounds).toBe(1778);
    expect(courtPairs).toBeGreaterThan(rounds);
  });

  it("X-AM-12: past the whist table (11 exact sizes, c = ⌊n/4⌋ ≥ 2, 3 rounds past full length) every round after the table passes the swap check", () => {
    // the table's rounds are fixed (X-AM-1); the rounds after it are the search's: 9 sizes have ⌊n/4⌋ ≥ 2, × 3 rounds = 27
    let rounds = 0;
    const problems: string[] = [];
    for (const n of EXACT_SIZES.filter((n) => Math.floor(n / 4) >= 2)) {
      const c = Math.floor(n / 4);
      const all = generateAmericano(field(n), { courtCount: c, rounds: fullLength(n) + 3, drawSeed: 1 });
      const checked = swapProblems(all.slice(fullLength(n)), all.slice(0, fullLength(n)));
      problems.push(...checked.problems.map((p) => `n=${n}: ${p}`));
      rounds += checked.rounds;
    }
    expect(problems).toEqual([]);
    expect(rounds).toBe(27);
  });

  it("X-AM-3 X-AM-12 RB7-A5: no repeat-free round 7 exists after rounds 1–3 of two whist draws (8 players, 2 courts) → round 7 has the fewest repeat partners (1), then the most distinct opponents (28), of all 315 draws", () => {
    // named fixture (found by search, kept as a regression case): history = rounds 1–3 of the fresh 8-player draws with
    // seeds 3125 and 3126, renumbered 1–6; round 7 redrawn with drawSeed 1562. The oracle enumerates every draw of round 7:
    // 105 perfect matchings of 8 players × 3 ways to split 4 pairs into 2 courts = 315, scoring RB7-A5's order — fewest
    // repeat partners, then most distinct opponents over history plus round 7 (C(8, 2) = 28 at most)
    const players = field(8);
    const history = [
      ...generateAmericano(players, { courtCount: 2, rounds: 7, drawSeed: 3125 }).slice(0, 3),
      ...generateAmericano(players, { courtCount: 2, rounds: 7, drawSeed: 3126 }).slice(0, 3),
    ].map((r, i) => ({ roundNo: i + 1, matches: r.matches }));
    const score = (round: readonly { team1: readonly [string, string]; team2: readonly [string, string] }[]): [number, number] => {
      const opponents = new Set<string>();
      for (const h of [...history.flatMap((r) => r.matches), ...round]) for (const x of h.team1) for (const y of h.team2) opponents.add([x, y].sort().join("|"));
      return [partnerRepeats([{ roundNo: 7, matches: round }], history), opponents.size];
    };
    const matchings = (xs: readonly string[]): [string, string][][] =>
      xs.length === 0 ? [[]] : xs.slice(1).flatMap((b, i) => matchings(xs.slice(1).filter((_, j) => j !== i)).map((m) => [[xs[0]!, b] as [string, string], ...m]));
    let best: [number, number] = [Number.POSITIVE_INFINITY, -1];
    let draws = 0;
    for (const [p, q, r, t] of matchings(players)) {
      for (const [[a, b], [c, d]] of [[[p, q], [r, t]], [[p, r], [q, t]], [[p, t], [q, r]]] as const) {
        const [rep, opp] = score([{ team1: a!, team2: b! }, { team1: c!, team2: d! }]);
        if (rep < best[0] || (rep === best[0] && opp > best[1])) best = [rep, opp];
        draws++;
      }
    }
    expect(draws).toBe(315);
    expect(best).toEqual([1, 28]); // the premise: round 7 cannot be repeat-free, and one repeat still meets every opponent
    const [round] = redrawAmericano({ players, courtCount: 2, fromRound: 7, toRound: 7, history, sitOuts: new Map(), drawSeed: 1562 });
    expect(legalityProblems(players, 2, [round!], 7)).toEqual([]);
    expect(score(round!.matches)).toEqual(best);
  });

  it("X-AM-12: a redraw from history (9 players, 2 courts, rounds 4–9 after 3 played) passes the swap check with history counted", () => {
    const players = field(9);
    const history = generateAmericano(players, { courtCount: 2, rounds: 3, drawSeed: 2 });
    const rounds = redrawAmericano({ players, courtCount: 2, fromRound: 4, toRound: 9, history, sitOuts: new Map(history.flatMap((r) => r.byes).map((p) => [p, 1])), drawSeed: 2 });
    const checked = swapProblems(rounds, history);
    expect(checked.problems).toEqual([]);
    expect(checked.rounds).toBe(6);
  });
});
