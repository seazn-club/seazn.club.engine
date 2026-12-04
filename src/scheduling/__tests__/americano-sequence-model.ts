// W7a americano / mexicano test model (plan T5, pre-flight F15: T5 creates it, T6 imports it over drawMexicanoRound).
// Test helpers only, never product: the checkers count what the rulebook asks for from a draw's returned rounds, and
// the sequence model (TEST-STRATEGY rule 10) drives a draw function through random off-script sequences.
//
// Every expectation here is the rule's own, never the draw's:
//  - legality (RB7-A1, E4): c* = min(courtCount, ⌊n/4⌋) courts numbered 1..c*, ids am-r{r}-c{c}, n − 4c* byes, every
//    present player exactly once in the round (a match or a bye), so nobody twice and no absent player (RB7-O9);
//  - a match {team1: [x, y], team2: [z, w]} has partners x–y, z–w and opponents x–z, x–w, y–z, y–w;
//  - X-AM-12 (RB7-A5 "then most distinct opponents", ruling 310): no single-pair swap between two courts lowers the
//    round's repeated opponents, measured lexicographically: first how many of its oppositions were met before (from
//    history and the rounds before it), then the Σ of those earlier meetings;
//  - X-AM-5 (RB7-B1, B9, B10): each sitter's rotation ≤ every player's; max − min after ≤ max(before, 1); a joiner
//    starts at the present minimum (B9); a credited no-show or a game-out abandoned court counts as a sit-out (B10);
//  - RB7-E15 (mexicano, OWNER 327; design §10 call 27): a cancelled court counts as finished, credits nobody, is not a
//    sit-out, and its partnerships leave the history (never played): only the mexicano case generates "cancel" steps.
import fc from "fast-check";
import { shuffle } from "../../core/rng.ts";
import type { EntrantId } from "../../core/types.ts";
import type { AmericanoHistoryRound, AmericanoRound } from "../americano.ts";

/** A round as the checkers read it (an AmericanoRound, or history: no byes). */
interface PlayedRound {
  roundNo: number;
  matches: readonly { team1: readonly [EntrantId, EntrantId]; team2: readonly [EntrantId, EntrantId] }[];
}

const spreadOf = (m: ReadonlyMap<EntrantId, number>): number => (m.size === 0 ? 0 : Math.max(...m.values()) - Math.min(...m.values()));

export const pairKey = (x: EntrantId, y: EntrantId): string => (x < y ? `${x}|${y}` : `${y}|${x}`);

