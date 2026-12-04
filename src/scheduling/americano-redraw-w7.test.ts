// W7a americano: the redraw from history — design §5.2, §5.7, call 23 (OWNER 314, 321); rulebook RB7-A8, A12, B1, B9,
// B10, E13, O6, O8, O9; §12 rows "late arrival before round 4 of 7", "early leaver after round 5"; rows X-AM-7, X-AM-5
// (americano half; proved at T6 with the T4 and T6 files, pre-flight F1/F3). Expected values come from the rulebook and the history the
// test builds, counted by the testkit's checkers from the returned rounds, never from americano.ts:
//   - a redraw draws only rounds fromRound..toRound (A12, O6); a player not in `players` is never named, nobody sits
//     twice in a round (O9); the present field's rotation spread never widens past max(before, 1) (B1);
//   - a late joiner's rotation starts at the present minimum (B9) and the redraw avoids history's partnerships (O6).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EngineError } from "../core/errors.ts";
import { generateAmericano, joinerSitOutBaseline, redrawAmericano, type AmericanoHistoryRound, type AmericanoRound } from "./americano.ts";
import {
  field,
  legalityProblems,
  partnerRepeats,
  runSequence,
  sequenceCaseArb,
  swapProblems,
  warningProblems,
  type DrawNextRound,
  type SequenceStep,
} from "./__tests__/americano-sequence-model.ts";

const asHistory = (rounds: readonly AmericanoRound[]): AmericanoHistoryRound[] => rounds.map((r) => ({ roundNo: r.roundNo, matches: r.matches }));

/** Byes per player in the rounds (absent = 0). */
const byesIn = (rounds: readonly AmericanoRound[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const r of rounds) for (const p of r.byes) m.set(p, (m.get(p) ?? 0) + 1);
  return m;
};

const spread = (m: ReadonlyMap<string, number>): number => Math.max(...m.values()) - Math.min(...m.values());

function refusalData(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    if (e instanceof EngineError) return e.data;
    throw e;
  }
  throw new Error("expected an EngineError, none was thrown");
}

/** §12 "late arrival before round 4 of 7": 8 players, 2 courts, rounds 1–3 played; a 9th joins at the baseline. */
function lateArrival(toRound: number): { players: string[]; history: AmericanoHistoryRound[]; sitOuts: Map<string, number>; rounds: AmericanoRound[] } {
  const eight = field(8);
  const history = asHistory(generateAmericano(eight, { courtCount: 2, rounds: 7, drawSeed: 1 }).slice(0, 3));
  const present = new Map(eight.map((p) => [p, 0])); // whist n = 8: no byes in rounds 1–3 (RB7-A3)
  const sitOuts = new Map([...present, ["q01", joinerSitOutBaseline(present)]]);
  const players = [...eight, "q01"];
  return { players, history, sitOuts, rounds: redrawAmericano({ players, courtCount: 2, fromRound: 4, toRound, history, sitOuts, drawSeed: 1 }) };
}

/** §12 "early leaver after round 5": 9 players, 2 courts, rounds 1–5 played; one who played round 5 leaves. */
function earlyLeaver(drawSeed = 1): { leaver: string; players: string[]; history: AmericanoHistoryRound[]; sitOuts: Map<string, number>; rounds: AmericanoRound[] } {
  const nine = field(9);
  const played = generateAmericano(nine, { courtCount: 2, rounds: 9, drawSeed: 1 }).slice(0, 5);
  const leaver = played[4]!.matches[0]!.team1[0];
  const players = nine.filter((p) => p !== leaver);
  const byes = byesIn(played);
  const sitOuts = new Map(players.map((p) => [p, byes.get(p) ?? 0]));
  const history = asHistory(played);
  return { leaver, players, history, sitOuts, rounds: redrawAmericano({ players, courtCount: 2, fromRound: 6, toRound: 9, history, sitOuts, drawSeed }) };
}

