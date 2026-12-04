// W7a (pre-flight F15) — the per-sport americano/mexicano match scripts: T7's points-table tests
// (americano-points-w7.test.ts) and T8's Time tests play these, so the two never hold diverging copies. A test helper,
// not product: excluded from Stryker (stryker.groups.mjs STRYKER_EXCLUDED, controller ruling at W7a T5) and imported by
// no product file.
//
// Every expected `points` is the script's own arithmetic, written beside it from the sport's rule (rulebook RB7-S2:
// badminton rally points, table tennis points, tennis GAMES, carrom points, generic the score), summed across every
// game or set the script plays (RB7-S4) — never read back from a fold.
import { foldMatch, type EventEnvelope, type FoldOptions } from "../core/events.ts";
import type { AnySportModule, ModuleEvent } from "../sport/module.ts";
import { lineupFromCatalog, makeEnvelope } from "../testkit/helpers.ts";

/** The two entrants every script plays: home and away. */
export const AM_HOME = "am-home";
export const AM_AWAY = "am-away";

type Side = "home" | "away";
const idOf = (side: Side): string => (side === "home" ? AM_HOME : AM_AWAY);

export interface AmericanoScript {
  readonly name: string;
  /** What the stage's rules (or the generic division's variant) write over the module's schema defaults; `{}` is the
   *  module's declared default cfg, the cfg with no variant. The cfg played is `configSchema.parse(rules)`. */
  readonly rules: Readonly<Record<string, unknown>>;
  /** The ledger, in order, from `core.start`. */
  readonly events: readonly ModuleEvent[];
  /** Each side's points in the sport's unit, summed by hand from the script. */
  readonly points: { readonly home: number; readonly away: number };
  /** Whether the script plays the match to its end under `rules`. */
  readonly decided: boolean;
}

const START: ModuleEvent = { type: "core.start", payload: {} };

/** `n` copies of one event. */
const times = (n: number, ev: ModuleEvent): ModuleEvent[] => Array.from({ length: n }, () => ev);

/** Who wins each unit of a set, game or tie-break won `h`–`a`, in order: alternating while both are short of the lower
 *  score (so neither side can close it early: a deuce of 12–10 is reached level at 10–10), then the winner's rest. */
function race(h: number, a: number): Side[] {
  const out: Side[] = [];
  for (let i = 0; i < Math.min(h, a); i++) out.push("home", "away");
  return [...out, ...Array.from({ length: Math.abs(h - a) }, (): Side => (h > a ? "home" : "away"))];
}

/** A set-based sport's games, rally by rally (`<sport>.rally {wonBy}`). */
function rallies(sport: string, games: readonly (readonly [number, number])[]): ModuleEvent[] {
  return games.flatMap(([h, a]) => race(h, a).map((side) => ({ type: `${sport}.rally`, payload: { wonBy: idOf(side) } })));
}

const tennisPoint = (side: Side): ModuleEvent => ({ type: "tennis.point", payload: { by: idOf(side) } });

/** Tennis games, each four straight points to its winner, alternating while level, then the winner's rest. */
const tennisGames = (h: number, a: number): ModuleEvent[] => race(h, a).flatMap((side) => times(4, tennisPoint(side)));

/** A tennis set won `h`–`a` in games; a 7–6 set reaches 6–6 and then plays its tie-break `tb`, point by point. */
function tennisSet(h: number, a: number, tb?: readonly [number, number]): ModuleEvent[] {
  return tb === undefined ? tennisGames(h, a) : [...tennisGames(6, 6), ...race(tb[0], tb[1]).map(tennisPoint)];
}

/** Carrom boards (`carrom.board.summary`): the board winner and the opponent's coins left (its points, one a coin;
 *  no queen covered). */
function boards(list: readonly (readonly [Side, number])[]): ModuleEvent[] {
  return list.map(([side, coins]) => ({ type: "carrom.board.summary", payload: { winner: idOf(side), opponentCoinsLeft: coins, queenTo: null } }));
}

