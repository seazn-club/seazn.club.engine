// IH-SU-1 - matches scored before the rule of goal-ends-penalty.test.ts existed. Before engine 13.0.0 a goal never ended a double minor and did end
// a minor at equal strength, on a penalty shot and out of a coincidental pair. A scorer who saw a penalty still in the box ended it by hand. Under
// the rule a goal may have ended that penalty already, so the hand-made release finds nothing.
//
// Two folds, two answers. REPLAY (no `strictFromSeq`) opens every match that was accepted when it was scored: such a release does nothing. The
// WRITE PATH (`strictFromSeq` on the release) refuses it, as it always refused a release of nothing.
//
// The box and the strength of an old match may read differently in the middle of play. The score, the result, the table and the penalty minutes do
// not. Expected values are worked out by hand from the ledger and IIHF Rule 16.2 / Appendix IV Table 14 (2024/25). Times are seconds of P1 unless
// a row says otherwise; H is home, A is away. Ice hockey only: no goal ends a card in field hockey (src/sports/hockey/goal-ends-nothing.test.ts).
import { describe, expect, it } from "vitest";
import { EngineError } from "../../core/errors.ts";
import { foldMatch, type EventEnvelope } from "../../core/events.ts";
import type { LineupPair } from "../../core/types.ts";
import { aggregatePlayerStats } from "../../stats/stats.ts";
import { defaultLineupPair, makeEnvelope } from "../../testkit/helpers.ts";
import type { PeriodCfg, PeriodState } from "../period/kernel.ts";
import { icehockey } from "./icehockey.ts";

const lineups: LineupPair = defaultLineupPair(icehockey.positions);
type Team = "H" | "A";
const ID: Record<Team, string> = { H: lineups.home.entrantId, A: lineups.away.entrantId };
const TEAM = { home: "H", away: "A" } as const;

type Clock = number | readonly [period: string, elapsed: number];
const time = (t: Clock) => (typeof t === "number" ? { period: "P1", elapsed: t } : { period: t[0], elapsed: t[1] });
const stamp = (t: Clock | null) => (t === null ? {} : { at: time(t) });

type Spec = [type: string, payload?: unknown, voids?: string];
const stream = (specs: readonly Spec[]): EventEnvelope[] =>
  specs.map(([type, payload, voids], i) => makeEnvelope(i, { type, payload: payload ?? {} }, voids));
const DEFAULT: PeriodCfg = icehockey.configSchema.parse({});
/** A stored match read back: nothing is new, so nothing is judged as a write. */
const replay = (specs: readonly Spec[], cfg: PeriodCfg = DEFAULT): PeriodState => foldMatch(icehockey, cfg, lineups, stream(specs));
/** The last event arrives on the write path, on top of a stored match. */
const write = (specs: readonly Spec[], cfg: PeriodCfg = DEFAULT): PeriodState =>
  foldMatch(icehockey, cfg, lineups, stream(specs), { strictFromSeq: specs.length - 1 });

const start: Spec = ["core.start"];
const advance = (to: string): Spec => ["icehockey.period.advance", { to }];
const card = (team: Team, cls: string, t: Clock | null, extra: Record<string, unknown> = {}): Spec => [
  "icehockey.suspension.start",
  { by: ID[team], class: cls, ...stamp(t), ...extra },
];
const goal = (team: Team, t: Clock | null, extra: Record<string, unknown> = {}): Spec => ["icehockey.goal", { by: ID[team], ...stamp(t), ...extra }];
const release = (team: Team, t: Clock | null, which: { class?: string; person?: string } = {}): Spec => [
  "icehockey.suspension.end",
  { by: ID[team], ...which, ...stamp(t) },
];
/** Something timed that is no goal and no penalty: a penalty shot awarded. */
const timedEvent = (t: Clock): Spec => ["icehockey.set_piece", { by: ID.H, kind: "ps", ...stamp(t) }];

const boxOf = (state: PeriodState) => state.suspensions.map((s) => [TEAM[s.side], s.classKey, s.startedAt?.elapsed ?? null]);
const REFUSED = "no matching running suspension to release";
/** The message of the EngineError a fold throws, or null when it folds. */
function refusalOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof EngineError) return `${error.code}: ${error.message}`;
    throw error;
  }
}

/** A stored match that ends with the release its scorer made by hand. */
interface OldMatch {
  name: string;
  events: readonly Spec[];
  /** The box once the match is open again. */
  box: readonly (readonly [team: Team, cls: string, startedAt: number | null])[];
}
const DOUBLE = { class: "double_minor" };