describe("X-AM-7 redraw from history: only the rounds asked for, no leaver, nobody twice", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-7 RB7-E13: an empty range (fromRound 5, toRound 4) → round_range_invalid (R13: the empty case first)", () => {
    const history = asHistory(generateAmericano(field(8), { courtCount: 2, rounds: 4, drawSeed: 1 }));
    expect(refusalData(() => redrawAmericano({ players: field(8), courtCount: 2, fromRound: 5, toRound: 4, history, sitOuts: new Map(), drawSeed: 1 }))).toEqual({
      reason: "round_range_invalid",
      fromRound: 5,
      toRound: 4,
    });
  });

  it("X-AM-7 RB7-E13: 3 present players after leavers → americano_needs_four { players: 3 } (the engine half; the app cancels the rounds)", () => {
    const history = asHistory(generateAmericano(field(8), { courtCount: 2, rounds: 2, drawSeed: 1 }));
    expect(refusalData(() => redrawAmericano({ players: field(3), courtCount: 2, fromRound: 3, toRound: 7, history, sitOuts: new Map(), drawSeed: 1 }))).toEqual({
      reason: "americano_needs_four",
      players: 3,
    });
  });

  it("X-AM-7 RB7-A12 RB7-O6 §12: a 9th joins before round 4 of 7 → only rounds 4–7, the joiner seated, zero repeat partners (16 of the 24 unused)", () => {
    // 9·8/2 = 36 pairs; rounds 1–3 used 3 × 2 courts × 2 = 12 (whist: all distinct); 4 rounds × 4 = 16 needed of 36 − 12 = 24
    // T(9, 2) = min(⌊72/8⌋, 8) = 8 ≥ 7, so rounds 4–7 are within the bar
    const { players, history, rounds } = lateArrival(7);
    expect(rounds.map((r) => r.roundNo)).toEqual([4, 5, 6, 7]);
    expect(legalityProblems(players, 2, rounds, 4)).toEqual([]);
    expect(rounds.some((r) => r.matches.some((m) => [...m.team1, ...m.team2].includes("q01")))).toBe(true);
    expect(partnerRepeats(history)).toBe(0);
    expect(partnerRepeats(rounds, history)).toBe(0);
    expect(rounds.every((r) => r.warnings.length === 0)).toBe(true);
    expect(warningProblems(rounds, history)).toEqual([]);
  });

  it("X-AM-7 RB7-B9 review focus 2: the joiner sits in turn — never more than once above the field minimum, never twice running (rounds 4–7 and 4–22)", () => {
    // B9: the joiner starts at the present minimum (0), so B1 holds among the 9 every round: its byes ≤ min + 1, and no
    // second sit before every other present player has sat as often; 4–22 is 19 rounds, 19 byes over 9 players
    let checked = 0;
    for (const toRound of [7, 22]) {
      const { players, sitOuts, rounds } = lateArrival(toRound);
      const byes = new Map(players.map((p) => [p, sitOuts.get(p)!]));
      let satLast = false;
      for (const r of rounds) {
        for (const p of r.byes) byes.set(p, byes.get(p)! + 1);
        const sits = r.byes.includes("q01");
        expect(sits && satLast, `round ${r.roundNo}: the joiner sat twice running`).toBe(false);
        expect(byes.get("q01")!, `round ${r.roundNo}`).toBeLessThanOrEqual(Math.min(...byes.values()) + 1);
        satLast = sits;
        checked++;
      }
    }
    expect(checked).toBe(4 + 19);
  });

  it("X-AM-7 RB7-O8 RB7-O9 §12: a player leaves after round 5 of 9 → rounds 6–9 never name them, nobody twice, B1 among the 8 present", () => {
    const { leaver, players, sitOuts, rounds } = earlyLeaver();
    expect(players).toHaveLength(8);
    expect(rounds.map((r) => r.roundNo)).toEqual([6, 7, 8, 9]);
    expect(legalityProblems(players, 2, rounds, 6)).toEqual([]); // every present player exactly once a round
    const named = rounds.flatMap((r) => [...r.matches.flatMap((m) => [...m.team1, ...m.team2]), ...r.byes]);
    expect(named).toHaveLength(4 * 8);
    expect(named).not.toContain(leaver);
    // B1 among the present: 8 players, 2 courts → no byes, so the spread stays the history's (≤ 1, whist n = 9 sits each once)
    const now = new Map(sitOuts);
    const before = spread(now);
    for (const r of rounds) for (const p of r.byes) now.set(p, now.get(p)! + 1);
    expect(spread(now)).toBeLessThanOrEqual(Math.max(before, 1));
  });

  it("X-AM-7 RB7-A8: the same early-leaver redraw twice deep-equals", () => {
    const first = earlyLeaver();
    const kept = structuredClone(first.rounds);
    expect(redrawAmericano({ players: first.players, courtCount: 2, fromRound: 6, toRound: 9, history: first.history, sitOuts: first.sitOuts, drawSeed: 1 })).toEqual(kept);
  });

  it("X-AM-7 RB7-A8: the redraw is seeded — drawSeed 1 and 2 give different rounds 6–9 from the same history", () => {
    expect(earlyLeaver(2).rounds).not.toEqual(earlyLeaver(1).rounds);
  });

  it("X-AM-7 RB7-A8 RB7-B1: the redraw's sitter ties go by the seed — the late arrival's round-4 sitter over drawSeeds 1–10 is not always the same player", () => {
    // all 9 start on rotation 0 (whist n = 8 sat nobody; the joiner at the baseline 0), so round 4's one sitter is a tie
    // among all 9, broken by the round's seeded order (Interfaces: the seeded heuristic over sorted ids)
    const eight = field(8);
    const history = asHistory(generateAmericano(eight, { courtCount: 2, rounds: 3, drawSeed: 1 }));
    const players = [...eight, "q01"];
    const sitters = new Set<string>();
    let draws = 0;
    for (let drawSeed = 1; drawSeed <= 10; drawSeed++) {
      const [round] = redrawAmericano({ players, courtCount: 2, fromRound: 4, toRound: 4, history, sitOuts: new Map(), drawSeed });
      expect(round!.byes).toHaveLength(1);
      sitters.add(round!.byes[0]!);
      draws++;
    }
    expect(draws).toBe(10);
    expect(sitters.size).toBeGreaterThan(1);
  });

  it("X-AM-12 RB7-A5: most distinct opponents, not fewest earlier meetings — 8 players, 2 courts, round 5 after 4 played: the courts take the grouping with fewer repeated oppositions (6) over the one with a lower Σ of meetings (8)", () => {
    // named fixture (found by search; red on 75bc9b1, which grouped by Σ O alone): history = rounds 1–4 of the fresh
    // 8-player, 2-court draw with seed 105; round 5 redrawn with drawSeed 105. Ruling 310 ranks a grouping by how many of
    // its oppositions repeat (distinct opponents), the Σ of earlier meetings only breaking a tie
    const players = field(8);
    const history = asHistory(generateAmericano(players, { courtCount: 2, rounds: 4, drawSeed: 105 }));
    const [round] = redrawAmericano({ players, courtCount: 2, fromRound: 5, toRound: 5, history, sitOuts: new Map(), drawSeed: 105 });
    expect(legalityProblems(players, 2, [round!], 5)).toEqual([]);
    const met = new Map<string, number>();
    for (const h of history) for (const m of h.matches) for (const x of m.team1) for (const y of m.team2) met.set([x, y].sort().join("|"), (met.get([x, y].sort().join("|")) ?? 0) + 1);
    type Pair = readonly [string, string];
    const measure = (courts: readonly (readonly [Pair, Pair])[]): [number, number] => {
      const meetings = courts.flatMap(([a, b]) => a.flatMap((x) => b.map((y) => met.get([x, y].sort().join("|")) ?? 0)));
      return [meetings.filter((v) => v > 0).length, meetings.reduce((s, v) => s + v, 0)];
    };
    const [A, B] = [round!.matches[0]!, round!.matches[1]!];
    const groupings: (readonly [Pair, Pair])[][] = [
      [[A.team1, A.team2], [B.team1, B.team2]], // the draw's
      [[A.team1, B.team1], [A.team2, B.team2]],
      [[A.team1, B.team2], [A.team2, B.team1]],
    ];
    const scores = groupings.map(measure);
    expect(scores).toHaveLength(3); // the 3 ways to split 4 pairs into 2 courts
    // the premise, whichever split was drawn: over these four pairs the two measures pick different splits
    const lexMin = [...scores].sort((p, q) => p[0] - q[0] || p[1] - q[1])[0]!;
    const sumMin = [...scores].sort((p, q) => p[1] - q[1])[0]!;
    expect(lexMin).toEqual([6, 10]); // 6 repeated oppositions, 10 earlier meetings
    expect(sumMin).toEqual([8, 8]); // fewer meetings (8) but 8 repeated oppositions: 2 fewer distinct opponents
    // the draw's split is the lexicographic minimum (most distinct opponents), not the Σ minimum
    expect(scores[0]).toEqual(lexMin);
    expect(swapProblems([round!], history).problems).toEqual([]);
  });

  it("X-AM-12: the late-arrival and early-leaver redraws pass the swap check with history counted (4 + 4 rounds)", () => {
    const join = lateArrival(7);
    const leave = earlyLeaver();
    const a = swapProblems(join.rounds, join.history);
    const b = swapProblems(leave.rounds, leave.history);
    expect([...a.problems, ...b.problems]).toEqual([]);
    expect(a.rounds + b.rounds).toBe(8);
  });
});

