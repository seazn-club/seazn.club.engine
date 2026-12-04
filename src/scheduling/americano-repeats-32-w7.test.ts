// W7a americano: fewest repeats at the field cap, n = 32 (design §5.2, OWNER 310, 325; rulebook RB7-A5, A5a, A11; rows
// X-AM-3, X-AM-12). Split from americano-repeats-w7.test.ts (pre-flight F10: the heaviest cells in their own file, 20 s a
// file); that file's header derives the bar and the prefix argument, and the testkit's checkers count from the rounds.
import { describe, expect, it } from "vitest";
import { EngineError } from "../core/errors.ts";
import { generateAmericano, redrawAmericano } from "./americano.ts";
import { barCell, field, isNearFull, legalityProblems, noRepeatBar, nonExactCourts, seedSetProblems, swapProblems } from "./__tests__/americano-sequence-model.ts";

describe("X-AM-3 / X-AM-12 at n = 32 (RB7-A11: the supported field's top)", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-3 RB7-E8: 32 players with a redraw range 3..2 are refused before any search (R13: the empty case first)", () => {
    let thrown: unknown;
    try {
      redrawAmericano({ players: field(32), courtCount: 8, fromRound: 3, toRound: 2, history: [], sitOuts: new Map(), drawSeed: 1 });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(EngineError);
    expect((thrown as EngineError).data).toEqual({ reason: "round_range_invalid", fromRound: 3, toRound: 2 });
  });

  it("X-AM-3 RB7-A5a: the 8 cells (32, 1…8): R = T zero repeats; R = 32 the first T rounds repeat-free, legal, B1 (T = 31 for c ≥ 4)", { timeout: 20_000 }, () => {
    // 32 is not an exact size, so all ⌊32/4⌋ = 8 court counts are cells. T(32, c) = min(⌊992/(4c)⌋, 31): c = 1 → 31 (248
    // capped), c = 8 → min(31, 31) = 31: the bar is n − 1 for every c, a full 1-factorisation of K32 at c = 8
    const problems: string[] = [];
    const repeatsAtN: Record<string, number> = {};
    let cells = 0;
    for (const c of nonExactCourts(32)) {
      expect(noRepeatBar(32, c), `c=${c}`).toBe(31);
      const cell = barCell(generateAmericano, 32, c);
      problems.push(...cell.problems);
      repeatsAtN[`32/${c}`] = cell.repeatsAtN; // logged for the reference agent
      cells++;
    }
    expect(problems).toEqual([]);
    expect(cells).toBe(8);
    // at c = 8 round 32 must repeat all 16 partnerships: 31 rounds × 16 = 496 = C(32, 2) pairs are used up
    expect(repeatsAtN["32/8"]).toBe(16);
  });

  it("X-AM-3 seed set at n = 32: seeds 1–3 on (32, 1…7) and 1–50 on the near-full (32, 8): 71 distinct (cell, seed) draws, one index schedule each", { timeout: 20_000 }, () => {
    // 7·3 + 50 = 71; with americano-repeats-w7.test.ts's 444 → 515 (pre-flight F16)
    const drawn = new Set<string>();
    const problems: string[] = [];
    for (const c of nonExactCourts(32)) {
      const seeds = Array.from({ length: isNearFull(32, c) ? 50 : 3 }, (_, i) => i + 1);
      const { schedule } = barCell(generateAmericano, 32, c);
      problems.push(...seedSetProblems(generateAmericano, 32, c, seeds, schedule));
      for (const s of seeds) drawn.add(`32/${c}/${s}`);
    }
    expect(problems).toEqual([]);
    expect(drawn.size).toBe(71);
  });

  it("X-AM-12 RB7-A5: every round of the R = 32 draws with c ≥ 2 passes the swap check: 7 cells × 32 = 224 rounds", { timeout: 20_000 }, () => {
    let rounds = 0;
    const problems: string[] = [];
    for (const c of nonExactCourts(32).filter((c) => c >= 2)) {
      const checked = swapProblems(generateAmericano(field(32), { courtCount: c, rounds: 32, drawSeed: 1 }));
      problems.push(...checked.problems.map((p) => `c=${c}: ${p}`));
      rounds += checked.rounds;
    }
    expect(problems).toEqual([]);
    expect(rounds).toBe(224);
  });

  it("budget (plan T5): one n = 32 search of 31 rounds (a redraw from round 2, nothing kept) runs under the 2 s loose ceiling", () => {
    const players = field(32);
    const history = generateAmericano(players, { courtCount: 8, rounds: 1, drawSeed: 3 });
    const started = performance.now();
    const rounds = redrawAmericano({ players, courtCount: 8, fromRound: 2, toRound: 32, history, sitOuts: new Map(), drawSeed: 3 });
    const ms = performance.now() - started;
    expect(legalityProblems(players, 8, rounds, 2)).toEqual([]);
    expect(rounds).toHaveLength(31);
    expect(ms).toBeLessThan(2000);
  });
});