const OLD_MATCHES: readonly OldMatch[] = [
  // The double minor from 100 had until 340. Its first minor was served at 220, so the goal at 300 ends the second.
  {
    name: "a goal in the second minor, then a release timed before the old end",
    events: [card("A", "double_minor", 100), goal("H", 300), release("A", 330, DOUBLE)],
    box: [],
  },
  {
    name: "a goal in the second minor, then a release with no time",
    events: [card("A", "double_minor", 100), goal("H", 300), release("A", null, DOUBLE)],
    box: [],
  },
  {
    // From 180 it had until 420. The goal at 270 starts the second minor, which runs to 390 and is over at 395.
    name: "a goal in the first minor, a timed event after the moved end, then a release with no time",
    events: [card("A", "double_minor", 180), goal("H", 270), timedEvent(395), release("A", null, DOUBLE)],
    box: [],
  },
  {
    // From 1000 it had until 40 s into P2. The goal at 1050 moves the end to 1170, before the whistle.
    name: "a goal in the first minor, the period whistle, then a release with no time",
    events: [card("A", "double_minor", 1000), goal("H", 1050), advance("P2"), release("A", null, DOUBLE)],
    box: [],
  },
  {
    // At 240 the double minor has 100 s left (to 340) and the later minor 110 s (to 350), so the goal ends the double minor. It used to end the
    // minor, which is why the scorer released the double minor. The minor now stays and runs out by itself.
    name: "a double minor beside a later minor, where the goal ended the minor before",
    events: [card("A", "double_minor", 100), card("A", "minor", 230), goal("H", 240), release("A", null, DOUBLE)],
    box: [["A", "minor", 230]],
  },
  {
    // One minor each at 100 are coincidental, so the goal ends the one from 110. It used to end the one from 100.
    name: "a coincidental pair and one minor more, where the goal ended one of the pair before",
    events: [
      card("A", "minor", 100, { person: "a1" }),
      card("H", "minor", 100),
      card("A", "minor", 110, { person: "a2" }),
      goal("H", 160),
      release("A", null, { class: "minor", person: "a2" }),
    ],
    box: [["A", "minor", 100], ["H", "minor", 100]],
  },
  {
    // The goal at 300 has ended the double minor, so the release that names nothing now takes the major, and the one that names the major finds
    // nothing. No goal ends a major: it is the double minor before it that the goal has taken.
    name: "a release that names nothing, then one that names the major",
    events: [card("A", "double_minor", 100), card("A", "major", 110), goal("H", 300), release("A", null), release("A", null, { class: "major" })],
    box: [],
  },
];

