// Mexicano (W7a: design §5.3, §5.5, §5.6, §10 call 27; OWNER 309, 311, 313, 326, 327; rulebook RB7-M1–M4, B1, B6, L6,
// E5, E6, E15, O7) — padel's ranked-partner format: each round is drawn from the table after the round before. One
// round per call, pure and deterministic (the same rows in any order, history, seeds and seed give the same round, I9):
//  - the order (RB7-M2, L1): round ≥ 2 sorts the rows by the ONE order of `americano-order.ts` (points with the bye
//    credit, then point difference, then matches won); a place still shared is split by the stored draw seed — each
//    shared run in the order of shuffle(drawSeed + roundNo, sorted ids) (plan's call: the split varies by round) — and
//    reported in `splitByDrawSeed` (RB7-L6). Round 1 (RB7-M1) has no table: the seeded players by seed, then the rest
//    by shuffle(drawSeed, their sorted ids) (plan's call for partial seeds); no seeds → shuffle(drawSeed, sorted ids);
//  - who sits (RB7-B6, ruling 326): the n − 4c* players with the FEWEST sit-outs (`rotation`) sit, ties → the lowest
//    placed sits; rank alone never picks a sitter. So the rotation spread never widens past max(before, 1) (B1);
//  - the courts (RB7-M2): places 1–4 of those playing to court 1, 5–8 to court 2, …; c* = min(courtCount, ⌊n/4⌋);
//  - the four on a court (RB7-M3, M4): p1+p4 v p2+p3; on a repeat p1+p3 v p2+p4, then p1+p2 v p3+p4; all three
//    repeat → the fewest repeats, then the earliest. A partnership in `partnerHistory` k times counts k. A cancelled
//    court's partnerships are never passed in (call 27, RB7-E15: never played).
import { EngineError } from "../core/errors.ts";
import { shuffle } from "../core/rng.ts";
import type { EntrantId } from "../core/types.ts";
import { AMERICANO_MAX_PLAYERS, type AmericanoMatch, type AmericanoRound } from "./americano.ts";
import { compareAmericanoRows, creditedPoints, type AmericanoRow, type ByeCredit } from "./americano-order.ts";

export interface MexicanoDrawInput {
  roundNo: number; // ≥ 1
  courtCount: number; // ≥ 1
  rows: readonly AmericanoRow[]; // present players only (≥ 4)
  credit: ByeCredit;
  partnerHistory: readonly (readonly [EntrantId, EntrantId])[]; // every earlier partnership that counts
  drawSeed: number;
  seeds?: ReadonlyMap<EntrantId, number>; // read in round 1 only (RB7-M1)
}

export interface MexicanoRound extends AmericanoRound {
  /** RB7-L6: every shared run (length > 1) the seed ordered, in that order, except one wholly among sitters; a run
   *  inside one court counts (it moves p1..p4, so the shape). Round 1 has no table, so none. */
  splitByDrawSeed: readonly (readonly EntrantId[])[];
}

const refuse = (message: string, data: Record<string, unknown>): EngineError => new EngineError("CONFIG_INVALID", message, data);

/** Code-unit order: the canonical order of ids, independent of locale and of the input array (I9). */
const byId = (a: EntrantId, b: EntrantId): number => (a < b ? -1 : a > b ? 1 : 0);

/** An unordered partnership. */
const pairKey = (x: EntrantId, y: EntrantId): string => (x < y ? `${x}\u0000${y}` : `${y}\u0000${x}`);

/** The three shapes over a court's places p1..p4 (indices 0..3), in RB7-M3/M4's order: [team1, team2]. */
const SHAPES = [
  [[0, 3], [1, 2]],
  [[0, 2], [1, 3]],
  [[0, 1], [2, 3]],
] as const;

/** The Interfaces refusals, in this order, then T2's row_invalid for every row. Returns the rows in id order (I9). */
function validated(input: MexicanoDrawInput): AmericanoRow[] {
  const { drawSeed, roundNo, courtCount } = input;
  if (!Number.isInteger(drawSeed)) throw refuse(`mexicano drawSeed must be an integer, got ${drawSeed}`, { reason: "draw_seed_invalid", drawSeed });
  if (!Number.isInteger(roundNo) || roundNo < 1) {
    throw refuse(`mexicano round ${roundNo} is not a round from 1`, { reason: "round_range_invalid", fromRound: roundNo, toRound: roundNo });
  }
  const rows = [...input.rows].sort((a, b) => byId(a.playerId, b.playerId));
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.playerId === rows[i - 1]!.playerId) throw refuse(`mexicano player ${rows[i]!.playerId} is listed twice`, { reason: "duplicate_player", playerId: rows[i]!.playerId });
  }
  const n = rows.length;
  if (n < 4) throw refuse(`Mexicano needs at least 4 present players, got ${n}`, { reason: "mexicano_needs_four", players: n });
  if (n > AMERICANO_MAX_PLAYERS) {
    throw refuse(`Mexicano supports up to ${AMERICANO_MAX_PLAYERS} players, got ${n}`, { reason: "americano_field_cap", players: n, max: AMERICANO_MAX_PLAYERS });
  }
  if (!Number.isInteger(courtCount) || courtCount < 1) {
    throw refuse(`mexicano needs at least 1 court, got ${courtCount}`, { reason: "americano_needs_court", courtCount });
  }
  // every row, in id order, through the one row guard (round 1 reads `rotation` too, and never compares rows)
  for (const row of rows) creditedPoints(row, input.credit);
  return rows;
}

