// Americano (W7a: design §5.2, §5.3, §5.7; OWNER 309, 310, 314, 321, 325; rulebook RB7-A1–A12, B1–B10, E1–E4, E8, E14,
// O6, O8, O9) — padel's rotating-partner format: individuals change partner every round and points are personal. One
// draw call, pure and deterministic (the same players in any order, courts, rounds, seed and history give the same draw,
// RB7-A8):
//  - who sits: each round the n − 4c* players with the LOWEST rotation (byes + credited sit-outs + joiner baseline, the
//    caller's `sitOuts`, plus the sits drawn so far) sit out; ties go by the round's order. So per-player sit-outs never
//    spread wider than max(before, 1) (RB7-B1, B9, B10);
//  - exact case: a fresh draw (no history, from round 1, every rotation 0) of n ∈ EXACT_WHIST_SIZES players on
//    courtCount ≥ ⌊n/4⌋ uses the exact whist tables of `americano-whist.ts` (every pair partners exactly once and opposes
//    exactly twice, RB7-A2–A4, A10), court order = table order, table [a, b, c, d] = a+c v b+d;
//  - every other round is the fewest-repeats draw (RB7-A5, A5a; X-AM-3): the players who play are paired by a perfect
//    matching with the fewest repeat partners (zero while the round number ≤ T(n, c) = min(⌊n(n−1)/(4c*)⌋, n − 1),
//    ruling 325's bar with c*), then the pairs are grouped into courts with the fewest repeated opponents (oppositions
//    met before, then the sum of earlier meetings), single-pair swaps between two courts run to a fixed point (X-AM-12).
//    A round whose matching misses the bar restarts the whole draw (up to 8 times) with other tie orders, sitters
//    included; the fresh sweep over every non-exact cell holds the bar for every R ≤ T and every seed;
//  - a fresh draw is computed over player INDICES with no seed in it and relabelled index i → shuffle(drawSeed, sorted
//    ids)[i], so its repeat counts are the same for every seed; any other input (history, a sit-out, a redraw from round
//    k > 1) runs the same search over sorted ids with the seed in its tie orders, counting partners and opponents from
//    `history` (RB7-A12, O6, O8). A player not in `players` is never seated (RB7-O9).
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

// ── The fewest-repeats draw over indices 0..n−1 (W7a T5) ─────────────────────────────────────────────────────────────

/** Search limits (plan T5): DFS nodes per matching search, whole-draw restarts after a missed bar. */
const NODE_BUDGET = 20_000;
const RESTARTS = 8;

/** X-AM-3 / RB7-A5a (ruling 325, with c* for c): zero repeat partners for every round number ≤ this. */
function noRepeatBar(n: number, cStar: number): number {
  return Math.min(Math.floor((n * (n - 1)) / (4 * cStar)), n - 1);
}

/** Salts that keep a restart's two shuffles (who sits, the search's candidate order) independent. */
const SIT = 1;
const SEARCH = 2;

/** A 32-bit seed derived from the parts (FNV-1a over each part's low and high words). */
function derivedSeed(parts: readonly number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    for (const w of [p % 0x1_0000_0000, Math.floor(p / 0x1_0000_0000)]) {
      h = Math.imul(h ^ (w | 0), 0x01000193);
      h ^= h >>> 15;
    }
  }
  return h >>> 0;
}

/** What one draw over indices needs. Counts are n×n, row-major; `rotation` per index. */
interface IndexPlan {
  n: number;
  cStar: number;
  fromRound: number;
  toRound: number;
  bar: number;
  partners: Uint16Array; // P: partnerships so far (history)
  opponents: Uint16Array; // O: oppositions so far (history)
  rotation: readonly number[];
  /** The round's tie order for who sits (T4's rule); a restart varies it, so the sitters mix differently. */
  sitOrder(restart: number, roundNo: number): readonly number[];
  /** The matching searches' candidate order: seed-free on a fresh draw, seeded otherwise. */
  candidateOrder(restart: number, roundNo: number): readonly number[];
  /** A round fixed in advance (the exact whist table), seated as given. */
  fixedRound(roundNo: number): Seating<number> | undefined;
}

/** RB7-B1 (T4's rule): the k labels with the lowest rotation sit, ties in `order`; the rest play, in `order`. */
function whoSits(order: readonly number[], rotation: readonly number[], cStar: number): { sitters: number[]; playing: number[] } {
  const k = order.length - 4 * cStar;
  const sitters = [...order].sort((a, b) => rotation[a]! - rotation[b]!).slice(0, k); // stable: ties keep `order`
  const sitting = new Set(sitters);
  return { sitters, playing: order.filter((l) => !sitting.has(l)) };
}