describe("IH-SU-1 a match with a penalty ended by hand still opens when a goal has ended that penalty already", () => {
  it.each(OLD_MATCHES.map((row): [string, OldMatch] => [row.name, row]))("IH-SU-1 opens: %s", (_name, row) => {
    const events = [start, ...row.events];
    const state = replay(events);
    expect(state.goals).toEqual({ home: 1, away: 0 });
    expect(boxOf(state)).toEqual(row.box);
    // The release took nothing off the scoresheet, and nothing out of the box: both are as they were without it.
    const before = replay(events.slice(0, -1));
    expect(state.cardLog).toEqual(before.cardLog);
    expect(state.suspensions).toEqual(before.suspensions);
  });

  it.each(OLD_MATCHES.map((row): [string, OldMatch] => [row.name, row]))("IH-SU-1 refused as a new event: %s", (_name, row) => {
    expect(refusalOf(() => write([start, ...row.events]))).toBe(`INVALID_EVENT: ${REFUSED}`);
  });

  it("IH-SU-1 a release of a penalty that was never given is refused on replay too, and so is one no goal can have got ahead of", () => {
    // No penalty at all; a penalty of the other side; another player's; another class; and a major released twice where the side has nothing a
    // goal could have ended (the other side has).
    const wrong: readonly (readonly [name: string, events: readonly Spec[]])[] = [
      ["no penalty", [goal("H", 300), release("A", 330, DOUBLE)]],
      ["no penalty, nothing named", [goal("H", 300), release("A", null)]],
      ["the other side's", [card("A", "double_minor", 100), goal("H", 300), release("H", 330, DOUBLE)]],
      ["another player's", [card("A", "double_minor", 100, { person: "a1" }), goal("H", 300), release("A", 330, { person: "a2" })]],
      ["another class", [card("A", "double_minor", 100), goal("H", 300), release("A", 330, { class: "minor" })]],
      ["a major, twice", [card("A", "major", 100), card("H", "minor", 100), release("A", 200), release("A", 210)]],
    ];
    for (const [name, events] of wrong) {
      expect(refusalOf(() => replay([start, ...events])), name).toBe(`INVALID_EVENT: ${REFUSED}`);
      expect(refusalOf(() => write([start, ...events])), name).toBe(`INVALID_EVENT: ${REFUSED}`);
    }
    expect(wrong.length).toBe(6);
  });

  it("IH-SU-1 a release after the end a goal moved to is accepted as a new event", () => {
    // From 180, a goal at 270: the scoresheet says 390. At 395 the penalty has run out, and the scorer records it at 400.
    const events = [start, card("A", "double_minor", 180), goal("H", 270), timedEvent(395), release("A", 400, DOUBLE)];
    const state = write(events);
    expect(state.goals).toEqual({ home: 1, away: 0 });
    expect(state.suspensions).toEqual([]);
    expect(state.asOf).toEqual(time(400));
    // The box is empty from 390 on, not from the release.
    expect(replay(events.slice(0, -1)).suspensions).toEqual([]);
  });

  it("IH-SU-1 an undo that takes away the penalty a release had ended is accepted where an older card fits the release, and refused where none does", () => {
    // Undo is a void sent as a new event; the release before it is replayed. The minor from 100 ran out at 220 and left the box at 250, so the
    // release took the one from 300. With that one undone the release has nothing to end, but the scoresheet still holds a minor it fits.
    const undo: Spec = ["core.void", {}, "e-3"];
    const recorded = [start, card("A", "minor", 100), timedEvent(250), card("A", "minor", 300), release("A", null, { class: "minor" })];
    expect(boxOf(replay(recorded.slice(0, -1)))).toEqual([["A", "minor", 300]]);
    const undone = write([...recorded, undo]);
    expect(undone.suspensions).toEqual([]);
    expect(undone.cardLog.map((entry) => entry.startedAt)).toEqual([time(100)]);
    // The minor from 100 is the other side's here, so no card is left that the release fits.
    const noneLeft = recorded.map((spec, i): Spec => (i === 1 ? card("H", "minor", 100) : spec));
    expect(boxOf(write(noneLeft))).toEqual([]);
    expect(refusalOf(() => write([...noneLeft, undo]))).toBe(`INVALID_EVENT: ${REFUSED}`);
  });
});

describe("IH-SU-1 a class table saved before the rule", () => {
  // What a stored ice hockey division holds: its own copy of the table, which names no class as two minors in a row.
  const STORED = {
    minor: { minutes: 2, teamShort: true, releaseOnGoal: true },
    bench_minor: { minutes: 2, teamShort: true, releaseOnGoal: true },
    double_minor: { minutes: 4, teamShort: true },
    major: { minutes: 5, teamShort: true },
    misconduct: { minutes: 10, teamShort: false, pim: 10 },
    game_misconduct: { minutes: null, teamShort: false, pim: 20, permanent: true },
    match: { minutes: 5, teamShort: true, pim: 25 },
  };
  const { double_minor: _cut, ...WITHOUT_DOUBLE } = STORED;
  const cfgOf = (raw: unknown): PeriodCfg => icehockey.configSchema.parse(raw);

  it("IH-SU-1 follows the rule: the first minor ends, the second starts, and the old release opens", () => {
    const cfg = cfgOf({ suspensions: { classes: STORED } });
    const split = replay([start, card("A", "double_minor", 180), goal("H", 270)], cfg);
    expect(split.suspensions.map((s) => [s.classKey, s.secondFrom, s.expiresAt])).toEqual([["double_minor", time(270), time(390)]]);
    const old = replay([start, card("A", "double_minor", 100), goal("H", 300), release("A", 330, DOUBLE)], cfg);
    expect([old.goals, old.suspensions]).toEqual([{ home: 1, away: 0 }, []]);
  });

  it("IH-SU-1 with the class cut out after the penalty was recorded, the match still opens, whether the release finds the penalty or not", () => {
    const cfg = cfgOf({ suspensions: { classes: WITHOUT_DOUBLE } });
    // The table no longer says how long it is or that the team is short: a goal ends nothing, and the release takes it out of the box.
    const found = replay([start, card("A", "double_minor", 100), goal("H", 300), release("A", 330, DOUBLE)], cfg);
    expect([found.goals, found.suspensions]).toEqual([{ home: 1, away: 0 }, []]);
    // Four minutes sent with the penalty: from 100 it is over at 340, so at 350 it has left the box and the release finds nothing.
    const over = replay([start, card("A", "double_minor", 100, { minutes: 4 }), goal("H", 300), timedEvent(350), release("A", null, DOUBLE)], cfg);
    expect([over.goals, over.suspensions]).toEqual([{ home: 1, away: 0 }, []]);
  });

  it("IH-SU-1 with penalties switched off after the match, goals and recorded penalties still fold and nothing ends", () => {
    const state = replay([start, card("A", "minor", 100), goal("H", 160), card("A", "double_minor", 180), goal("H", 270)], cfgOf({ suspensions: null }));
    expect(state.goals).toEqual({ home: 2, away: 0 });
    expect(boxOf(state)).toEqual([["A", "minor", 100], ["A", "double_minor", 180]]);
  });
});

