// W7a mexicano: one round's draw — design §5.3, §5.5, §5.6, §12 calls 7, 8, §10 call 27 (OWNER 309, 311, 313, 326, 327);
// rulebook RB7-M1–M4, B1, B6, L6, E5, E6, E15, O7, O10; §12 row "Mexicano tie on points, diff and wins at a court
// boundary"; rows X-MX-1 … X-MX-5 and X-AM-5 (mexicano half). Every expected value is derived in its comment from the
// rulebook, never from mexicano.ts:
//   - order (RB7-L1, M2): points (credit included), then point difference, then matches won; a place still shared is
//     split by the stored draw seed (L6) — the plan's call: shuffle(drawSeed + roundNo, sorted ids) orders a shared run;
//   - sitters (RB7-B6, ruling 326): the n − 4c* with the FEWEST sit-outs (rotation) sit, ties → the lowest placed sits;
//     then places 1–4 of those playing to court 1, 5–8 to court 2 (M2);
//   - a court of places p1 < p2 < p3 < p4 plays p1+p4 v p2+p3 (M3); on a repeat p1+p3 v p2+p4, then p1+p2 v p3+p4; all
//     three repeat → the fewest repeats, then the earliest (M4); a partnership in the history k times counts k;
//   - round 1 (M1): by seed when seeds are set (the rest, the plan's call, by shuffle(drawSeed, their sorted ids)), else
//     shuffle(drawSeed, sorted ids).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EngineError } from "../core/errors.ts";
import { shuffle } from "../core/rng.ts";
import type { AmericanoRow } from "./americano-order.ts";
import { drawMexicanoRound, type MexicanoDrawInput, type MexicanoRound } from "./mexicano.ts";
import { field, legalityProblems, mexicanoSequenceCaseArb, runSequence, type DrawNextRound, type SequenceState } from "./__tests__/americano-sequence-model.ts";

/** A row at zero, then the overrides. */
const row = (playerId: string, o: Partial<Omit<AmericanoRow, "playerId">> = {}): AmericanoRow => ({
  playerId,
  pointsWon: 0,
  pointsConceded: 0,
  matchesWon: 0,
  gamesPlayed: 0,
  byes: 0,
  rotation: 0,
  ...o,
});

/** Rows whose place is their index (RB7-L1: pointsWon 10·(n − i) strictly descending, everything else equal). */
const byPlace = (ids: readonly string[], o: Partial<Omit<AmericanoRow, "playerId">> = {}): AmericanoRow[] =>
  ids.map((id, i) => row(id, { pointsWon: 10 * (ids.length - i), gamesPlayed: 2, ...o }));

/** Round 2 (the order reads the table), 1 court, no history, seed 1, credit "none", then the overrides. */
const draw = (o: Partial<MexicanoDrawInput>): MexicanoRound =>
  drawMexicanoRound({ roundNo: 2, courtCount: 1, rows: [], credit: "none", partnerHistory: [], drawSeed: 1, ...o });

/** Court c's teams as one value. */
const court = (r: MexicanoRound, c: number): { team1: readonly string[]; team2: readonly string[] } => ({
  team1: r.matches[c - 1]!.team1,
  team2: r.matches[c - 1]!.team2,
});

function refusal(fn: () => unknown): { code: string; data: unknown } {
  try {
    fn();
  } catch (e) {
    if (e instanceof EngineError) return { code: e.code, data: e.data };
    throw e;
  }
  throw new Error("expected an EngineError, none was thrown");
}