/**
 * A perfect matching of `players` (in candidate order) using only pairs never partnered (P = 0): depth-first, the player
 * with the fewest open partners first, candidates in order, at most NODE_BUDGET nodes; null when none is found.
 */
function zeroRepeatMatching(players: readonly number[], n: number, P: Uint16Array): [number, number][] | null {
  const free = new Uint8Array(n);
  for (const p of players) free[p] = 1;
  const pairs: [number, number][] = [];
  let nodes = 0;
  let aborted = false;
  const go = (left: number): boolean => {
    if (left === 0) return true;
    if (++nodes > NODE_BUDGET) {
      aborted = true;
      return false;
    }
    let u = -1;
    let fewest = Number.POSITIVE_INFINITY;
    for (const x of players) {
      if (free[x] === 0) continue;
      let open = 0;
      for (const y of players) if (y !== x && free[y] === 1 && P[x * n + y] === 0) open++;
      if (open === 0) return false;
      if (open < fewest) {
        fewest = open;
        u = x;
        if (open === 1) break;
      }
    }
    free[u] = 0;
    for (const v of players) {
      if (free[v] === 0 || P[u * n + v] !== 0) continue;
      free[v] = 0;
      pairs.push([u, v]);
      if (go(left - 2)) return true;
      pairs.pop();
      free[v] = 1;
      if (aborted) break;
    }
    free[u] = 1;
    return false;
  };
  return go(players.length) ? pairs : null;
}

/** A perfect matching of `players` with the fewest Σ P (branch and bound, first free player first, candidates by P then
 *  order, at most NODE_BUDGET nodes; the first descent is the greedy matching, so one always exists). */
function fewestRepeatMatching(players: readonly number[], n: number, P: Uint16Array): [number, number][] {
  const free = new Uint8Array(n);
  for (const p of players) free[p] = 1;
  const current: [number, number][] = [];
  let best: [number, number][] = [];
  let bestCost = Number.POSITIVE_INFINITY;
  let nodes = 0;
  const go = (left: number, cost: number): void => {
    if (cost >= bestCost) return;
    if (left === 0) {
      best = [...current];
      bestCost = cost;
      return;
    }
    nodes++;
    const u = players.find((x) => free[x] === 1)!;
    free[u] = 0;
    const candidates = players.filter((v) => free[v] === 1).sort((a, b) => P[u * n + a]! - P[u * n + b]!); // stable: order
    for (const v of candidates) {
      free[v] = 0;
      current.push([u, v]);
      go(left - 2, cost + P[u * n + v]!);
      current.pop();
      free[v] = 1;
      if (bestCost === 0 || nodes > NODE_BUDGET) break;
    }
    free[u] = 1;
  };
  go(players.length, 0);
  return best;
}

/** Count one more meeting of x and y in a symmetric n×n count matrix. */
function meet(m: Uint16Array, n: number, x: number, y: number): void {
  m[x * n + y] = m[x * n + y]! + 1;
  m[y * n + x] = m[y * n + x]! + 1;
}

/** The weight of a repeated opposition in `opposition`: above any Σ O two courts can reach (2 × 4 × 65 535 < 2^20). */
const REPEATED = 2 ** 20;

/**
 * X-AM-12's court cost, lexicographic (ruling 310, "most distinct opponents"): first the number of the four oppositions
 * of pair a against pair b met before (O > 0), then Σ O, encoded as REPEATED × count + Σ O. Costs add across courts and
 * still compare lexicographically, because Σ O over two courts stays below REPEATED.
 */
function opposition(a: readonly [number, number], b: readonly [number, number], n: number, O: Uint16Array): number {
  let cost = 0;
  for (const x of a) {
    for (const y of b) {
      const met = O[x * n + y]!;
      cost += (met > 0 ? REPEATED : 0) + met;
    }
  }
  return cost;
}

/**
 * X-AM-12: group the pairs into courts with the fewest repeated opponents (`opposition`: oppositions met before, then
 * Σ O). Greedy (each next pair takes the opposing pair that costs least, ties in pair order), then single-pair swaps
 * between two courts while one lowers the cost: a fixed point, reached because the cost is a non-negative integer that
 * every swap lowers.
 */
