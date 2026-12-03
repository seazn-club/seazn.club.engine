// W7a one order for the americano/mexicano table and draw — rulebook RB7-L1, L2, L4, L4a, L5, L8, B5, B10, E11, T3 and the
// §12 rows "5 players, own-average credit" and "Timed, Time at 15–15"; row X-AM-8 (rules/cross-sport.md); rulings 309, 311,
// 328. Every expected number is derived in its comment from the rulebook text (credit = byes × pointsWon ÷ gamesPlayed, shown
// and ranked to one decimal, half-up), never from americano-order.ts. Ids are chosen so that `a` < `b` by id while `b` must
// rank first (RB7-L8, class 19): an order that fell back on playerId would put `a` first and red.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EngineError } from "../core/errors.ts";
import {
  compareAmericanoRows,
  creditedPoints,
  rankAmericano,
  type AmericanoPlace,
  type AmericanoRow,
  type ByeCredit,
} from "./americano-order.ts";

/** A row as the caller builds it; `rotation` follows `byes` (no joiner baseline in these cases). */
function row(playerId: string, pointsWon: number, pointsConceded: number, matchesWon: number, gamesPlayed: number, byes = 0): AmericanoRow {
  return { playerId, pointsWon, pointsConceded, matchesWon, gamesPlayed, byes, rotation: byes };
}

const CREDITS: readonly ByeCredit[] = ["average", "none"];

function refusalOf(fn: () => unknown): EngineError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EngineError) return e;
    throw e;
  }
  throw new Error("expected an EngineError, none was thrown");
}

const ids = (places: readonly AmericanoPlace[]): string[] => places.map((p) => p.playerId);
const ranks = (places: readonly AmericanoPlace[]): number[] => places.map((p) => p.rank);