describe("X-MX-5 refusals: fewer than 4 present players, and the Interfaces order", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-MX-5 RB7-E5: no rows (everyone withdrawn or left) → mexicano_needs_four, players 0", () => {
    expect(refusal(() => draw({ rows: [] }))).toEqual({ code: "CONFIG_INVALID", data: { reason: "mexicano_needs_four", players: 0 } });
  });

  it("X-MX-5 RB7-E6: 3 present players → mexicano_needs_four, players 3", () => {
    expect(refusal(() => draw({ rows: byPlace(["a", "b", "c"]) }))).toEqual({ code: "CONFIG_INVALID", data: { reason: "mexicano_needs_four", players: 3 } });
  });

  it("X-MX-5: each refusal by its reason — roundNo 0 or 1.5, a duplicate id, drawSeed 1.5, 33 rows, courtCount 0 or 1.5", () => {
    const four = byPlace(["a", "b", "c", "d"]);
    expect(refusal(() => draw({ rows: four, roundNo: 0 })).data).toEqual({ reason: "round_range_invalid", fromRound: 0, toRound: 0 });
    expect(refusal(() => draw({ rows: four, roundNo: 1.5 })).data).toEqual({ reason: "round_range_invalid", fromRound: 1.5, toRound: 1.5 }); // F18
    expect(refusal(() => draw({ rows: [...four, row("b")] })).data).toEqual({ reason: "duplicate_player", playerId: "b" });
    expect(refusal(() => draw({ rows: four, drawSeed: 1.5 })).data).toEqual({ reason: "draw_seed_invalid", drawSeed: 1.5 });
    expect(refusal(() => draw({ rows: byPlace(field(33)) })).data).toEqual({ reason: "americano_field_cap", players: 33, max: 32 }); // RB7-E14
    expect(refusal(() => draw({ rows: four, courtCount: 0 })).data).toEqual({ reason: "americano_needs_court", courtCount: 0 });
    expect(refusal(() => draw({ rows: four, courtCount: 1.5 })).data).toEqual({ reason: "americano_needs_court", courtCount: 1.5 });
  });

  it("X-MX-5: the order is draw seed, round, duplicate, four, cap, court — each fixed in turn uncovers the next", () => {
    const dup = [row("a"), row("a"), row("b")];
    expect(refusal(() => draw({ drawSeed: 0.5, roundNo: 0, rows: dup, courtCount: 0 })).data).toMatchObject({ reason: "draw_seed_invalid" });
    expect(refusal(() => draw({ roundNo: 0, rows: dup, courtCount: 0 })).data).toMatchObject({ reason: "round_range_invalid" });
    expect(refusal(() => draw({ rows: dup, courtCount: 0 })).data).toMatchObject({ reason: "duplicate_player" });
    expect(refusal(() => draw({ rows: byPlace(["a", "b"]), courtCount: 0 })).data).toMatchObject({ reason: "mexicano_needs_four" });
    expect(refusal(() => draw({ rows: byPlace(field(33)), courtCount: 0 })).data).toMatchObject({ reason: "americano_field_cap" });
    expect(refusal(() => draw({ rows: byPlace(field(8)), courtCount: 0 })).data).toMatchObject({ reason: "americano_needs_court" });
  });

  it("X-MX-5: a row with a negative rotation is row_invalid in round 1 too (T2's guard, read for every row, the first in id order)", () => {
    const rows = [row("d", { rotation: -1 }), row("c", { byes: 0.5 }), row("b"), row("a")];
    expect(refusal(() => draw({ roundNo: 1, rows })).data).toEqual({ reason: "row_invalid", playerId: "c" });
    expect(refusal(() => draw({ roundNo: 1, rows: [row("d", { rotation: -1 }), row("c"), row("b"), row("a")] })).data).toEqual({ reason: "row_invalid", playerId: "d" });
  });
});