/** The round's place order and its shared runs (length > 1, in placed order). */
function placeOrder(rows: readonly AmericanoRow[], input: MexicanoDrawInput): { order: EntrantId[]; runs: EntrantId[][] } {
  const ids = rows.map((r) => r.playerId);
  if (input.roundNo === 1) {
    const seeds = input.seeds ?? new Map<EntrantId, number>();
    const seeded = ids.filter((id) => seeds.has(id)).sort((a, b) => seeds.get(a)! - seeds.get(b)!); // stable: equal seeds by id
    const rest = ids.filter((id) => !seeds.has(id));
    return { order: [...seeded, ...shuffle(input.drawSeed, rest)], runs: [] };
  }
  const split = new Map(shuffle(input.drawSeed + input.roundNo, ids).map((id, i) => [id, i]));
  const sorted = [...rows].sort((a, b) => compareAmericanoRows(a, b, input.credit) || split.get(a.playerId)! - split.get(b.playerId)!);
  const runs: EntrantId[][] = [];
  sorted.forEach((r, i) => {
    if (i > 0 && compareAmericanoRows(sorted[i - 1]!, r, input.credit) === 0) runs[runs.length - 1]!.push(r.playerId);
    else runs.push([r.playerId]);
  });
  return { order: sorted.map((r) => r.playerId), runs: runs.filter((run) => run.length > 1) };
}

/**
 * Draw one mexicano round from the present players' rows (W7a, RB7-M1–M4, B1, B6, L6, E5, E6, E15, O7): the order
 * (round 1 by seed, else by the draw seed; later rounds by the one order, shared places split by the draw seed), the
 * sitters (fewest sit-outs, ties → the lowest placed), places 1–4 to court 1, …, and each court's shape (p1+p4 v p2+p3,
 * then the fallbacks, fewest repeats). A round whose chosen shape repeats a partnership on any court carries warnings
 * ["partner_repeat"]. Match ids `am-r{roundNo}-c{court}`; byes in id order.
 *
 * @throws EngineError CONFIG_INVALID `{ reason, … }`, checked in this order: "draw_seed_invalid" { drawSeed },
 *   "round_range_invalid" { fromRound: roundNo, toRound: roundNo } (roundNo < 1 or not an integer), "duplicate_player"
 *   { playerId }, "mexicano_needs_four" { players } (RB7-E5, E6), "americano_field_cap" { players, max },
 *   "americano_needs_court" { courtCount } (< 1 or not an integer); then "row_invalid" { playerId } for a non-integer or
 *   negative row field (americano-order.ts's guard; the first in id order).
 */
export function drawMexicanoRound(input: MexicanoDrawInput): MexicanoRound {
  const rows = validated(input);
  const n = rows.length;
  const { order, runs } = placeOrder(rows, input);
  const cStar = Math.min(input.courtCount, Math.floor(n / 4));
  const place = new Map(order.map((id, i) => [id, i]));
  const rotation = new Map(rows.map((r) => [r.playerId, r.rotation]));
  // RB7-B6: the fewest sit-outs sit first; among equal sit-outs the lowest placed sits
  const sitters = [...order].sort((a, b) => rotation.get(a)! - rotation.get(b)! || place.get(b)! - place.get(a)!).slice(0, n - 4 * cStar);
  const sitting = new Set(sitters);
  const playing = order.filter((id) => !sitting.has(id));

  const partnered = new Map<string, number>();
  for (const [x, y] of input.partnerHistory) partnered.set(pairKey(x, y), (partnered.get(pairKey(x, y)) ?? 0) + 1);
  const repeatsOf = (x: EntrantId, y: EntrantId): number => partnered.get(pairKey(x, y)) ?? 0;

  let repeated = false;
  const matches: AmericanoMatch[] = [];
  for (let c = 0; c < cStar; c++) {
    const q = playing.slice(4 * c, 4 * c + 4);
    // RB7-M4: the fewest repeats, ties → the earliest shape (so a repeat-free shape 1 always wins)
    let best = 0;
    let fewest = Number.POSITIVE_INFINITY;
    SHAPES.forEach(([[a, b], [d, e]], s) => {
      const repeats = repeatsOf(q[a]!, q[b]!) + repeatsOf(q[d]!, q[e]!);
      if (repeats < fewest) {
        fewest = repeats;
        best = s;
      }
    });
    if (fewest > 0) repeated = true;
    const [[a, b], [d, e]] = SHAPES[best]!;
    matches.push({ id: `am-r${input.roundNo}-c${c + 1}`, roundNo: input.roundNo, court: c + 1, team1: [q[a]!, q[b]!], team2: [q[d]!, q[e]!] });
  }
  return {
    roundNo: input.roundNo,
    matches,
    byes: [...sitters].sort(byId),
    warnings: repeated ? ["partner_repeat"] : [],
    splitByDrawSeed: runs.filter((run) => !run.every((id) => sitting.has(id))),
  };
}