const BEST_OF_ONE = { bestOf: 1 } as const;
/** Tennis's declared `doubles-noad-mtb10` variant, as the division writes it (tennis.ts). */
const MTB10 = { game: { noAd: true }, finalSet: { matchTiebreakTo: 10 } } as const;

/** The scripts, keyed by sport, each sport's defaults first. */
export const AMERICANO_SCRIPTS: Readonly<Record<string, readonly AmericanoScript[]>> = {
  // BWF: best of 3 games to 21 (the module default). Points are rally points.
  badminton: [
    { name: "defaults (best of 3 to 21): 21–15, 18–21, 21–10", rules: {}, events: [START, ...rallies("badminton", [[21, 15], [18, 21], [21, 10]])], points: { home: 21 + 18 + 21, away: 15 + 21 + 10 }, decided: true },
    { name: "stage bestOf 1: 21–15", rules: BEST_OF_ONE, events: [START, ...rallies("badminton", [[21, 15]])], points: { home: 21, away: 15 }, decided: true },
    // The stage's set length: a best-of-1 game IS the deciding game, played to `finalSetTo`, so a stage shortening it to 11
    // writes both keys (setTo alone would leave the one game at 21).
    { name: "stage bestOf 1, setTo/finalSetTo 11: 11–7", rules: { bestOf: 1, setTo: 11, finalSetTo: 11 }, events: [START, ...rallies("badminton", [[11, 7]])], points: { home: 11, away: 7 }, decided: true },
    { name: "stage bestOf 1: 21–19 by rallies", rules: BEST_OF_ONE, events: [START, ...rallies("badminton", [[21, 19]])], points: { home: 21, away: 19 }, decided: true },
    { name: "stage bestOf 1: 21–19 by one game.summary (RB7-S8)", rules: BEST_OF_ONE, events: [START, { type: "badminton.game.summary", payload: { home: 21, away: 19 } }], points: { home: 21, away: 19 }, decided: true },
  ],
  // ITTF: best of 5 games to 11 (the module default). Points.
  tabletennis: [
    { name: "defaults (best of 5 to 11): 11–7, 9–11, 11–5, 11–8", rules: {}, events: [START, ...rallies("tabletennis", [[11, 7], [9, 11], [11, 5], [11, 8]])], points: { home: 11 + 9 + 11 + 11, away: 7 + 11 + 5 + 8 }, decided: true },
    { name: "stage bestOf 1: 11–7", rules: BEST_OF_ONE, events: [START, ...rallies("tabletennis", [[11, 7]])], points: { home: 11, away: 7 }, decided: true },
  ],
  // ITF: best of 3 tie-break sets (the module default). GAMES won across sets; a 7–6 set's tie-break is its 13th game,
  // counted once, and its points are not games.
  tennis: [
    { name: "defaults (best of 3, TB7 at 6–6): 6–4, 3–6, 7–6 (7–5)", rules: {}, events: [START, ...tennisSet(6, 4), ...tennisSet(3, 6), ...tennisSet(7, 6, [7, 5])], points: { home: 6 + 3 + 7, away: 4 + 6 + 6 }, decided: true },
    { name: "stage bestOf 1: 6–4", rules: BEST_OF_ONE, events: [START, ...tennisSet(6, 4)], points: { home: 6, away: 4 }, decided: true },
    {
      name: "stage bestOf 1 and set to 4 games: 4–2",
      rules: { bestOf: 1, set: { gamesTo: 4, winBy: 2, tiebreakAt: 4, tiebreakTo: 5, tiebreakWinBy: 1 } },
      events: [START, ...tennisSet(4, 2)],
      points: { home: 4, away: 2 },
      decided: true,
    },
    // Design §10 call 31: a match tie-break (doubles-noad-mtb10: no-ad games, a 10-point match tie-break as the deciding
    // set) is ONE game to its winner, as on the table (TN-TB-2); its points are not games. In play it is no game yet.
    { name: "doubles-noad-mtb10: 6–4, 4–6, MTB 10–8", rules: MTB10, events: [START, ...tennisSet(6, 4), ...tennisSet(4, 6), ...race(10, 8).map(tennisPoint)], points: { home: 6 + 4 + 1, away: 4 + 6 + 0 }, decided: true },
    { name: "doubles-noad-mtb10: 6–4, 4–6, MTB 5–3 (in play)", rules: MTB10, events: [START, ...tennisSet(6, 4), ...tennisSet(4, 6), ...race(5, 3).map(tennisPoint)], points: { home: 6 + 4, away: 4 + 6 }, decided: false },
    // Review Focus 3: Time mid tie-break — 6–6 in games, the tie-break at 3–2. Games are level: 6 and 6.
    { name: "defaults: 6–6, tie-break 3–2 (in play)", rules: {}, events: [START, ...tennisGames(6, 6), ...race(3, 2).map(tennisPoint)], points: { home: 6, away: 6 }, decided: false },
  ],
  // ICF: best of 3 games to 25 (the module default). Points: each board banks the opponent's coins left.
  carrom: [
    {
      name: "defaults (best of 3 to 25): 25–13, 5–27, 27–0",
      rules: {},
      events: [START, ...boards([["home", 9], ["away", 9], ["home", 9], ["away", 4], ["home", 7]]), ...boards([["away", 9], ["away", 9], ["home", 5], ["away", 9]]), ...boards([["home", 9], ["home", 9], ["home", 9]])],
      points: { home: (9 + 9 + 7) + 5 + (9 + 9 + 9), away: (9 + 4) + (9 + 9 + 9) + 0 },
      decided: true,
    },
    { name: "stage bestOf 1: 25–13", rules: BEST_OF_ONE, events: [START, ...boards([["home", 9], ["away", 9], ["home", 9], ["away", 4], ["home", 7]])], points: { home: 9 + 9 + 7, away: 9 + 4 }, decided: true },
    // The stage's gameTo moves the game's END, not the sum: the same four boards close the game at 22 and leave it open at
    // 25. (22, not lower: the schema refuses a gameTo below the queen cap, 22 by default, unless the stage lowers both.)
    { name: "stage bestOf 1, gameTo 22: 22–4", rules: { bestOf: 1, gameTo: 22 }, events: [START, ...boards([["home", 9], ["away", 4], ["home", 9], ["home", 4]])], points: { home: 9 + 9 + 4, away: 4 }, decided: true },
    { name: "stage bestOf 1 (to 25): the same boards, 22–4 in play", rules: BEST_OF_ONE, events: [START, ...boards([["home", 9], ["away", 4], ["home", 9], ["home", 4]])], points: { home: 9 + 9 + 4, away: 4 }, decided: false },
  ],
  // Generic `score` (the only generic cfg with a points unit, RB7-S5): one score, no bestOf key.
  generic: [
    { name: "score: tally 9–4", rules: { resultMode: "score", allowDraws: true }, events: [START, { type: "generic.score", payload: { by: AM_HOME, points: 5 } }, { type: "generic.score", payload: { by: AM_AWAY, points: 4 } }, { type: "generic.score", payload: { by: AM_HOME, points: 4 } }], points: { home: 5 + 4, away: 4 }, decided: false },
    { name: "score: generic.result 21–18", rules: { resultMode: "score", allowDraws: true }, events: [START, { type: "generic.result", payload: { p1Score: 21, p2Score: 18 } }], points: { home: 21, away: 18 }, decided: true },
    // A result card with its own score is the result, whatever the tally read (the card is what the scorer signed).
    { name: "score: tally 9–4, then generic.result 21–18", rules: { resultMode: "score", allowDraws: true }, events: [START, { type: "generic.score", payload: { by: AM_HOME, points: 9 } }, { type: "generic.score", payload: { by: AM_AWAY, points: 4 } }, { type: "generic.result", payload: { p1Score: 21, p2Score: 18 } }], points: { home: 21, away: 18 }, decided: true },
  ],
};