describe("X-AM-8 one order: credited points, point difference, matches won, shared place", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-8 RB7-E11: an empty field ranks to [] (R13: the empty case first)", () => {
    for (const credit of CREDITS) expect(rankAmericano([], credit), credit).toEqual([]);
  });

  it("X-AM-8 RB7-E11: four rows of zeros share place 1, listed by playerId, every total 0", () => {
    // RB7-E11: "every player is shown at 0, all tied, shared place 1"; RB7-L4: display order within a shared place is not rank
    const places = rankAmericano([row("d", 0, 0, 0, 0), row("b", 0, 0, 0, 0), row("a", 0, 0, 0, 0), row("c", 0, 0, 0, 0)], "average");
    expect(places).toHaveLength(4);
    expect(ids(places)).toEqual(["a", "b", "c", "d"]);
    expect(ranks(places)).toEqual([1, 1, 1, 1]);
    expect(places.map((p) => p.pointsTenths)).toEqual([0, 0, 0, 0]);
    expect(places.map((p) => p.creditTenths)).toEqual([0, 0, 0, 0]);
  });

  it("X-AM-8 RB7-L1 RB7-L8 rung 1: b on 30 points beats a on 29 whatever the difference (a +20, b −5)", () => {
    const a = row("a", 29, 9, 3, 4); // diff 29 − 9 = +20
    const b = row("b", 30, 35, 1, 4); // diff 30 − 35 = −5
    for (const credit of CREDITS) {
      expect(compareAmericanoRows(b, a, credit), credit).toBeLessThan(0);
      expect(compareAmericanoRows(a, b, credit), credit).toBeGreaterThan(0);
      const places = rankAmericano([a, b], credit);
      expect(ids(places), credit).toEqual(["b", "a"]);
      expect(ranks(places), credit).toEqual([1, 2]);
      expect(places.map((p) => p.pointDiff), credit).toEqual([-5, 20]);
    }
  });

  it("X-AM-8 RB7-L1 RB7-L2 RB7-L8 rung 2: points 30 each, b on difference +6 beats a on +2", () => {
    // differential: today equal points sort by playerId (americano.ts:94), so `a` would come first; the one order puts b first
    const a = row("a", 30, 28, 2, 4); // diff +2
    const b = row("b", 30, 24, 2, 4); // diff +6
    for (const credit of CREDITS) {
      expect(compareAmericanoRows(b, a, credit), credit).toBeLessThan(0);
      expect(compareAmericanoRows(a, b, credit), credit).toBeGreaterThan(0);
      const places = rankAmericano([a, b], credit);
      expect(ids(places), credit).toEqual(["b", "a"]);
      expect(ranks(places), credit).toEqual([1, 2]);
    }
  });

  it("X-AM-8 RB7-L1 RB7-L8 rung 3: points 30 and difference +4 each, b on 3 won beats a on 2", () => {
    const a = row("a", 30, 26, 2, 4); // diff +4, 2 won
    const b = row("b", 30, 26, 3, 4); // diff +4, 3 won
    for (const credit of CREDITS) {
      expect(compareAmericanoRows(b, a, credit), credit).toBeLessThan(0);
      expect(compareAmericanoRows(a, b, credit), credit).toBeGreaterThan(0);
      const places = rankAmericano([a, b], credit);
      expect(ids(places), credit).toEqual(["b", "a"]);
      expect(ranks(places), credit).toEqual([1, 2]);
      expect(places.map((p) => p.matchesWon), credit).toEqual([3, 2]);
    }
  });

  it("X-AM-8 RB7-L4: all three rungs equal is a shared place; ranks run 1, 2, 2, 4 (competition ranking)", () => {
    const d = row("d", 40, 30, 3, 4); // 40 points: alone first
    const b = row("b", 30, 26, 3, 4); // 30, +4, 3 won
    const c = row("c", 30, 26, 3, 4); // the same three numbers as b
    const a = row("a", 20, 30, 1, 4); // 20 points: last, behind two players sharing 2nd → rank 4
    for (const credit of CREDITS) {
      expect(compareAmericanoRows(b, c, credit), credit).toBe(0);
      expect(compareAmericanoRows(c, b, credit), credit).toBe(0);
      const places = rankAmericano([a, c, b, d], credit);
      expect(ids(places), credit).toEqual(["d", "b", "c", "a"]);
      expect(ranks(places), credit).toEqual([1, 2, 2, 4]);
    }
  });

  it("X-AM-8 RB7-L5: head-to-head is not in the chain: no h2h input exists on a row, and a smuggled one changes nothing", () => {
    // @ts-expect-error RB7-L5: AmericanoRow has no head-to-head field; if this compiles, an h2h input exists
    const typed: AmericanoRow = { ...row("a", 30, 26, 3, 4), h2h: { b: 1 } };
    // a built row carries no h2h key, and neither does the place the table shows
    const built = row("a", 30, 26, 3, 4);
    expect("h2h" in built).toBe(false);
    const [place] = rankAmericano([built], "average");
    expect("h2h" in place!).toBe(false);
    expect(Object.keys(place!).sort()).toEqual(["creditTenths", "matchesWon", "playerId", "pointDiff", "pointsTenths", "rank"]);
    // a row that DOES carry head-to-head data at runtime (a beat b) still shares its place with b
    expect(compareAmericanoRows(typed, row("b", 30, 26, 3, 4), "average")).toBe(0);
    expect(ranks(rankAmericano([typed, row("b", 30, 26, 3, 4)], "average"))).toEqual([1, 1]);
  });

  it("X-AM-8 RB7-B5 §12 '5 players, own-average credit': credit = byes × own average, 0 before any game", () => {
    // {42 won, 3 games, 1 bye}: average 42 ÷ 3 = 14, credit 1 × 14 = 14.0 → 140 tenths; total 42 + 14 = 56 → 560
    expect(creditedPoints(row("a", 42, 30, 2, 3, 1), "average")).toEqual({ creditTenths: 140, pointsTenths: 560 });
    // credit "none": a bye earns nothing; total 42 → 420
    expect(creditedPoints(row("a", 42, 30, 2, 3, 1), "none")).toEqual({ creditTenths: 0, pointsTenths: 420 });
    // §12: "a player with 0 games sits round 1 → credit 0 after round 1" (B5: with 0 games played the average is 0)
    expect(creditedPoints(row("a", 0, 0, 0, 0, 1), "average")).toEqual({ creditTenths: 0, pointsTenths: 0 });
    // … recomputed once they play: the same player after one game of 21 → average 21, credit 1 × 21 = 21.0 → 210; total 420
    expect(creditedPoints(row("a", 21, 15, 1, 1, 1), "average")).toEqual({ creditTenths: 210, pointsTenths: 420 });
  });

  it("X-AM-8 RB7-B10: a credited sit-out raises byes, not gamesPlayed (not a game in the average's denominator)", () => {
    // {40 won, 4 games, 2 byes (1 seat withheld + 1 no-show credit)}: average 40 ÷ 4 = 10, credit 2 × 10 = 20 → 200;
    // total 40 + 20 = 60 → 600. Counting the credited sit-out as a game (40 ÷ 5 = 8, 1 × 8 → 480) or both byes in the
    // denominator (40 ÷ 6 × 2 = 13.3 → 533) gives another number.
    expect(creditedPoints(row("a", 40, 30, 2, 4, 2), "average")).toEqual({ creditTenths: 200, pointsTenths: 600 });
  });

  it("X-AM-8 RB7-L4a Review Focus 1 (a): 26.25 and 26.2857… both show 26.3 and share a place (ranked as shown, 328)", () => {
    // {21, 4 games, 1 bye}: 21 + 21/4 = 26.25 exactly; {23, 7 games, 1 bye}: 23 + 23/7 = 26.2857… exactly. Both show 26.3
    // (263 tenths, half-up), with the same difference (+10) and won (2): RB7-L4a ranks the shown value, so one shared place
    // although the exact values differ.
    const a = row("a", 21, 11, 2, 4, 1); // diff +10
    const b = row("b", 23, 13, 2, 7, 1); // diff +10
    expect(creditedPoints(a, "average").pointsTenths).toBe(263);
    expect(creditedPoints(b, "average").pointsTenths).toBe(263);
    expect(compareAmericanoRows(a, b, "average")).toBe(0);
    expect(compareAmericanoRows(b, a, "average")).toBe(0);
    expect(ranks(rankAmericano([b, a], "average"))).toEqual([1, 1]);
  });

  it("X-AM-8 RB7-L4a Review Focus 1 (b): the half-up boundary: credit 5.25 shows 5.3 → 53 tenths (truncation and half-even give 52)", () => {
    // 1 × 21 ÷ 4 = 5.25 → 52.5 tenths → half-up 53; total 210 + 53 = 263
    expect(creditedPoints(row("a", 21, 11, 2, 4, 1), "average")).toEqual({ creditTenths: 53, pointsTenths: 263 });
    // the other row of (a): 1 × 23 ÷ 7 = 3.2857… → 32.857 tenths → 33; total 230 + 33 = 263
    expect(creditedPoints(row("b", 23, 13, 2, 7, 1), "average")).toEqual({ creditTenths: 33, pointsTenths: 263 });
  });

  it("X-AM-8 RB7-L4a Review Focus 1 (c): 80/3 reached two ways (20 + 6.67, 16 + 10.67) shows 26.7 for both and shares", () => {
    // {20, 3 games, 1 bye}: 20/3 = 6.667 → 66.67 tenths → 67; total 200 + 67 = 267
    // {16, 3 games, 2 byes}: 32/3 = 10.667 → 106.67 tenths → 107; total 160 + 107 = 267
    const a = row("a", 20, 14, 2, 3, 1); // diff +6
    const b = row("b", 16, 10, 2, 3, 2); // diff +6
    expect(creditedPoints(a, "average")).toEqual({ creditTenths: 67, pointsTenths: 267 });
    expect(creditedPoints(b, "average")).toEqual({ creditTenths: 107, pointsTenths: 267 });
    expect(compareAmericanoRows(a, b, "average")).toBe(0);
    expect(ranks(rankAmericano([a, b], "average"))).toEqual([1, 1]);
  });

  it("X-AM-8 RB7-T3 RB7-L2 §12 'Timed, Time at 15–15': a level match adds 15 a side and no win; byes move no difference", () => {
    // §12: Time at 15–15 → "15 points each, diff 0, neither wins": two players whose only game it was share place 1
    const x = row("x", 15, 15, 0, 1);
    const y = row("y", 15, 15, 0, 1);
    const level = rankAmericano([y, x], "none");
    expect(level.map((p) => [p.playerId, p.rank, p.pointsTenths, p.pointDiff, p.matchesWon])).toEqual([
      ["x", 1, 150, 0, 0],
      ["y", 1, 150, 0, 0],
    ]);
    // a player on 30–26 over 3 games (+4, 2 won) plays a 15–15 Time: 45–41 over 4 games, still +4 and still 2 won
    const before = rankAmericano([row("p", 30, 26, 2, 3)], "none")[0]!;
    const after = rankAmericano([row("p", 45, 41, 2, 4)], "none")[0]!;
    expect([before.pointDiff, before.matchesWon]).toEqual([4, 2]);
    expect([after.pointDiff, after.matchesWon]).toEqual([4, 2]);
    // RB7-L2 "a bye adds 0 to the difference": 3 byes of credit (3 × 45 ÷ 4 = 33.75 → 337.5 tenths → 338) raise the total to
    // 450 + 338 = 788 and leave the difference at +4
    const sat = rankAmericano([row("p", 45, 41, 2, 4, 3)], "average")[0]!;
    expect([sat.pointsTenths, sat.creditTenths, sat.pointDiff, sat.matchesWon]).toEqual([788, 338, 4, 2]);
  });

  it("X-AM-8 row_invalid: a non-integer or negative field is refused with CONFIG_INVALID {reason: row_invalid, playerId}", () => {
    const fields = ["pointsWon", "pointsConceded", "matchesWon", "gamesPlayed", "byes", "rotation"] as const;
    let checked = 0;
    for (const field of fields) {
      for (const bad of [-1, 1.5, Number.NaN]) {
        const r: AmericanoRow = { ...row("q", 10, 8, 1, 2, 1), [field]: bad };
        for (const credit of CREDITS) {
          for (const call of [() => creditedPoints(r, credit), () => rankAmericano([row("ok", 1, 0, 1, 1), r], credit), () => compareAmericanoRows(row("ok", 1, 0, 1, 1), r, credit)]) {
            const e = refusalOf(call);
            expect(e.code, `${field}=${bad}`).toBe("CONFIG_INVALID");
            expect(e.data, `${field}=${bad}`).toEqual({ reason: "row_invalid", playerId: "q" });
            checked++;
          }
        }
      }
    }
    expect(checked).toBe(6 * 3 * 2 * 3);
  });

  it("X-AM-8 second call: rankAmericano twice on the same rows deep-equals, and the input is untouched", () => {
    const rows = [row("d", 40, 30, 3, 4), row("b", 30, 26, 3, 4, 1), row("c", 30, 26, 3, 4), row("a", 20, 30, 1, 4)];
    const copy = structuredClone(rows);
    for (const credit of CREDITS) expect(rankAmericano(rows, credit), credit).toEqual(rankAmericano(rows, credit));
    expect(rows).toEqual(copy);
  });

  it("X-AM-8 after a withdrawal or void: a row with no game and no points ranks by its numbers (credit 0, below any point)", () => {
    // a player whose only game was voided: 0 games, 0 points, 2 byes → B5 credit 0; behind a player on 1 point
    const gone = row("a", 0, 0, 0, 0, 2);
    const places = rankAmericano([gone, row("b", 1, 0, 0, 1)], "average");
    expect(places.map((p) => [p.playerId, p.rank, p.pointsTenths, p.creditTenths])).toEqual([
      ["b", 1, 10, 0],
      ["a", 2, 0, 0],
    ]);
  });

  it("X-AM-8 sweep (200 runs): ranks are competition ranks against an independent oracle; the comparator is antisymmetric and transitive", () => {
    // Oracle, written from the rule and not from americano-order.ts: the shown credit is 10 × byes × pointsWon ÷ gamesPlayed
    // rounded half-up (Math.round on a float is exact here: small integers, and a .5 is exactly representable), the key is
    // (pointsTenths, pointsWon − pointsConceded, matchesWon), all descending; rank = 1 + rows strictly ahead.
    const oracleKey = (r: AmericanoRow, credit: ByeCredit): [number, number, number] => {
      const creditTenths = credit === "average" && r.gamesPlayed > 0 ? Math.round((10 * r.byes * r.pointsWon) / r.gamesPlayed) : 0;
      return [10 * r.pointsWon + creditTenths, r.pointsWon - r.pointsConceded, r.matchesWon];
    };
    const ahead = (x: [number, number, number], y: [number, number, number]): boolean =>
      x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2];
    const small = fc.integer({ min: 0, max: 3 });
    const arbRow = fc.record({ pointsWon: fc.integer({ min: 0, max: 12 }), pointsConceded: small, matchesWon: small, gamesPlayed: small, byes: small });
    let runs = 0;
    let shared = 0;
    fc.assert(
      fc.property(fc.array(arbRow, { minLength: 1, maxLength: 7 }), fc.constantFrom<ByeCredit>("average", "none"), (raw, credit) => {
        runs++;
        // ids p6 … p0 so the input order is the reverse of id order
        const rows: AmericanoRow[] = raw.map((r, i) => ({ ...r, playerId: `p${raw.length - 1 - i}`, rotation: r.byes }));
        const keys = new Map(rows.map((r) => [r.playerId, oracleKey(r, credit)]));
        const places = rankAmericano(rows, credit);
        expect(places).toHaveLength(rows.length);
        for (const p of places) {
          const k = keys.get(p.playerId)!;
          expect(p.rank).toBe(1 + rows.filter((o) => ahead(keys.get(o.playerId)!, k)).length);
          expect([p.pointsTenths, p.pointDiff, p.matchesWon]).toEqual(k);
        }
        for (let i = 1; i < places.length; i++) {
          const [prev, cur] = [places[i - 1]!, places[i]!];
          expect(prev.rank <= cur.rank && (prev.rank < cur.rank || prev.playerId < cur.playerId)).toBe(true);
          if (prev.rank === cur.rank) shared++;
        }
        // every ordered pair and triple of the sample, collected and asserted once per run (an expect per triple is slow)
        const cmp = rows.map((x) => rows.map((y) => compareAmericanoRows(x, y, credit)));
        const broken: string[] = [];
        rows.forEach((_, i) =>
          rows.forEach((__, j) => {
            if (Math.sign(cmp[i]![j]!) !== -Math.sign(cmp[j]![i]!)) broken.push(`antisymmetry ${i},${j}`);
            rows.forEach((___, k) => {
              if (cmp[i]![j]! <= 0 && cmp[j]![k]! <= 0 && cmp[i]![k]! > 0) broken.push(`transitivity ${i},${j},${k}`);
            });
          }),
        );
        expect(broken).toEqual([]);
      }),
      { numRuns: 200 },
    );
    expect(runs).toBe(200);
    expect(shared, "the sample reached shared places").toBeGreaterThan(0);
  }, 30_000); // 2.4 s measured at a load average near 220: the budget is for a loaded runner, not the sweep's size
});