describe("X-MX-3 court pairing: 1+4 v 2+3, then the fallback shapes", () => {
  // single-sport: americano scheduling reads no SportModule
  const places = byPlace(["p1", "p2", "p3", "p4"]);

  it("X-MX-3 RB7-M3: places p1..p4, no history → team1 [p1, p4], team2 [p2, p3], no warning", () => {
    const r = draw({ rows: places });
    expect(court(r, 1)).toEqual({ team1: ["p1", "p4"], team2: ["p2", "p3"] });
    expect(r.warnings).toEqual([]);
  });

  it("X-MX-3 RB7-M4: history [p1,p4] → p1+p3 v p2+p4", () => {
    const r = draw({ rows: places, partnerHistory: [["p1", "p4"]] });
    expect(court(r, 1)).toEqual({ team1: ["p1", "p3"], team2: ["p2", "p4"] });
    // differential: today pairMexicanoRound sorts by points then playerId (americano.ts:94) and never sees partner
    // history, so this case gave team1 [p1, p4] (the repeat); the draw now takes the second shape
    expect(r.matches[0]!.team1).not.toEqual(["p1", "p4"]);
    expect(r.warnings).toEqual([]);
  });

  it("X-MX-3 RB7-M4: history [p1,p4], [p1,p3] → p1+p2 v p3+p4", () => {
    const r = draw({ rows: places, partnerHistory: [["p1", "p4"], ["p1", "p3"]] });
    expect(court(r, 1)).toEqual({ team1: ["p1", "p2"], team2: ["p3", "p4"] });
    expect(r.warnings).toEqual([]);
  });

  it("X-MX-3 RB7-M4: history [p1,p4], [p2,p3], [p1,p3], [p1,p2] → repeats 2, 1, 1 → the earliest of the 1s, p1+p3 v p2+p4, partner_repeat", () => {
    // shape 1: [p1,p4] 1 + [p2,p3] 1 = 2; shape 2: [p1,p3] 1 + [p2,p4] 0 = 1; shape 3: [p1,p2] 1 + [p3,p4] 0 = 1
    const r = draw({ rows: places, partnerHistory: [["p1", "p4"], ["p2", "p3"], ["p1", "p3"], ["p1", "p2"]] });
    expect(court(r, 1)).toEqual({ team1: ["p1", "p3"], team2: ["p2", "p4"] });
    expect(r.warnings).toEqual(["partner_repeat"]);
  });

  it("X-MX-3 RB7-M4: history [p1,p4] twice, [p1,p3], [p1,p2], [p3,p4] → repeats 2, 1, 2 → shape 2 (counted once it would be 1, 1, 2 → shape 1)", () => {
    // shape 1: [p1,p4] 2 + [p2,p3] 0 = 2; shape 2: [p1,p3] 1 + [p2,p4] 0 = 1; shape 3: [p1,p2] 1 + [p3,p4] 1 = 2
    const history: (readonly [string, string])[] = [["p1", "p4"], ["p1", "p4"], ["p1", "p3"], ["p1", "p2"], ["p3", "p4"]];
    expect(court(draw({ rows: places, partnerHistory: history }), 1)).toEqual({ team1: ["p1", "p3"], team2: ["p2", "p4"] });
    // a partnership is unordered: [p4, p1] is [p1, p4] (same counts, same shape)
    const flipped: (readonly [string, string])[] = history.map(([x, y]) => [y, x]);
    expect(court(draw({ rows: places, partnerHistory: flipped }), 1)).toEqual({ team1: ["p1", "p3"], team2: ["p2", "p4"] });
  });

  it("X-MX-3 RB7-E15 (designer's call 27): a cancelled court's partnership [p1,p4] is not in partnerHistory, so the next round draws p1+p4 v p2+p3; had it been played, p1+p3 v p2+p4", () => {
    const cancelled = draw({ rows: places, partnerHistory: [] }); // the cancelled court's [p1, p4] left out by the app
    const played = draw({ rows: places, partnerHistory: [["p1", "p4"]] });
    expect(court(cancelled, 1)).toEqual({ team1: ["p1", "p4"], team2: ["p2", "p3"] });
    expect(cancelled.warnings).toEqual([]);
    expect(court(played, 1)).toEqual({ team1: ["p1", "p3"], team2: ["p2", "p4"] }); // M4: shape 2
  });

  it("X-MX-3 RB7-M4: two courts, only court 2 repeats in every shape → the round carries partner_repeat; a partnership with a player not present counts nothing", () => {
    const ids = ["a1", "a2", "a3", "a4", "b1", "b2", "b3", "b4"];
    const history: (readonly [string, string])[] = [["b1", "b4"], ["b1", "b3"], ["b1", "b2"], ["a1", "gone"]];
    const r = draw({ rows: byPlace(ids), courtCount: 2, partnerHistory: history });
    expect(court(r, 1)).toEqual({ team1: ["a1", "a4"], team2: ["a2", "a3"] }); // [a1, gone] is no a-pair
    expect(court(r, 2)).toEqual({ team1: ["b1", "b4"], team2: ["b2", "b3"] }); // 1, 1, 1 → the earliest
    expect(r.warnings).toEqual(["partner_repeat"]);
  });

  it("X-MX-2 RB7-L1 RB7-M2 RB7-B5: the order includes the bye credit — 'none' seats a+d v c+b, 'average' seats b+d v a+c", () => {
    const rows = [
      row("a", { pointsWon: 30, gamesPlayed: 2 }),
      row("b", { pointsWon: 20, gamesPlayed: 1, byes: 1 }),
      row("c", { pointsWon: 25, gamesPlayed: 1 }),
      row("d", { pointsWon: 10, gamesPlayed: 1 }),
    ];
    // 'none' (RB7-B4): points a 30, c 25, b 20, d 10 → places a, c, b, d → M3: p1+p4 v p2+p3 = a+d v c+b
    expect(court(draw({ rows, credit: "none" }), 1)).toEqual({ team1: ["a", "d"], team2: ["c", "b"] });
    // 'average' (RB7-B5): b's credit = 1 bye × 20/1 = 20 → 40; a 30 + 0, c 25, d 10 → places b, a, c, d → b+d v a+c
    expect(court(draw({ rows, credit: "average" }), 1)).toEqual({ team1: ["b", "d"], team2: ["a", "c"] });
  });

  it("X-MX-3 RB7-M3 (moved from formats-ext.test.ts): 1+4 v 2+3 from the current standings", () => {
    const rows = [row("d", { pointsWon: 1 }), row("a", { pointsWon: 10 }), row("b", { pointsWon: 8 }), row("c", { pointsWon: 5 })];
    expect(draw({ rows }).matches[0]).toMatchObject({ team1: ["a", "d"], team2: ["b", "c"] });
  });
});