/** A ledger from `core.start` and each side's points in the sport's unit, summed by hand from it (RB7-S2). */
export interface TimePlay {
  readonly events: readonly ModuleEvent[];
  readonly points: { readonly home: number; readonly away: number };
}

/** W7a T8 (X-AM-11) — the plays a Time is called on, per sport, every one UNDECIDED under `rules` unless it says so. */
export interface TimeScripts {
  /** The cfg's rules with no stage rule: the module's declared default (generic: its `score` variant). The Time tests add
   *  `timed: true` (designer's call I7). */
  readonly rules: Readonly<Record<string, unknown>>;
  /** Play to the level score design §12's row "Timed, Time at 15–15" names for the sport (RB7-T3). */
  readonly level: TimePlay;
  /** Play to a score the HOME pair leads (RB7-T2). */
  readonly lead: TimePlay;
  /** RB7-T7: the stage rule under which `target.events` reaches the match's target and DECIDES it (bestOf 1; generic: the
   *  result card, its one end). */
  readonly target: TimePlay & { readonly rules: Readonly<Record<string, unknown>> };
  /** RB7-T7: the same play under `rules` (the defaults: best of 3 or 5) only ends the first game or set, so the match is live
   *  at 0–0 in the next one (generic: the same score as a running tally, which has no target). */
  readonly firstGame: TimePlay;
}

