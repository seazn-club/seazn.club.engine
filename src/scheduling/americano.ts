// Americano (W7a: design §5.2, §5.3, §5.7; OWNER 309, 310, 321; rulebook RB7-A1–A12, B1–B10, E1–E4, E8, E14) — padel's
// rotating-partner format: individuals change partner every round and points are personal. One draw call, pure and
// deterministic (the same players in any order, courts, rounds, seed and history give the same draw, RB7-A8):
//  - who sits: each round the n − 4c* players with the LOWEST rotation (byes + credited sit-outs + joiner baseline, the
//    caller's `sitOuts`, plus the sits drawn so far) sit out; ties go by the round's seeded order. So per-player sit-outs
//    never spread wider than max(before, 1) (RB7-B1, B9, B10);
//  - exact case: a fresh draw (no history, from round 1, every rotation 0) of n ∈ EXACT_WHIST_SIZES players on
//    courtCount ≥ ⌊n/4⌋ uses the exact whist tables of `americano-whist.ts` (every pair partners exactly once and opposes
//    exactly twice, RB7-A2–A4, A10), index i relabelled to shuffle(drawSeed, sorted ids)[i], court order = table order,
//    table [a, b, c, d] = a+c v b+d. Past the table's length, and in every other case, the heuristic draws;
//  - the heuristic (W7a T4 placeholder, replaced by T5's fewest-repeats search): the round's order (a fixed index
//    rotation on a fresh draw, shuffle(drawSeed + roundNo, sorted ids) otherwise) minus its sitters, quartets 1+4 v 2+3.
// Mexicano's `pairMexicanoRound` below is today's and goes with W7a T6.
import { EngineError } from "../core/errors.ts";
import { shuffle } from "../core/rng.ts";
import type { EntrantId } from "../core/types.ts";
import { EXACT_WHIST_SIZES, whistRounds } from "./americano-whist.ts";

/** The supported field (RB7-A11); more is refused (RB7-E14). */
export const AMERICANO_MAX_PLAYERS = 32;

export interface AmericanoConfig {
  courtCount: number; // parallel courts per round; c* = min(courtCount, ⌊n/4⌋) are used
  rounds: number; // the organiser's R
  drawSeed: number; // the stage's stored integer seed
}

export interface AmericanoMatch {
  id: string; // stable: `am-r{round}-c{court}`
  roundNo: number;
  court: number;
  team1: [EntrantId, EntrantId];
  team2: [EntrantId, EntrantId];
}

export interface AmericanoRound {
  roundNo: number;
  matches: AmericanoMatch[];
  byes: EntrantId[]; // players sitting out this round
  /** [] or ["partner_repeat"] (this round repeats a partnership from history or an earlier round); machine codes. */
  warnings: string[];
}

/** A round already played: the partnerships and oppositions that count. */
export interface AmericanoHistoryRound {
  roundNo: number;
  matches: readonly Pick<AmericanoMatch, "team1" | "team2">[];
}

export interface AmericanoRedrawInput {
  players: readonly EntrantId[]; // the present field now: leavers out, joiners in (4..32, unique)
  courtCount: number; // ≥ 1; courts used c* = min(courtCount, ⌊n/4⌋)
  fromRound: number; // first round to draw, ≥ 1
  toRound: number; // last round (the organiser's R), ≥ fromRound
  history: readonly AmericanoHistoryRound[]; // rounds before fromRound; may name players no longer present
  sitOuts: ReadonlyMap<EntrantId, number>; // rotation per present player (byes + credited sit-outs + joiner baseline); absent = 0
  drawSeed: number;
}

/** A seated round over labels (player indices on a fresh draw, ids otherwise): tables [a, b, c, d] = a+c v b+d. */
interface Seating<L> {
  tables: readonly (readonly [L, L, L, L])[];
  sitters: readonly L[];
}

const refuse = (message: string, data: Record<string, unknown>): EngineError => new EngineError("CONFIG_INVALID", message, data);

/** Code-unit order: the canonical order of ids, independent of locale and of the input array (I9). */
const byId = (a: EntrantId, b: EntrantId): number => (a < b ? -1 : a > b ? 1 : 0);