describe("X-AM-5 / X-AM-7 sequence property: joins, leaves, credited no-shows, abandoned rounds, draws", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-5 X-AM-7 RB7-B1 RB7-B9 RB7-B10 RB7-O9: 100 random sequences of 4–12 players on 1–3 courts stay legal, even and deterministic after every step", { timeout: 20_000 }, () => {
    const draw: DrawNextRound = (s) =>
      redrawAmericano({ players: s.players, courtCount: s.courtCount, fromRound: s.roundNo, toRound: s.roundNo, history: s.history, sitOuts: s.rotation, drawSeed: s.drawSeed })[0]!;
    let runs = 0;
    let steps = 0;
    const kinds: Record<SequenceStep["kind"], number> = { join: 0, leave: 0, no_show: 0, abandon: 0, draw: 0 };
    fc.assert(
      fc.property(sequenceCaseArb, (c) => {
        const report = runSequence(c, draw);
        expect(report.problems).toEqual([]);
        runs++;
        steps += report.steps;
        for (const k of Object.keys(kinds) as SequenceStep["kind"][]) kinds[k] += report.byKind[k];
      }),
      { numRuns: 100 },
    );
    expect(runs).toBe(100);
    expect(steps).toBeGreaterThanOrEqual(100); // ≥ 1 step a run
    for (const [k, v] of Object.entries(kinds)) expect(v, `${k} steps that changed the state`).toBeGreaterThan(0);
  });
});