describe("X-MX-2 / X-AM-5 seating: rotation sitters, then places to courts", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-MX-2 RB7-M2: 8 rows with distinct points, 2 courts → court 1 places 1–4, court 2 places 5–8 (ids not in place order)", () => {
    const placed = ["h", "c", "f", "a", "g", "b", "e", "d"];
    const r = draw({ rows: byPlace(placed), courtCount: 2 });
    expect(court(r, 1)).toEqual({ team1: ["h", "a"], team2: ["c", "f"] }); // places 1+4 v 2+3
    expect(court(r, 2)).toEqual({ team1: ["g", "d"], team2: ["b", "e"] }); // places 5+8 v 6+7
    expect(r.byes).toEqual([]);
    expect(r.matches.map((m) => m.id)).toEqual(["am-r2-c1", "am-r2-c2"]);
  });

  it("X-MX-2 RB7-B6 X-AM-5: 5 rows, 1 court, rotation 1 on the 5th placed and 0 on the others → the 5th plays and the 4th sits", () => {
    const placed = ["e", "d", "c", "b", "a"];
    const rows = byPlace(placed).map((x) => (x.playerId === "a" ? { ...x, rotation: 1 } : x));
    const r = draw({ rows });
    // fewest sit-outs (0: e, d, c, b) sit first; among them the lowest placed (4th, b) sits. Rank alone would sit a.
    expect(r.byes).toEqual(["b"]);
    expect(court(r, 1)).toEqual({ team1: ["e", "a"], team2: ["d", "c"] }); // playing places 1, 2, 3, 5 → p1+p4 v p2+p3
  });

  it("X-MX-2 RB7-B6 X-AM-5: 6 rows, 1 court, rotation 0,1,0,1,0,1 by place → the two lowest placed of the 0s (places 3, 5) sit", () => {
    const placed = ["q1", "q2", "q3", "q4", "q5", "q6"];
    const rows = byPlace(placed).map((x, i) => ({ ...x, rotation: i % 2 }));
    const r = draw({ rows });
    expect(r.byes).toEqual(["q3", "q5"]);
    expect(court(r, 1)).toEqual({ team1: ["q1", "q6"], team2: ["q2", "q4"] }); // playing places 1, 2, 4, 6
  });

  it("X-MX-2 RB7-B6 RB7-B1: 6 rows, 1 court, every rotation 0 → places 5 and 6 sit", () => {
    const r = draw({ rows: byPlace(["q1", "q2", "q3", "q4", "q5", "q6"]) });
    expect(r.byes).toEqual(["q5", "q6"]);
    expect(court(r, 1)).toEqual({ team1: ["q1", "q4"], team2: ["q2", "q3"] });
  });

  it("X-MX-2 RB7-O7 RB7-O10: a late joiner (0 points, rotation at the baseline) is seated by its 0 points; a withdrawn player is not in rows, so never named", () => {
    const old = byPlace(["o1", "o2", "o3", "o4", "o5", "o6", "o7"], { rotation: 1 });
    const joiner = row("j", { rotation: 1 }); // RB7-B9: the present minimum, 1
    const r = draw({ rows: [...old, joiner], courtCount: 2, partnerHistory: [["o1", "w"]] }); // w withdrew
    expect(court(r, 2)).toEqual({ team1: ["o5", "j"], team2: ["o6", "o7"] }); // j is place 8 (0 points): p4 of court 2
    const named = [...r.matches.flatMap((m) => [...m.team1, ...m.team2]), ...r.byes, ...r.splitByDrawSeed.flat()];
    expect(named).toHaveLength(8);
    expect(named).not.toContain("w");
  });

  it("X-AM-5 RB7-B1 RB7-B6 RB7-E15: 100 random mexicano sequences (results, joins, leaves, no-shows, abandons, cancelled courts) of 4–12 players on 1–3 courts stay legal, even and deterministic after every step", { timeout: 20_000 }, () => {
    // Results are a pure function of the match (RB7-L1's rows built from history), so a cancelled court — out of history
    // (call 27) and credited nothing (RB7-E15) — changes neither the rows nor partnerHistory.
    const score = (key: string): number => {
      let h = 0x811c9dc5;
      for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
      return (h >>> 0) % 22; // team1's points of 21 + 1 shared on a level score: 0..21
    };
    const drawNext: DrawNextRound = (s: SequenceState) => {
      const rows = new Map(s.players.map((p) => [p, row(p, { rotation: s.rotation.get(p)!, byes: s.rotation.get(p)! })]));
      const add = (p: string, won: number, lost: number): void => {
        const x = rows.get(p);
        if (x === undefined) return; // a leaver
        rows.set(p, { ...x, pointsWon: x.pointsWon + won, pointsConceded: x.pointsConceded + lost, matchesWon: x.matchesWon + (won > lost ? 1 : 0), gamesPlayed: x.gamesPlayed + 1 });
      };
      for (const h of s.history) {
        for (const m of h.matches) {
          const a = score(`${s.drawSeed}:${h.roundNo}:${m.team1.join()}:${m.team2.join()}`);
          for (const p of m.team1) add(p, a, 21 - a);
          for (const p of m.team2) add(p, 21 - a, a);
        }
      }
      const partnerHistory = s.history.flatMap((h) => h.matches.flatMap((m) => [m.team1, m.team2]));
      return drawMexicanoRound({ roundNo: s.roundNo, courtCount: s.courtCount, rows: [...rows.values()], credit: "average", partnerHistory, drawSeed: s.drawSeed });
    };
    let runs = 0;
    let steps = 0;
    const kinds = { join: 0, leave: 0, no_show: 0, abandon: 0, draw: 0, cancel: 0 };
    fc.assert(
      fc.property(mexicanoSequenceCaseArb, (c) => {
        const report = runSequence(c, drawNext);
        expect(report.problems).toEqual([]);
        runs++;
        steps += report.steps;
        for (const k of Object.keys(kinds) as (keyof typeof kinds)[]) kinds[k] += report.byKind[k];
      }),
      { numRuns: 100 },
    );
    expect(runs).toBe(100);
    expect(steps).toBeGreaterThanOrEqual(100); // ≥ 1 step a run
    for (const [k, v] of Object.entries(kinds)) expect(v, `${k} steps that changed the state`).toBeGreaterThan(0);
  });
});