/** The Interfaces refusals, checked in this order. Returns the ids in canonical order. */
function validated(input: AmericanoRedrawInput): EntrantId[] {
  const { drawSeed, courtCount, fromRound, toRound } = input;
  if (!Number.isInteger(drawSeed)) throw refuse(`americano drawSeed must be an integer, got ${drawSeed}`, { reason: "draw_seed_invalid", drawSeed });
  const ids = [...input.players].sort(byId);
  for (let i = 1; i < ids.length; i++) {
    if (ids[i] === ids[i - 1]) throw refuse(`americano player ${ids[i]} is listed twice`, { reason: "duplicate_player", playerId: ids[i] });
  }
  const n = ids.length;
  if (n < 4) throw refuse(`Americano needs at least 4 players, got ${n}`, { reason: "americano_needs_four", players: n });
  if (n > AMERICANO_MAX_PLAYERS) {
    throw refuse(`Americano supports up to ${AMERICANO_MAX_PLAYERS} players, got ${n}`, { reason: "americano_field_cap", players: n, max: AMERICANO_MAX_PLAYERS });
  }
  if (!Number.isInteger(courtCount) || courtCount < 1) {
    throw refuse(`americano needs at least 1 court, got ${courtCount}`, { reason: "americano_needs_court", courtCount });
  }
  if (!Number.isInteger(fromRound) || !Number.isInteger(toRound) || fromRound < 1 || toRound < fromRound) {
    throw refuse(`americano rounds ${fromRound}..${toRound} are not a range from 1`, { reason: "round_range_invalid", fromRound, toRound });
  }
  // every entry, in id order (the first bad id is the same for any Map insertion order, I9)
  for (const playerId of [...input.sitOuts.keys()].sort(byId)) {
    const v = input.sitOuts.get(playerId)!;
    if (!Number.isInteger(v) || v < 0) {
      throw refuse(`americano sitOuts for ${playerId} must be an integer ≥ 0, got ${v}`, { reason: "sit_outs_invalid", playerId });
    }
  }
  return ids;
}

/** RB7-B1: the k labels with the lowest rotation sit, ties in `order`; the rest play in `order`, quartets 1+4 v 2+3. */
function seatByRotation<L>(order: readonly L[], rotation: ReadonlyMap<L, number>, cStar: number): Seating<L> {
  const k = order.length - 4 * cStar;
  const sitters = [...order].sort((a, b) => rotation.get(a)! - rotation.get(b)!).slice(0, k); // stable: ties keep `order`
  const sitting = new Set(sitters);
  const playing = order.filter((l) => !sitting.has(l));
  const tables: (readonly [L, L, L, L])[] = [];
  for (let c = 0; c < cStar; c++) {
    const [p1, p2, p3, p4] = playing.slice(4 * c, 4 * c + 4) as [L, L, L, L];
    tables.push([p1, p2, p4, p3]); // p1+p4 v p2+p3
  }
  return { tables, sitters };
}

/** A fresh draw over indices 0..n−1, seed-free: whist while it lasts (exact case), then the heuristic. */
function freshIndexSeatings(n: number, courtCount: number, rounds: number): Seating<number>[] {
  const cStar = Math.min(courtCount, Math.floor(n / 4));
  const whist = EXACT_WHIST_SIZES.includes(n) && courtCount >= Math.floor(n / 4) ? whistRounds(n) : null;
  const rotation = new Map<number, number>(Array.from({ length: n }, (_, i) => [i, 0]));
  const seatings: Seating<number>[] = [];
  for (let r = 0; r < rounds; r++) {
    const table = whist?.[r];
    let seating: Seating<number>;
    if (table !== undefined) {
      const seated = new Set(table.flat());
      seating = { tables: table, sitters: [...rotation.keys()].filter((i) => !seated.has(i)) };
    } else {
      const order = Array.from({ length: n }, (_, i) => (i + r) % n); // the round's fixed index order
      seating = seatByRotation(order, rotation, cStar);
    }
    for (const s of seating.sitters) rotation.set(s, rotation.get(s)! + 1);
    seatings.push(seating);
  }
  return seatings;
}

/** Any other input: rotation from `sitOuts`, the round's order seeded over the sorted ids. */
function seededSeatings(ids: readonly EntrantId[], input: AmericanoRedrawInput): Seating<EntrantId>[] {
  const cStar = Math.min(input.courtCount, Math.floor(ids.length / 4));
  const rotation = new Map(ids.map((id) => [id, input.sitOuts.get(id) ?? 0]));
  const seatings: Seating<EntrantId>[] = [];
  for (let r = input.fromRound; r <= input.toRound; r++) {
    const seating = seatByRotation(shuffle(input.drawSeed + r, ids), rotation, cStar);
    for (const s of seating.sitters) rotation.set(s, rotation.get(s)! + 1);
    seatings.push(seating);
  }
  return seatings;
}

/** Seatings over ids → rounds fromRound.., with `partner_repeat` counted from history and the rounds before. */
function toRounds(seatings: readonly Seating<EntrantId>[], fromRound: number, history: readonly AmericanoHistoryRound[]): AmericanoRound[] {
  const pair = (x: EntrantId, y: EntrantId): string => (x < y ? `${x}\u0000${y}` : `${y}\u0000${x}`);
  const partnered = new Set<string>();
  for (const h of history) for (const m of h.matches) for (const [x, y] of [m.team1, m.team2]) partnered.add(pair(x, y));
  return seatings.map((seating, i) => {
    const roundNo = fromRound + i;
    const matches = seating.tables.map(([a, b, c, d], court): AmericanoMatch => ({
      id: `am-r${roundNo}-c${court + 1}`,
      roundNo,
      court: court + 1,
      team1: [a, c],
      team2: [b, d],
    }));
    const pairs = matches.flatMap((m) => [pair(...m.team1), pair(...m.team2)]);
    const warnings = pairs.some((p) => partnered.has(p)) ? ["partner_repeat"] : [];
    for (const p of pairs) partnered.add(p);
    return { roundNo, matches, byes: [...seating.sitters].sort(byId), warnings };
  });
}

