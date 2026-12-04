// W7a americano / mexicano: the ONE order, used by the leaderboard and by the mexicano draw alike (design §5.5; rulebook
// RB7-L1–L5, L4a, B5, B10; rulings 309, 311, 328; row X-AM-8).
//
//   1. points, including the bye credit, as SHOWN: to one decimal, rounded half-up (RB7-L4a, 328);
//   2. point difference = pointsWon − pointsConceded over counted matches; a bye adds 0 (RB7-L2);
//   3. matches won (a level score at Time is no win: RB7-T3, the caller's count);
//   4. a shared place: the same rank number, competition ranking 1, 2, 2, 4 (RB7-L4).
//   Head-to-head is not in the chain (RB7-L5), and playerId never decides a place: it only orders a shared place's list.
//
// The bye credit is derived on read and never stored (§5.3, RB7-B5): "average" credits byes × the player's own average
// (pointsWon ÷ gamesPlayed, 0 before the first game); "none" credits nothing. A credited sit-out (RB7-O1, O3) is a bye,
// not a game (RB7-B10), so it raises `byes` and never `gamesPlayed`.
//
// Pure, integer arithmetic only: every value is in whole tenths of a point, so two totals that show the same tenth compare
// equal, and no float division or rounding can split them.
import { EngineError } from "../core/errors.ts";
import type { EntrantId } from "../core/types.ts";

/** What a bye earns, fixed before round 1: the key PR A stores (americano-settings.ts), so no mapping. */
export type ByeCredit = "average" | "none";

export interface AmericanoRow {
  playerId: EntrantId;
  pointsWon: number; // played units won, counted matches (integer ≥ 0)
  pointsConceded: number;
  matchesWon: number; // a level score at Time is no win (RB7-T3)
  gamesPlayed: number; // credited sit-outs are NOT games (RB7-B10)
  byes: number; // seats withheld + credited sit-outs: each earns the credit (RB7-O1, O3)
  rotation: number; // byes + joiner baseline: who sits next (B1, B9); missed rounds earn nothing (B7)
}

/** Integers, in tenths of a point. */
export interface CreditedPoints {
  creditTenths: number;
  pointsTenths: number;
}

/** One place on the table. The app displays these tenths and never re-rounds. */
export interface AmericanoPlace {
  playerId: EntrantId;
  rank: number;
  pointsTenths: number;
  creditTenths: number;
  pointDiff: number;
  matchesWon: number;
}

const ROW_FIELDS = ["pointsWon", "pointsConceded", "matchesWon", "gamesPlayed", "byes", "rotation"] as const;

/** Every numeric field of a row is a whole count: an integer ≥ 0 (NaN and fractions included in the refusal). */
function assertRow(row: AmericanoRow): void {
  for (const field of ROW_FIELDS) {
    const v = row[field];
    if (!Number.isInteger(v) || v < 0) {
      throw new EngineError("CONFIG_INVALID", `americano row ${row.playerId}: ${field} must be an integer ≥ 0, got ${v}`, {
        reason: "row_invalid",
        playerId: row.playerId,
      });
    }
  }
}

/** ⌊num ÷ den⌋ for integers num ≥ 0, den > 0, without a fractional intermediate: num − (num mod den) is a multiple of den,
 *  so the division is exact. */
function floorDiv(num: number, den: number): number {
  return (num - (num % den)) / den;
}

/**
 * The bye credit and the credited total, in whole tenths of a point (RB7-B5, B10, L4a; ruling 328).
 *
 * The credit is SHOWN AND RANKED to one decimal, rounded half-up, in integer arithmetic. With credit "average" and
 * gamesPlayed > 0, the exact credit is byes × pointsWon ÷ gamesPlayed, i.e. 10·byes·pointsWon ÷ gamesPlayed tenths, and
 * half-up is ⌊x + ½⌋, so
 *
 *   creditTenths = ⌊(20·byes·pointsWon + gamesPlayed) ÷ (2·gamesPlayed)⌋;
 *
 * otherwise (credit "none", or no game yet: the average is 0) creditTenths = 0. pointsTenths = 10·pointsWon +
 * creditTenths. Rounding the credit equals rounding the total: 10·pointsWon is a whole number of tenths, and
 * ⌊k + x + ½⌋ = k + ⌊x + ½⌋ for any integer k, so there is one rounding, and the table's total (26.3) is the value ranked.
 * The exact fraction is never compared: it would split 26.25 (21 + 21/4) from 26.2857… (23 + 23/7), which both show 26.3.
 *
 * @throws EngineError CONFIG_INVALID `{ reason: "row_invalid", playerId }` for a non-integer or negative field (NaN
 *   included) of the row: pointsWon, pointsConceded, matchesWon, gamesPlayed, byes or rotation.
 */