/** n player ids p01, p02, … (zero-padded so the id order is the numeric order). */
export const field = (n: number, prefix = "p"): string[] => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, "0")}`);

/** RB7-A1 legality of each round, counted here; round numbers firstRound, firstRound + 1, …. Returns the problems. */
export function legalityProblems(players: readonly EntrantId[], courtCount: number, rounds: readonly AmericanoRound[], firstRound = 1): string[] {
  const n = players.length;
  const cStar = Math.min(courtCount, Math.floor(n / 4));
  const want = [...players].sort().join(",");
  const bad: string[] = [];
  rounds.forEach((round, i) => {
    const r = firstRound + i;
    if (round.roundNo !== r) bad.push(`round ${i}: roundNo ${round.roundNo} ≠ ${r}`);
    if (round.matches.length !== cStar) bad.push(`round ${r}: ${round.matches.length} courts ≠ c* ${cStar}`);
    if (round.byes.length !== n - 4 * cStar) bad.push(`round ${r}: ${round.byes.length} byes ≠ ${n - 4 * cStar}`);
    round.matches.forEach((m, c) => {
      if (m.court !== c + 1 || m.roundNo !== r || m.id !== `am-r${r}-c${c + 1}`) bad.push(`round ${r}: court ${c} is ${m.id}/${m.court}`);
    });
    const seated = [...round.matches.flatMap((m) => [...m.team1, ...m.team2]), ...round.byes].sort().join(",");
    if (seated !== want) bad.push(`round ${r}: seats ${seated}`);
  });
  return bad;
}

/** Partnerships in `rounds` that repeat one from `history` or an earlier round (a pair's k-th partnership counts k − 1). */
export function partnerRepeats(rounds: readonly PlayedRound[], history: readonly PlayedRound[] = []): number {
  const seen = new Set<string>();
  for (const h of history) for (const m of h.matches) for (const t of [m.team1, m.team2]) seen.add(pairKey(t[0], t[1]));
  let repeats = 0;
  for (const round of rounds) {
    for (const m of round.matches) {
      for (const t of [m.team1, m.team2]) {
        const k = pairKey(t[0], t[1]);
        if (seen.has(k)) repeats++;
        seen.add(k);
      }
    }
  }
  return repeats;
}

/** Interfaces: warnings are ["partner_repeat"] exactly when the round repeats a partnership from `history` or an earlier
 *  round, else []. Counted here. */
export function warningProblems(rounds: readonly AmericanoRound[], history: readonly PlayedRound[] = []): string[] {
  const seen = new Set<string>();
  for (const h of history) for (const m of h.matches) for (const t of [m.team1, m.team2]) seen.add(pairKey(t[0], t[1]));
  const bad: string[] = [];
  for (const round of rounds) {
    const pairs = round.matches.flatMap((m) => [pairKey(m.team1[0], m.team1[1]), pairKey(m.team2[0], m.team2[1])]);
    const want = pairs.some((p) => seen.has(p)) ? ["partner_repeat"] : [];
    if (JSON.stringify(round.warnings) !== JSON.stringify(want)) bad.push(`round ${round.roundNo}: ${JSON.stringify(round.warnings)}`);
    for (const p of pairs) seen.add(p);
  }
  return bad;
}

/**
 * X-AM-12: for every round of `rounds` with ≥ 2 courts, every two courts {A1 v A2} and {B1 v B2} and both other ways to
 * split their four pairs ({A1 v B1, A2 v B2} and {A1 v B2, A2 v B1}): neither is lower in [oppositions met before, Σ of
 * earlier meetings], compared lexicographically — ruling 310's "most distinct opponents" first, the Σ only to break a
 * tie (history, then the rounds before, count). Returns the rounds and court pairs checked and the problems.
 */
export function swapProblems(rounds: readonly PlayedRound[], history: readonly PlayedRound[] = []): { rounds: number; courtPairs: number; problems: string[] } {
  const met = new Map<string, number>();
  const meet = (round: PlayedRound): void => {
    for (const { team1, team2 } of round.matches) for (const x of team1) for (const y of team2) met.set(pairKey(x, y), (met.get(pairKey(x, y)) ?? 0) + 1);
  };
  type Pair = readonly [EntrantId, EntrantId];
  type Cost = readonly [number, number]; // [oppositions met before, Σ earlier meetings]
  const cost = (a: Pair, b: Pair): Cost => {
    const meetings = a.flatMap((x) => b.map((y) => met.get(pairKey(x, y)) ?? 0));
    return [meetings.filter((v) => v > 0).length, meetings.reduce((s, v) => s + v, 0)];
  };
  const plus = (p: Cost, q: Cost): Cost => [p[0] + q[0], p[1] + q[1]];
  const lower = (p: Cost, q: Cost): boolean => p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]);
  for (const h of history) meet(h);
  let roundsChecked = 0;
  let courtPairs = 0;
  const problems: string[] = [];
  for (const round of rounds) {
    if (round.matches.length >= 2) {
      roundsChecked++;
      for (let i = 0; i < round.matches.length; i++) {
        for (let j = i + 1; j < round.matches.length; j++) {
          const [A, B] = [round.matches[i]!, round.matches[j]!];
          const now = plus(cost(A.team1, A.team2), cost(B.team1, B.team2));
          for (const other of [plus(cost(A.team1, B.team1), cost(A.team2, B.team2)), plus(cost(A.team1, B.team2), cost(A.team2, B.team1))]) {
            if (lower(other, now)) problems.push(`round ${round.roundNo} courts ${i + 1},${j + 1}: [repeated, Σ O] ${now.join(",")} → ${other.join(",")} by a swap`);
          }
          courtPairs++;
        }
      }
    }
    meet(round);
  }
  return { rounds: roundsChecked, courtPairs, problems };
}

/**
 * X-AM-3's bar, derived from the rulebook (never read from americano.ts). RB7-A5a (ruling 325): zero repeat partners for
 * every R ≤ min(⌊n(n−1)/(4c)⌋, n − 1). A round seats c* = min(c, ⌊n/4⌋) courts of 2 partnerships, so R repeat-free
 * rounds need 2c*·R ≤ n(n−1)/2 distinct pairs: R ≤ ⌊n(n−1)/(4c*)⌋; ruling 325 caps it at n − 1. The row writes c*
 * (plan's call, T1 ruling): for c ≤ ⌊n/4⌋, c* = c and the two bars are equal; for c > ⌊n/4⌋ the extra courts seat
 * nobody and c* < c, so the c* bar is ≥ ruling 325's: at least the signed promise.
 */
export function noRepeatBar(n: number, courtCount: number): number {
  const cStar = Math.min(courtCount, Math.floor(n / 4));
  return Math.min(Math.floor((n * (n - 1)) / (4 * cStar)), n - 1);
}

/** The 11 exact sizes of design §5.2 / RB7-A10, written out (not read from americano-whist.ts). */
export const EXACT_SIZES: readonly number[] = [4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24];

/** X-AM-3's cells for field size n: courts 1…⌊n/4⌋, minus the exact case (n exact and c = ⌊n/4⌋, RB7-A10). */
export const nonExactCourts = (n: number): number[] =>
  Array.from({ length: Math.floor(n / 4) }, (_, i) => i + 1).filter((c) => !(EXACT_SIZES.includes(n) && c === Math.floor(n / 4)));

/** The near-full cells: not exact, n ≡ 0 or 1 (mod 4), c = ⌊n/4⌋ (plan T5: the densest; n ∈ {25, 28, 29, 32}). */
export const isNearFull = (n: number, c: number): boolean => !EXACT_SIZES.includes(n) && n % 4 <= 1 && c === Math.floor(n / 4);

/**
 * A fresh draw mapped back to player indices (Interfaces: index i is shuffle(drawSeed, sorted ids)[i]): each round as
 * its courts' [team1, team2] index pairs and its sorted bye indices. Two seeds' draws are the same index schedule
 * exactly when these deep-equal.
 */
export function indexSchedule(rounds: readonly AmericanoRound[], players: readonly EntrantId[], drawSeed: number): { courts: number[][][]; byes: number[] }[] {
  const at = new Map(shuffle(drawSeed, [...players].sort()).map((id, i): [EntrantId, number] => [id, i]));
  return rounds.map((r) => ({
    courts: r.matches.map((m) => [m.team1.map((p) => at.get(p)!), m.team2.map((p) => at.get(p)!)]),
    byes: r.byes.map((p) => at.get(p)!).sort((a, b) => a - b),
  }));
}

/** RB7-B1 after every round, all players present throughout from 0 byes: max − min ≤ 1. Returns the problems. */
export function evenByeProblems(players: readonly EntrantId[], rounds: readonly AmericanoRound[]): string[] {
  const byes = new Map(players.map((p): [EntrantId, number] => [p, 0]));
  const bad: string[] = [];
  for (const r of rounds) {
    for (const p of r.byes) byes.set(p, byes.get(p)! + 1);
    if (spreadOf(byes) > 1) bad.push(`round ${r.roundNo}: bye spread ${spreadOf(byes)}`);
  }
  return bad;
}

/** A fresh draw call (generateAmericano's shape). */
export type FreshDraw = (players: readonly EntrantId[], config: { courtCount: number; rounds: number; drawSeed: number }) => AmericanoRound[];

/**
 * X-AM-3 for one cell (n, c), drawSeed 1: at R = T (the bar) T legal rounds, zero repeat partners, so 2c*·T distinct
 * pairs, no warning; at R = n, n legal rounds, the first T repeat-free, B1 after every round, warnings exact. Returns the
 * problems, the repeats at R = n (for the reference agent) and seed 1's index schedule at R = T.
 */
export function barCell(draw: FreshDraw, n: number, c: number): { problems: string[]; repeatsAtN: number; rounds: number; schedule: string } {
  const players = field(n);
  const T = noRepeatBar(n, c);
  const cStar = Math.min(c, Math.floor(n / 4));
  const problems: string[] = [];
  const atT = draw(players, { courtCount: c, rounds: T, drawSeed: 1 });
  const atN = draw(players, { courtCount: c, rounds: n, drawSeed: 1 });
  const distinct = new Set(atT.flatMap((r) => r.matches.flatMap((m) => [pairKey(...m.team1), pairKey(...m.team2)])));
  if (atT.length !== T) problems.push(`R=T=${T}: ${atT.length} rounds`);
  if (atN.length !== n) problems.push(`R=n: ${atN.length} rounds`);
  if (partnerRepeats(atT) !== 0) problems.push(`R=T=${T}: ${partnerRepeats(atT)} repeat partners`);
  if (distinct.size !== 2 * cStar * T) problems.push(`R=T=${T}: ${distinct.size} distinct pairs ≠ 2c*·T = ${2 * cStar * T}`);
  if (partnerRepeats(atN.slice(0, T)) !== 0) problems.push(`R=n: ${partnerRepeats(atN.slice(0, T))} repeats in the first T=${T} rounds`);
  problems.push(...legalityProblems(players, c, atT), ...legalityProblems(players, c, atN), ...warningProblems(atT), ...warningProblems(atN), ...evenByeProblems(players, atN));
  return { problems: problems.map((p) => `n=${n} c=${c}: ${p}`), repeatsAtN: partnerRepeats(atN), rounds: T + n, schedule: JSON.stringify(indexSchedule(atT, players, 1)) };
}

/** X-AM-3 seed set for one cell: each seed's draw at R = T repeats no partner and, mapped back, IS `schedule` (seed 1's). */
export function seedSetProblems(draw: FreshDraw, n: number, c: number, seeds: readonly number[], schedule: string): string[] {
  const players = field(n);
  const T = noRepeatBar(n, c);
  const problems: string[] = [];
  for (const drawSeed of seeds) {
    const rounds = draw(players, { courtCount: c, rounds: T, drawSeed });
    if (partnerRepeats(rounds) !== 0) problems.push(`n=${n} c=${c} seed ${drawSeed}: ${partnerRepeats(rounds)} repeats`);
    if (JSON.stringify(indexSchedule(rounds, players, drawSeed)) !== schedule) problems.push(`n=${n} c=${c} seed ${drawSeed}: another index schedule`);
  }
  return problems;
}

// ── The sequence model (TEST-STRATEGY rule 10; plan T5 X-AM-5 / X-AM-7, T6 over mexicano) ───────────────────────────

/** What a draw function sees: the present field and the counts the app keeps (design §5.7: counts are the app's). */
export interface SequenceState {
  readonly players: readonly EntrantId[]; // present now, in join order
  readonly rotation: ReadonlyMap<EntrantId, number>; // per present player: byes + credited sit-outs + joiner baseline
  readonly history: readonly AmericanoHistoryRound[]; // the rounds that count
  readonly left: ReadonlySet<EntrantId>; // players who have left
  readonly roundNo: number; // the next round to draw
  readonly courtCount: number;
  readonly drawSeed: number;
}

/** Draws round `state.roundNo` for the present field. */
export type DrawNextRound = (state: SequenceState) => AmericanoRound;

export type SequenceStep =
  | { kind: "join" } // a late joiner, rotation at the present minimum (RB7-B9)
  | { kind: "leave"; pick: number } // an early leaver (RB7-O8), only while more than 4 are present (RB7-E13 is the app's)
  | { kind: "no_show"; pick: number } // a credited no-show: rotation + 1 (RB7-B10)
  | { kind: "abandon" } // the last round abandoned (game-out): out of history, each of its present players credited (B10)
  | { kind: "draw" }; // draw the next round and play it

/** Mexicano only (RB7-E15): one court of the last round cancelled — out of history, nobody credited, not a sit-out. */
export interface CancelStep {
  kind: "cancel";
  pick: number;
}

export interface SequenceCase {
  players: number;
  courtCount: number;
  drawSeed: number;
  steps: (SequenceStep | CancelStep)[];
}

/** 4–12 players, 1–3 courts, 1–12 steps (draws weighted up so sequences reach later rounds); `cancel` adds RB7-E15's step. */
const caseArb = (cancel: boolean): fc.Arbitrary<SequenceCase> =>
  fc.record({
    players: fc.integer({ min: 4, max: 12 }),
    courtCount: fc.integer({ min: 1, max: 3 }),
    drawSeed: fc.integer({ min: 0, max: 2 ** 31 - 1 }),
    steps: fc.array(
      fc.oneof(
        { arbitrary: fc.constant<SequenceStep | CancelStep>({ kind: "draw" }), weight: 4 },
        { arbitrary: fc.constant<SequenceStep | CancelStep>({ kind: "join" }), weight: 1 },
        { arbitrary: fc.nat(31).map((pick): SequenceStep | CancelStep => ({ kind: "leave", pick })), weight: 1 },
        { arbitrary: fc.nat(31).map((pick): SequenceStep | CancelStep => ({ kind: "no_show", pick })), weight: 1 },
        { arbitrary: fc.constant<SequenceStep | CancelStep>({ kind: "abandon" }), weight: 1 },
        ...(cancel ? [{ arbitrary: fc.nat(31).map((pick): SequenceStep | CancelStep => ({ kind: "cancel", pick })), weight: 1 }] : []),
      ),
      { minLength: 1, maxLength: 12 },
    ),
  });

/** The americano sequences: joins, leaves, credited no-shows, abandoned rounds, draws. */
export const sequenceCaseArb: fc.Arbitrary<SequenceCase> = caseArb(false);

/** The mexicano sequences: the americano steps plus a cancelled court (RB7-E15). */
export const mexicanoSequenceCaseArb: fc.Arbitrary<SequenceCase> = caseArb(true);

export interface SequenceReport {
  steps: number; // steps applied and checked
  byKind: Record<SequenceStep["kind"] | CancelStep["kind"], number>; // steps that changed the state, per kind
  problems: string[];
}

/**
 * Runs the case through `drawNext`. After EVERY step the next round is drawn and checked: legal (so nobody twice), no
 * leaver named, each sitter's rotation ≤ every player's, max − min after ≤ max(before, 1), and a second call deep-equals
 * the first. A "draw" step then plays that round: it joins the history and its sitters' rotation goes up by one.
 */
export function runSequence(c: SequenceCase, drawNext: DrawNextRound): SequenceReport {
  let players = field(c.players);
  const rotation = new Map(players.map((p): [EntrantId, number] => [p, 0]));
  const history: AmericanoHistoryRound[] = [];
  const left = new Set<EntrantId>();
  let roundNo = 1;
  let joined = 0;
  const byKind: SequenceReport["byKind"] = { join: 0, leave: 0, no_show: 0, abandon: 0, draw: 0, cancel: 0 };
  const problems: string[] = [];
  let steps = 0;
  for (const step of c.steps) {
    if (step.kind === "join" && players.length < 32) {
      const id = `j${String(++joined).padStart(2, "0")}`;
      rotation.set(id, players.length === 0 ? 0 : Math.min(...players.map((p) => rotation.get(p)!))); // RB7-B9
      players = [...players, id];
      byKind.join++;
    } else if (step.kind === "leave" && players.length > 4) {
      const gone = players[step.pick % players.length]!;
      players = players.filter((p) => p !== gone);
      rotation.delete(gone);
      left.add(gone);
      byKind.leave++;
    } else if (step.kind === "no_show") {
      const p = players[step.pick % players.length]!;
      rotation.set(p, rotation.get(p)! + 1); // RB7-B10: counts as a sit-out
      byKind.no_show++;
    } else if (step.kind === "abandon" && history.length > 0) {
      const last = history.pop()!;
      for (const m of last.matches) for (const p of [...m.team1, ...m.team2]) if (rotation.has(p)) rotation.set(p, rotation.get(p)! + 1);
      byKind.abandon++;
    } else if (step.kind === "cancel" && history.length > 0 && history[history.length - 1]!.matches.length > 0) {
      // RB7-E15: the court counts as finished; nobody credited, no sit-out, its partnerships out of history (call 27)
      const last = history[history.length - 1]!;
      const gone = step.pick % last.matches.length;
      history[history.length - 1] = { roundNo: last.roundNo, matches: last.matches.filter((_, i) => i !== gone) };
      byKind.cancel++;
    }
    const state: SequenceState = { players, rotation: new Map(rotation), history: [...history], left: new Set(left), roundNo, courtCount: c.courtCount, drawSeed: c.drawSeed };
    const round = drawNext(state);
    const where = `step ${steps + 1} (${step.kind}), round ${roundNo}`;
    for (const p of legalityProblems(players, c.courtCount, [round], roundNo)) problems.push(`${where}: ${p}`);
    const named = [...round.matches.flatMap((m) => [...m.team1, ...m.team2]), ...round.byes];
    for (const p of named) if (left.has(p)) problems.push(`${where}: leaver ${p} named`);
    const playing = round.matches.flatMap((m) => [...m.team1, ...m.team2]);
    if (round.byes.length > 0 && playing.length > 0) {
      const sitMax = Math.max(...round.byes.map((p) => rotation.get(p) ?? Number.NaN));
      const playMin = Math.min(...playing.map((p) => rotation.get(p) ?? Number.NaN));
      if (!(sitMax <= playMin)) problems.push(`${where}: a sitter on ${sitMax} while a player is on ${playMin}`);
    }
    const before = spreadOf(rotation);
    const after = new Map(rotation);
    for (const p of round.byes) if (after.has(p)) after.set(p, after.get(p)! + 1);
    if (spreadOf(after) > Math.max(before, 1)) problems.push(`${where}: spread ${before} → ${spreadOf(after)}`);
    if (JSON.stringify(drawNext(state)) !== JSON.stringify(round)) problems.push(`${where}: a second call differs`);
    if (step.kind === "draw") {
      history.push({ roundNo, matches: round.matches.map((m) => ({ team1: m.team1, team2: m.team2 })) });
      for (const p of round.byes) rotation.set(p, rotation.get(p)! + 1);
      roundNo++;
      byKind.draw++;
    }
    steps++;
  }
  return { steps, byKind, problems };
}