/**
 * Draw americano rounds fromRound..toRound for the present field (W7a, RB7-A1–A12, B1–B10). A fresh input (empty
 * history, fromRound 1, every rotation 0) is a seed-free index schedule relabelled by shuffle(drawSeed, sorted ids):
 * the exact whist tables when n ∈ EXACT_WHIST_SIZES and courtCount ≥ ⌊n/4⌋, then the heuristic. Any other input runs
 * the seeded heuristic over sorted ids; `sitOuts` are never ignored.
 *
 * @throws EngineError CONFIG_INVALID `{ reason, … }`, checked in this order: "draw_seed_invalid" { drawSeed },
 *   "duplicate_player" { playerId }, "americano_needs_four" { players }, "americano_field_cap" { players, max },
 *   "americano_needs_court" { courtCount }, "round_range_invalid" { fromRound, toRound } (non-integers included),
 *   "sit_outs_invalid" { playerId } (a sitOuts value that is NaN, negative or not an integer; the first in id order).
 */
export function redrawAmericano(input: AmericanoRedrawInput): AmericanoRound[] {
  const ids = validated(input);
  const fresh = input.history.length === 0 && input.fromRound === 1 && ids.every((id) => (input.sitOuts.get(id) ?? 0) === 0);
  if (fresh) {
    const label = shuffle(input.drawSeed, ids);
    const seatings = freshIndexSeatings(ids.length, input.courtCount, input.toRound).map(
      (s): Seating<EntrantId> => ({
        tables: s.tables.map(([a, b, c, d]) => [label[a]!, label[b]!, label[c]!, label[d]!] as const),
        sitters: s.sitters.map((i) => label[i]!),
      }),
    );
    return toRounds(seatings, 1, []);
  }
  return toRounds(seededSeatings(ids, input), input.fromRound, input.history);
}

/** Americano: all R rounds upfront, a fresh draw (≡ redrawAmericano from round 1 with no history and no sit-outs). */
export function generateAmericano(players: readonly EntrantId[], config: AmericanoConfig): AmericanoRound[] {
  return redrawAmericano({
    players,
    courtCount: config.courtCount,
    fromRound: 1,
    toRound: config.rounds,
    history: [],
    sitOuts: new Map(),
    drawSeed: config.drawSeed,
  });
}

/**
 * RB7-B9: a late joiner's rotation starts at the present field's minimum; 0 when nobody is present. `present` must
 * list EVERY present player with their rotation: there is no "absent = 0" here (unlike `sitOuts`), because the result
 * is the minimum over the map, and a present player left out cannot pull it down.
 */
export function joinerSitOutBaseline(present: ReadonlyMap<EntrantId, number>): number {
  return present.size === 0 ? 0 : Math.min(...present.values());
}

// ── Mexicano (today's; removed by W7a T6) ───────────────────────────────────────────────────────────────────────────

export interface AmericanoStanding {
  playerId: EntrantId;
  points: number; // personal points (fractional legal, Jul3/05)
}

function quartets(order: readonly EntrantId[], courtCount: number, roundNo: number): { matches: AmericanoMatch[]; byes: EntrantId[] } {
  const matches: AmericanoMatch[] = [];
  const playable = Math.min(Math.floor(order.length / 4), courtCount);
  for (let c = 0; c < playable; c++) {
    const q = order.slice(c * 4, c * 4 + 4);
    matches.push({
      id: `am-r${roundNo}-c${c + 1}`,
      roundNo,
      court: c + 1,
      // 1+4 vs 2+3 inside each quartet
      team1: [q[0]!, q[3]!],
      team2: [q[1]!, q[2]!],
    });
  }
  return { matches, byes: order.slice(playable * 4) };
}

/** Mexicano: ONE next round derived from the current personal standings —
 *  sort by points, quartet by rank, 1+4 vs 2+3 (21 May "re-rank each round"). */
export function pairMexicanoRound(
  standings: readonly AmericanoStanding[],
  config: Pick<AmericanoConfig, "courtCount">,
  roundNo: number,
): AmericanoRound {
  const order = [...standings]
    .sort((a, b) => b.points - a.points || a.playerId.localeCompare(b.playerId))
    .map((s) => s.playerId);
  const { matches, byes } = quartets(order, config.courtCount, roundNo);
  return {
    roundNo,
    matches,
    byes,
    warnings: order.length % 4 === 0 ? [] : [`${order.length} players — byes this round`],
  };
}