describe("X-MX-1 round 1, determinism and permutation invariance", () => {
  // single-sport: americano scheduling reads no SportModule
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const zeros = ids.map((id) => row(id));

  it("X-MX-1 RB7-M1: seeds 1–8 → court 1 = seeds 1–4 as 1+4 v 2+3, court 2 = seeds 5–8", () => {
    const seeds = new Map([["h", 1], ["c", 2], ["f", 3], ["a", 4], ["g", 5], ["b", 6], ["e", 7], ["d", 8]]);
    const r = draw({ roundNo: 1, rows: zeros, courtCount: 2, seeds });
    expect(court(r, 1)).toEqual({ team1: ["h", "a"], team2: ["c", "f"] });
    expect(court(r, 2)).toEqual({ team1: ["g", "d"], team2: ["b", "e"] });
    expect(r.splitByDrawSeed).toEqual([]); // round 1 has no table, so no shared place to split
  });

  it("X-MX-1 RB7-M1 RB7-M2: seeds are read in round 1 only — round 2 orders the same field by points", () => {
    const seeds = new Map([["h", 1], ["c", 2], ["f", 3], ["a", 4], ["g", 5], ["b", 6], ["e", 7], ["d", 8]]);
    const placed = ["d", "e", "b", "g", "a", "f", "c", "h"];
    const r = draw({ roundNo: 2, rows: byPlace(placed), courtCount: 2, seeds });
    expect(court(r, 1)).toEqual({ team1: ["d", "g"], team2: ["e", "b"] });
  });

  it("X-MX-1 RB7-M1: no seeds → the order is shuffle(drawSeed, sorted ids); a second call deep-equals; drawSeed 1 and 2 differ", () => {
    const o = shuffle(7, ids); // ids are sorted
    const r = draw({ roundNo: 1, rows: zeros, courtCount: 2, drawSeed: 7 });
    expect(court(r, 1)).toEqual({ team1: [o[0], o[3]], team2: [o[1], o[2]] });
    expect(court(r, 2)).toEqual({ team1: [o[4], o[7]], team2: [o[5], o[6]] });
    expect(draw({ roundNo: 1, rows: zeros, courtCount: 2, drawSeed: 7 })).toEqual(r);
    expect(draw({ roundNo: 1, rows: zeros, courtCount: 2, drawSeed: 1 })).not.toEqual(draw({ roundNo: 1, rows: zeros, courtCount: 2, drawSeed: 2 }));
  });

  it("X-MX-1 RB7-M1 (plan's call): two players typed the same seed → equal seeds go by playerId", () => {
    const rows = ["a", "b", "c", "d"].map((id) => row(id));
    // seeds d 1, b 1, c 2, a 2 → seed 1: b, d (by id); seed 2: a, c (by id) → places b, d, a, c → b+c v d+a
    const r = draw({ roundNo: 1, rows, seeds: new Map([["d", 1], ["c", 2], ["b", 1], ["a", 2]]) });
    expect(court(r, 1)).toEqual({ team1: ["b", "c"], team2: ["d", "a"] });
  });

  it("X-MX-1 RB7-M1 (plan's call): partial seeds → the seeded by seed first, the rest by shuffle(drawSeed, their sorted ids)", () => {
    const rest = shuffle(7, ["a", "c", "d", "e", "g", "h"]);
    const r = draw({ roundNo: 1, rows: zeros, courtCount: 2, drawSeed: 7, seeds: new Map([["b", 2], ["f", 1], ["zz", 3]]) }); // zz is not present
    expect(court(r, 1)).toEqual({ team1: ["f", rest[1]], team2: ["b", rest[0]] }); // places f, b, rest[0], rest[1]
    expect(court(r, 2)).toEqual({ team1: [rest[2], rest[5]], team2: [rest[3], rest[4]] });
  });

  it("X-MX-1 X-AM-5 (I9): 5 permutations of rows, of partnerHistory and of the seeds map → a deep-equal draw, in round 1 and round 3", () => {
    // round 3: 9 rows on 2 courts with shared places and history, so the sort, the split and the shape all matter
    const pts = [30, 30, 30, 20, 20, 10, 10, 10, 0];
    const rows = ["i", "h", "g", "f", "e", "d", "c", "b", "a"].map((id, k) => row(id, { pointsWon: pts[k]!, gamesPlayed: 2, rotation: k % 2 }));
    const history: (readonly [string, string])[] = [["i", "a"], ["h", "b"], ["g", "c"], ["f", "e"], ["i", "h"]];
    const seeds = new Map([["c", 1], ["e", 2], ["a", 3]]);
    const r3 = draw({ roundNo: 3, rows, courtCount: 2, partnerHistory: history, drawSeed: 11 });
    const r1 = draw({ roundNo: 1, rows: rows.map((x) => ({ ...x, pointsWon: 0 })), courtCount: 2, drawSeed: 11, seeds });
    let checked = 0;
    for (let k = 1; k <= 5; k++) {
      const permRows = shuffle(100 + k, rows);
      const permHistory = shuffle(200 + k, history).map(([x, y]) => (k % 2 === 0 ? ([y, x] as const) : ([x, y] as const)));
      const permSeeds = new Map(shuffle(300 + k, [...seeds]));
      expect(draw({ roundNo: 3, rows: permRows, courtCount: 2, partnerHistory: permHistory, drawSeed: 11 })).toEqual(r3);
      expect(draw({ roundNo: 1, rows: permRows.map((x) => ({ ...x, pointsWon: 0 })), courtCount: 2, drawSeed: 11, seeds: permSeeds })).toEqual(r1);
      checked++;
    }
    expect(checked).toBe(5);
    expect(r3.splitByDrawSeed.length).toBeGreaterThan(0); // the fixture does have shared places
  });
});