function groupCourts(pairs: readonly (readonly [number, number])[], n: number, O: Uint16Array): [readonly [number, number], readonly [number, number]][] {
  const left = [...pairs];
  const courts: [readonly [number, number], readonly [number, number]][] = [];
  while (left.length > 0) {
    const a = left.shift()!;
    let at = 0;
    for (let i = 1; i < left.length; i++) if (opposition(a, left[i]!, n, O) < opposition(a, left[at]!, n, O)) at = i;
    courts.push([a, left.splice(at, 1)[0]!]);
  }
  for (let improved = true; improved; ) {
    improved = false;
    for (let i = 0; i < courts.length; i++) {
      for (let j = i + 1; j < courts.length; j++) {
        for (const s of [0, 1] as const) {
          for (const t of [0, 1] as const) {
            const [A, B] = [courts[i]!, courts[j]!];
            const nextA: [readonly [number, number], readonly [number, number]] = [A[1 - s]!, B[t]];
            const nextB: [readonly [number, number], readonly [number, number]] = [B[1 - t]!, A[s]];
            if (opposition(...nextA, n, O) + opposition(...nextB, n, O) < opposition(...A, n, O) + opposition(...B, n, O)) {
              courts[i] = nextA;
              courts[j] = nextB;
              improved = true;
            }
          }
        }
      }
    }
  }
  return courts;
}

/** One draw attempt of rounds fromRound..toRound. `missed` = some round ≤ the bar repeats a partner. */
function drawIndexRounds(plan: IndexPlan, restart: number): { seatings: Seating<number>[]; missed: boolean; repeats: number; distinctOpponents: number } {
  const { n, cStar } = plan;
  const P = plan.partners.slice();
  const O = plan.opponents.slice();
  const rotation = [...plan.rotation];
  const seatings: Seating<number>[] = [];
  let missed = false;
  let repeats = 0;
  for (let r = plan.fromRound; r <= plan.toRound; r++) {
    let seating = plan.fixedRound(r);
    if (seating === undefined) {
      const { sitters, playing } = whoSits(plan.sitOrder(restart, r), rotation, cStar);
      const rank = new Map(plan.candidateOrder(restart, r).map((l, i) => [l, i]));
      const ordered = [...playing].sort((a, b) => rank.get(a)! - rank.get(b)!);
      // within the bar a repeat-free matching is hunted first (most constrained first: the fast path to zero)
      const pairs = (r <= plan.bar ? zeroRepeatMatching(ordered, n, P) : null) ?? fewestRepeatMatching(ordered, n, P);
      const tables = groupCourts(pairs, n, O).map(([[x, y], [z, w]]) => [x, z, y, w] as const);
      seating = { tables, sitters };
    }
    for (const [a, b, c, d] of seating.tables) {
      const repeated = P[a * n + c]! + P[b * n + d]!;
      repeats += repeated;
      if (repeated > 0 && r <= plan.bar) missed = true;
      for (const [x, y] of [[a, c], [b, d]] as const) meet(P, n, x, y);
      for (const [x, y] of [[a, b], [a, d], [c, b], [c, d]] as const) meet(O, n, x, y);
    }
    for (const s of seating.sitters) rotation[s] = rotation[s]! + 1;
    seatings.push(seating);
  }
  let distinctOpponents = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (O[i * n + j]! > 0) distinctOpponents++;
  return { seatings, missed, repeats, distinctOpponents };
}

/** The draw: the first attempt that meets the bar; else up to RESTARTS more, keeping the best (fewest repeat partners,
 *  then most distinct opponents). */
function drawIndices(plan: IndexPlan): Seating<number>[] {
  let best: ReturnType<typeof drawIndexRounds> | undefined;
  for (let restart = 0; restart <= RESTARTS; restart++) {
    const draw = drawIndexRounds(plan, restart);
    if (!draw.missed) return draw.seatings;
    if (best === undefined || draw.repeats < best.repeats || (draw.repeats === best.repeats && draw.distinctOpponents > best.distinctOpponents)) best = draw;
  }
  return best!.seatings;
}

/** Fresh draws are seed-free, so one schedule per (n, c*, R) serves every seed (preflight F10). Bounded. */
const FRESH_SCHEDULES = new Map<string, readonly Seating<number>[]>();
const FRESH_SCHEDULES_MAX = 512;