describe("IH-SU-1 a finished match keeps its result, its table row and its penalty minutes", () => {
  it("IH-SU-1 one match with every goal the rule treats differently: 4-1, and the box is empty at the end", () => {
    const [h1, a1, a2, a3, a4] = [`${ID.H}-p2`, `${ID.A}-p2`, `${ID.A}-p3`, `${ID.A}-p4`, `${ID.A}-p5`];
    const events: Spec[] = [
      start,
      // 1-0 at 4 v 4: nothing ends. It used to end a1's minor.
      card("H", "minor", 100, { person: h1 }),
      card("A", "minor", 130, { person: a1 }),
      goal("H", 160, { person: h1 }),
      // 2-0 on a penalty shot: nothing ends. It used to end a2's minor.
      card("A", "minor", 400, { person: a2 }),
      goal("H", 450, { kind: "ps", person: h1 }),
      advance("P2"),
      // 3-0 in the first half of a double minor: the second starts at 150. It used to end nothing.
      card("A", "double_minor", ["P2", 100], { person: a3 }),
      goal("H", ["P2", 150], { kind: "pp" }),
      // 4-0 in the second half of another: it is over. The scorer ended it by hand at 800, 40 s before its old end.
      card("A", "double_minor", ["P2", 600], { person: a4 }),
      goal("H", ["P2", 750], { kind: "pp" }),
      release("A", ["P2", 800], { ...DOUBLE, person: a4 }),
      advance("P3"),
      goal("A", ["P3", 100], { person: a1 }),
      // Fifty seconds before the end: still running at the final whistle.
      card("A", "minor", ["P3", 1150], { person: a1 }),
      advance("FT"),
    ];
    const state = replay(events);
    expect(state.phase).toBe("done");
    expect(state.goals).toEqual({ home: 4, away: 1 });
    expect(state.periods).toEqual([
      { phase: "P1", home: 2, away: 0 },
      { phase: "P2", home: 2, away: 0 },
      { phase: "P3", home: 0, away: 1 },
    ]);
    const outcome = { kind: "win", winner: ID.H, loser: ID.A, method: "regulation" } as const;
    expect(state.outcome).toEqual(outcome);
    expect(state.suspensions).toEqual([]);
    // Three points for a win in regulation. Penalty minutes: H one minor; A three minors and two double minors, 3 x 2 + 2 x 4.
    const [home, away] = icehockey.standingsDelta(outcome, DEFAULT, { kind: "league" }, state);
    expect(home).toMatchObject({ entrantId: ID.H, played: 1, won: 1, drawn: 0, lost: 0, points: 3 });
    expect(home.metrics).toMatchObject({ gf: 4, ga: 1, gd: 3, pim: 2, cards_minor: 1, cards_double_minor: 0, goals_ps: 1, goals_pp: 2 });
    expect(away).toMatchObject({ entrantId: ID.A, played: 1, won: 0, drawn: 0, lost: 1, points: 0 });
    expect(away.metrics).toMatchObject({ gf: 1, ga: 4, gd: -3, pim: 14, cards_minor: 3, cards_double_minor: 2, goals_ps: 0, goals_pp: 0 });
    const minutes = new Map(aggregatePlayerStats(stream(events), icehockey.playerStats!).map((row) => [row.personId, row.stats.pim]));
    expect([h1, a1, a2, a3, a4].map((person) => minutes.get(person))).toEqual([2, 4, 2, 4, 4]);
  });
});