describe("X-MX-4 a place still shared when seating is split by the draw seed, and reported", () => {
  // single-sport: americano scheduling reads no SportModule

  /** 8 rows, places 1–8 by points, except the two named ids share one place (same points, diff and wins). */
  const tiedAt = (place: number, x: string, y: string): AmericanoRow[] => {
    const others = ["o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8"].slice(0, 6);
    const order = [...others.slice(0, place - 1), x, y, ...others.slice(place - 1)];
    return order.map((id, i) => row(id, { pointsWon: id === y ? 10 * (8 - order.indexOf(x)) : 10 * (8 - i), gamesPlayed: 2 }));
  };

  it("X-MX-4 RB7-L6 §12 'tie at a court boundary': places 4 and 5 tied → splitByDrawSeed names [x, y]; over drawSeed 1…20 both orders occur", () => {
    const rows = tiedAt(4, "x", "y");
    const onCourt1 = { x: 0, y: 0 };
    for (let drawSeed = 1; drawSeed <= 20; drawSeed++) {
      const r = draw({ rows, courtCount: 2, drawSeed });
      const first = r.matches[0]!.team1[1]; // place 4 = p4 of court 1
      const second = r.matches[1]!.team1[0]; // place 5 = p1 of court 2
      expect([first, second].sort()).toEqual(["x", "y"]);
      expect(r.splitByDrawSeed).toEqual([[first, second]]); // the run, in the order the seed placed it
      onCourt1[first as "x" | "y"]++;
    }
    expect(onCourt1.x + onCourt1.y).toBe(20);
    expect(onCourt1.x).toBeGreaterThan(0);
    expect(onCourt1.y).toBeGreaterThan(0);
  });

  it("X-MX-4 RB7-L6 (plan's call): the split is the order of shuffle(drawSeed + roundNo, sorted ids), so it varies by round — rounds 2…21 at seed 5", () => {
    const rows = tiedAt(4, "x", "y");
    const ids = rows.map((r) => r.playerId).sort();
    let xFirst = 0;
    for (let roundNo = 2; roundNo <= 21; roundNo++) {
      const want = shuffle(5 + roundNo, ids).filter((id) => id === "x" || id === "y");
      expect(draw({ rows, courtCount: 2, drawSeed: 5, roundNo }).splitByDrawSeed).toEqual([want]);
      if (want[0] === "x") xFirst++;
    }
    expect(xFirst).toBeGreaterThan(0); // both splits occur over the 20 rounds
    expect(xFirst).toBeLessThan(20);
  });

  it("X-MX-4 RB7-L6: a run inside one court (places 2 and 3) counts — it moves p1..p4, so the shape", () => {
    const r = draw({ rows: tiedAt(2, "x", "y"), courtCount: 2 });
    expect(r.splitByDrawSeed).toHaveLength(1);
    expect([...r.splitByDrawSeed[0]!].sort()).toEqual(["x", "y"]);
    expect(r.matches[0]!.team2).toEqual(r.splitByDrawSeed[0]); // places 2, 3 = team2 of court 1, in the split order
  });

  it("X-MX-4 RB7-L6 RB7-B6: a run wholly among sitters (places 5 and 6 of 6, 1 court, rotation 0) is not reported; at places 4 and 5 it is", () => {
    const six = (place: number): AmericanoRow[] => tiedAt(place, "x", "y").slice(0, 6);
    const sitters = draw({ rows: six(5) });
    expect([...sitters.byes].sort()).toEqual(["x", "y"]);
    expect(sitters.splitByDrawSeed).toEqual([]);
    const boundary = draw({ rows: six(4) });
    expect(boundary.splitByDrawSeed).toHaveLength(1);
    expect([...boundary.splitByDrawSeed[0]!].sort()).toEqual(["x", "y"]);
  });

  it("X-MX-4 RB7-L1: no shared place → nothing reported; distinct ties on diff and on wins are not shared", () => {
    const byDiff = byPlace(["a", "b", "c", "d"], { pointsWon: 20 }).map((x, i) => ({ ...x, pointsConceded: i })); // diff 20, 19, 18, 17
    const byWins = byPlace(["a", "b", "c", "d"], { pointsWon: 20 }).map((x, i) => ({ ...x, matchesWon: 3 - i }));
    expect(draw({ rows: byDiff }).splitByDrawSeed).toEqual([]);
    expect(court(draw({ rows: byDiff }), 1)).toEqual({ team1: ["a", "d"], team2: ["b", "c"] });
    expect(draw({ rows: byWins }).splitByDrawSeed).toEqual([]);
    expect(draw({ rows: byPlace(field(8)), courtCount: 2 }).splitByDrawSeed).toEqual([]);
  });
});

describe("X-MX-2 legality over field sizes", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-MX-2 RB7-M2 RB7-A1: n = 4…32 × courts 1…⌊n/4⌋+1, every row at 0 → legal rounds (c* courts, n − 4c* byes, everyone once): 149 draws", () => {
    let draws = 0;
    const bad: string[] = [];
    for (let n = 4; n <= 32; n++) {
      for (let c = 1; c <= Math.floor(n / 4) + 1; c++) {
        const players = field(n);
        bad.push(...legalityProblems(players, c, [draw({ rows: players.map((p) => row(p)), courtCount: c })], 2));
        draws++;
      }
    }
    expect(bad).toEqual([]);
    expect(draws).toBe(149); // Σ_{n=4}^{32} (⌊n/4⌋ + 1) = (4·1 + 4·2 + … + 4·7 + 8) + 29 = 120 + 29
  });
});