export function creditedPoints(row: AmericanoRow, credit: ByeCredit): CreditedPoints {
  assertRow(row);
  const creditTenths =
    credit === "average" && row.gamesPlayed > 0
      ? floorDiv(20 * row.byes * row.pointsWon + row.gamesPlayed, 2 * row.gamesPlayed)
      : 0;
  return { creditTenths, pointsTenths: 10 * row.pointsWon + creditTenths };
}

/** A row's place before ranking: everything the table shows except the rank. */
function placeOf(row: AmericanoRow, credit: ByeCredit): Omit<AmericanoPlace, "rank"> {
  const { creditTenths, pointsTenths } = creditedPoints(row, credit);
  return {
    playerId: row.playerId,
    pointsTenths,
    creditTenths,
    pointDiff: row.pointsWon - row.pointsConceded,
    matchesWon: row.matchesWon,
  };
}

/** The three rungs of the order, all compared descending: the ONE definition the comparator and the table share. */
const keyOf = (p: Omit<AmericanoPlace, "rank">): readonly number[] => [p.pointsTenths, p.pointDiff, p.matchesWon];

/** < 0 when the key `a` comes first (the larger value at the first rung that differs). */
function compareKeys(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) {
    const d = b[i]! - a[i]!;
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The one order (RB7-L1, L2, L4, L5): < 0 puts `a` first. pointsTenths (credit included, as shown) descending, then
 * point difference (pointsWon − pointsConceded) descending, then matchesWon descending; 0 is a shared place. Never reads
 * playerId, and there is no head-to-head rung.
 *
 * @throws EngineError CONFIG_INVALID `{ reason: "row_invalid", playerId }` for a non-integer or negative field of either
 *   row (see creditedPoints).
 */
export function compareAmericanoRows(a: AmericanoRow, b: AmericanoRow, credit: ByeCredit): number {
  return compareKeys(keyOf(placeOf(a, credit)), keyOf(placeOf(b, credit)));
}

/** playerId by UTF-16 code unit: a locale-free, total order for listing a shared place (the app re-sorts it by name). */
function byPlayerId(a: { playerId: EntrantId }, b: { playerId: EntrantId }): number {
  return a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0;
}

/**
 * The table: competition ranking (1, 2, 2, 4: rank = 1 + the rows strictly ahead, RB7-L4); listed by rank, then
 * playerId. An empty field is [] (RB7-E11's all-zero table is the caller's rows at 0, which share place 1).
 *
 * @throws EngineError CONFIG_INVALID `{ reason: "row_invalid", playerId }` for a non-integer or negative field of any
 *   row (see creditedPoints).
 */
export function rankAmericano(rows: readonly AmericanoRow[], credit: ByeCredit): AmericanoPlace[] {
  const sorted = rows.map((row) => placeOf(row, credit));
  sorted.sort((x, y) => compareKeys(keyOf(x), keyOf(y)) || byPlayerId(x, y));
  const places: AmericanoPlace[] = [];
  sorted.forEach((entry, i) => {
    const prev = places[i - 1];
    // a shared place keeps the rank of the first row in it; the next place skips (1, 2, 2, 4)
    const rank = prev !== undefined && compareKeys(keyOf(prev), keyOf(entry)) === 0 ? prev.rank : i + 1;
    places.push({ playerId: entry.playerId, rank, pointsTenths: entry.pointsTenths, creditTenths: entry.creditTenths, pointDiff: entry.pointDiff, matchesWon: entry.matchesWon });
  });
  return places;
}