/** A fresh draw over indices 0..n−1, seed-free: whist while it lasts (exact case), then the fewest-repeats search. */
function freshIndexSeatings(n: number, cStar: number, rounds: number): readonly Seating<number>[] {
  const key = `${n}:${cStar}:${rounds}`;
  const kept = FRESH_SCHEDULES.get(key);
  if (kept !== undefined) return kept;
  const whist = EXACT_WHIST_SIZES.includes(n) && cStar === Math.floor(n / 4) ? whistRounds(n) : null;
  const identity = Array.from({ length: n }, (_, i) => i);
  const seatings = drawIndices({
    n,
    cStar,
    fromRound: 1,
    toRound: rounds,
    bar: noRepeatBar(n, cStar),
    partners: new Uint16Array(n * n),
    opponents: new Uint16Array(n * n),
    rotation: Array(n).fill(0) as number[],
    // the round's fixed index order (T4); a restart's is seed-free too
    sitOrder: (restart, r) => (restart === 0 ? identity.map((i) => (i + r - 1) % n) : shuffle(derivedSeed([SIT, restart, r]), identity)),
    candidateOrder: (restart, r) => (restart === 0 ? identity : shuffle(derivedSeed([SEARCH, restart, r]), identity)),
    fixedRound: (r) => {
      const table = whist?.[r - 1];
      if (table === undefined) return undefined;
      const seated = new Set(table.flat());
      return { tables: table, sitters: identity.filter((i) => !seated.has(i)) };
    },
  });
  if (FRESH_SCHEDULES.size >= FRESH_SCHEDULES_MAX) FRESH_SCHEDULES.clear();
  FRESH_SCHEDULES.set(key, seatings);
  return seatings;
}

/** Any other input: the search over sorted ids (index = position), counts from `history` among present players, rotation
 *  from `sitOuts`, the seed in every tie order. */
function seededIndexSeatings(ids: readonly EntrantId[], input: AmericanoRedrawInput): Seating<number>[] {
  const n = ids.length;
  const cStar = Math.min(input.courtCount, Math.floor(n / 4));
  const index = new Map(ids.map((id, i) => [id, i]));
  const partners = new Uint16Array(n * n);
  const opponents = new Uint16Array(n * n);
  const count = (m: Uint16Array, x: EntrantId, y: EntrantId): void => {
    const [i, j] = [index.get(x), index.get(y)];
    if (i === undefined || j === undefined) return; // a leaver: not present, so no pair to avoid (RB7-O9)
    meet(m, n, i, j);
  };
  for (const h of input.history) {
    for (const { team1, team2 } of h.matches) {
      count(partners, team1[0], team1[1]);
      count(partners, team2[0], team2[1]);
      for (const x of team1) for (const y of team2) count(opponents, x, y);
    }
  }
  const identity = Array.from({ length: n }, (_, i) => i);
  return drawIndices({
    n,
    cStar,
    fromRound: input.fromRound,
    toRound: input.toRound,
    bar: noRepeatBar(n, cStar),
    partners,
    opponents,
    rotation: ids.map((id) => input.sitOuts.get(id) ?? 0),
    sitOrder: (restart, r) => (restart === 0 ? shuffle(input.drawSeed + r, identity) : shuffle(derivedSeed([SIT, input.drawSeed, restart, r]), identity)),
    candidateOrder: (restart, r) => shuffle(derivedSeed([SEARCH, input.drawSeed, restart, r]), identity),
    fixedRound: () => undefined,
  });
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

/** Index seatings → id seatings, index i read as label[i]. */
const relabel = (seatings: readonly Seating<number>[], label: readonly EntrantId[]): Seating<EntrantId>[] =>
  seatings.map((s) => ({
    tables: s.tables.map(([a, b, c, d]) => [label[a]!, label[b]!, label[c]!, label[d]!] as const),
    sitters: s.sitters.map((i) => label[i]!),
  }));

/**
 * Draw americano rounds fromRound..toRound for the present field (W7a, RB7-A1–A12, B1–B10, O6, O8, O9). A fresh input
 * (empty history, fromRound 1, every rotation 0) is a seed-free index schedule relabelled by shuffle(drawSeed, sorted
 * ids): the exact whist tables when n ∈ EXACT_WHIST_SIZES and courtCount ≥ ⌊n/4⌋, then the fewest-repeats search. Any
 * other input runs the fewest-repeats search over sorted ids, seeded, counting from `history`; `sitOuts` are never
 * ignored. Cost is linear in the rounds drawn.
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
    const cStar = Math.min(input.courtCount, Math.floor(ids.length / 4));
    return toRounds(relabel(freshIndexSeatings(ids.length, cStar, input.toRound), shuffle(input.drawSeed, ids)), 1, []);
  }
  return toRounds(relabel(seededIndexSeatings(ids, input), ids), input.fromRound, input.history);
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