/** Per sport (RB7-S2's five), the plays a Time is called on. */
export const TIME_SCRIPTS: Readonly<Record<string, TimeScripts>> = {
  // 15–15 in game 1 of a best of 3 to 21; 21–15 closes game 1 only, and decides a best of 1.
  badminton: {
    rules: {},
    level: { events: [START, ...rallies("badminton", [[15, 15]])], points: { home: 15, away: 15 } },
    lead: { events: [START, ...rallies("badminton", [[10, 7]])], points: { home: 10, away: 7 } },
    target: { rules: BEST_OF_ONE, events: [START, ...rallies("badminton", [[21, 15]])], points: { home: 21, away: 15 } },
    firstGame: { events: [START, ...rallies("badminton", [[21, 15]])], points: { home: 21, away: 15 } },
  },
  // 5–5 in game 1 of a best of 5 to 11; 11–7 closes game 1 only, and decides a best of 1.
  tabletennis: {
    rules: {},
    level: { events: [START, ...rallies("tabletennis", [[5, 5]])], points: { home: 5, away: 5 } },
    lead: { events: [START, ...rallies("tabletennis", [[7, 4]])], points: { home: 7, away: 4 } },
    target: { rules: BEST_OF_ONE, events: [START, ...rallies("tabletennis", [[11, 7]])], points: { home: 11, away: 7 } },
    firstGame: { events: [START, ...rallies("tabletennis", [[11, 7]])], points: { home: 11, away: 7 } },
  },
  // GAMES: 3–3 in set 1 of a best of 3; 6–4 closes set 1 only, and decides a best of 1.
  tennis: {
    rules: {},
    level: { events: [START, ...tennisGames(3, 3)], points: { home: 3, away: 3 } },
    lead: { events: [START, ...tennisGames(4, 2)], points: { home: 4, away: 2 } },
    target: { rules: BEST_OF_ONE, events: [START, ...tennisSet(6, 4)], points: { home: 6, away: 4 } },
    firstGame: { events: [START, ...tennisSet(6, 4)], points: { home: 6, away: 4 } },
  },
  // Points (the opponent's coins left on each board won): 7–7 in game 1 of a best of 3 to 25; 25–13 closes game 1 only.
  carrom: {
    rules: {},
    level: { events: [START, ...boards([["home", 7], ["away", 7]])], points: { home: 7, away: 7 } },
    lead: { events: [START, ...boards([["home", 9], ["away", 4]])], points: { home: 9, away: 4 } },
    target: { rules: BEST_OF_ONE, events: [START, ...boards([["home", 9], ["away", 9], ["home", 9], ["away", 4], ["home", 7]])], points: { home: 9 + 9 + 7, away: 9 + 4 } },
    firstGame: { events: [START, ...boards([["home", 9], ["away", 9], ["home", 9], ["away", 4], ["home", 7]])], points: { home: 9 + 9 + 7, away: 9 + 4 } },
  },
  // Generic `score`: 4–4 on the tally. Its one end is the result card (21–18 decides); the same 21–18 as a running tally has
  // no target, so the match is live.
  generic: {
    rules: { resultMode: "score", allowDraws: true },
    level: { events: [START, { type: "generic.score", payload: { by: AM_HOME, points: 4 } }, { type: "generic.score", payload: { by: AM_AWAY, points: 4 } }], points: { home: 4, away: 4 } },
    lead: { events: [START, { type: "generic.score", payload: { by: AM_HOME, points: 9 } }, { type: "generic.score", payload: { by: AM_AWAY, points: 4 } }], points: { home: 9, away: 4 } },
    target: { rules: { resultMode: "score", allowDraws: true }, events: [START, { type: "generic.result", payload: { p1Score: 21, p2Score: 18 } }], points: { home: 21, away: 18 } },
    firstGame: { events: [START, { type: "generic.score", payload: { by: AM_HOME, points: 21 } }, { type: "generic.score", payload: { by: AM_AWAY, points: 18 } }], points: { home: 21, away: 18 } },
  },
};

/** The Time scripts of one sport; throws for a sport with none. */
export function timeScriptsOf(sport: string): TimeScripts {
  const scripts = TIME_SCRIPTS[sport];
  if (scripts === undefined) throw new Error(`no Time script for ${sport}`);
  return scripts;
}

/** `events` with the two entrants swapped wherever a payload names one: the same play, the other pair ahead. */
export function mirrored(events: readonly ModuleEvent[]): ModuleEvent[] {
  const swap: Record<string, string> = { [AM_HOME]: AM_AWAY, [AM_AWAY]: AM_HOME };
  return events.map((ev) => ({ ...ev, payload: JSON.parse(JSON.stringify(ev.payload), (_k, v: unknown) => (typeof v === "string" && v in swap ? swap[v] : v)) as unknown }));
}

/** The scripts of one sport; throws for a sport with none. */
export function americanoScriptsOf(sport: string): readonly AmericanoScript[] {
  const scripts = AMERICANO_SCRIPTS[sport];
  if (scripts === undefined) throw new Error(`no americano script for ${sport}`);
  return scripts;
}

/** `events` as ledger envelopes, seq from 1 (ids `e-1`, `e-2`, … as `makeEnvelope` writes them). */
export function americanoLedger(events: readonly ModuleEvent[]): EventEnvelope[] {
  return events.map((ev, i) => makeEnvelope(i + 1, ev));
}

/** The cfg a script plays: the module's schema over the script's rules. */
export function americanoCfgOf(module: AnySportModule, script: Pick<AmericanoScript, "rules">): unknown {
  return module.configSchema.parse(script.rules);
}

/** Folds `ledger` for `module` under `cfg`, between the two script entrants, through the real kernel fold. */
export function foldAmericano(module: AnySportModule, cfg: unknown, ledger: readonly EventEnvelope[], opts?: FoldOptions): unknown {
  const lineups = { home: lineupFromCatalog(module.positions, AM_HOME), away: lineupFromCatalog(module.positions, AM_AWAY) };
  return foldMatch(module, cfg, lineups, ledger, opts);
}
