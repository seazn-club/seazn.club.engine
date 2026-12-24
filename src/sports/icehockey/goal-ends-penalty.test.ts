// IH-SU-1 - which goal ends which penalty. Edition used: IIHF Official Rule Book 2024/25 (Rules 16.2, 17.2, 18.2 and 19.1, and Appendix IV
// Table 14 with its worked examples A1 to H10). The 2026/27 edition was not reachable on 2026-12-23.
//
// The rule, in the book's own words (16.2): "'Short-handed' means that the Team is below the numerical strength of its opponent on the ice at
// the time the goal is scored"; "(I) Is the Team scored against 'short-handed'? (II) Is the Team scored against serving a Minor Penalty on the
// clock?"; "the Minor Penalty with the least amount of time on the clock shall terminate"; "This rule does not apply when a goal is scored on
// a 'Penalty Shot'". Table 14 A1, a double minor at 3:00 and a goal at 4:30: "First penalty ends, the second begins at 4:30".
//
// Every expected value below is read off that text or worked out by hand from it. `book` names the rule or the Table 14 example a row follows;
// "engine" marks a row the book does not speak to. Times are seconds of P1 unless a row says otherwise (3:00 is 180); a period is 1200 s.
// H is home and A is away, so a chip reads H v A. Every fold is the write path (`strictFromSeq: 0`).
//
// Penalties against both sides are entered at DIFFERENT times except where the row is about coincidental ones: at one stoppage equal penalties
// cancel, both sides substitute at once and neither penalty goes on the clock (Rule 19.1). The engine does not know that two penalties are
// coincidental. It is right for one minor each (nothing ends either way) and wrong where one is left over (Table 14 G4, G5, G9, G13, G15, H2,
// H5, H10), which is why the double minor against a minor below is E4 (3:00 and 3:30) and not G15 (both at 3:00).
import { afterAll, describe, expect, it } from "vitest";
import { foldMatch, type EventEnvelope } from "../../core/events.ts";
import type { LineupPair } from "../../core/types.ts";
import { aggregatePlayerStats } from "../../stats/stats.ts";
import { defaultLineupPair, makeEnvelope } from "../../testkit/helpers.ts";
import type { PeriodCfg, PeriodState } from "../period/kernel.ts";
import { icehockey } from "./icehockey.ts";

const STRICT = { strictFromSeq: 0 } as const;
const lineups: LineupPair = defaultLineupPair(icehockey.positions);
type Team = "H" | "A";
const ID: Record<Team, string> = { H: lineups.home.entrantId, A: lineups.away.entrantId };
const TEAM = { home: "H", away: "A" } as const;

type Clock = number | readonly [period: string, elapsed: number];
const time = (t: Clock) => (typeof t === "number" ? { period: "P1", elapsed: t } : { period: t[0], elapsed: t[1] });

type Spec = [type: string, payload?: unknown, voids?: string];
const stream = (specs: readonly Spec[]): EventEnvelope[] =>
  specs.map(([type, payload, voids], i) => makeEnvelope(i, { type, payload: payload ?? {} }, voids));
const fold = (cfg: PeriodCfg, specs: readonly Spec[]): PeriodState => foldMatch(icehockey, cfg, lineups, stream(specs), STRICT);

const start: Spec = ["core.start"];
const advance = (to: string): Spec => ["icehockey.period.advance", { to }];
const card = (team: Team, cls: string, t: Clock | null, extra: Record<string, unknown> = {}): Spec => [
  "icehockey.suspension.start",
  { by: ID[team], class: cls, ...(t === null ? {} : { at: time(t) }), ...extra },
];
const goal = (team: Team, t: Clock | null, extra: Record<string, unknown> = {}): Spec => [
  "icehockey.goal",
  { by: ID[team], ...(t === null ? {} : { at: time(t) }), ...extra },
];
const chipOf = (state: PeriodState): string | null => (icehockey.summary(state).detail as { strength: string | null }).strength;

const DEFAULT: PeriodCfg = icehockey.configSchema.parse({});
const RECREATIONAL: PeriodCfg = icehockey.configSchema.parse(icehockey.variants.recreational);

/** Each row with its name and its source in front, for the test title. */
const titled = <R extends { name: string; book: string }>(rows: readonly R[]): [string, string, R][] => rows.map((row) => [row.name, row.book, row]);

/** How many rows ran, by table. `afterAll` holds them to a literal, so a table that shrinks or stops running is red. */
const ran = { strength: 0, recreational: 0, overtime: 0, doubleMinor: 0, undo: 0 };
afterAll(() => {
  expect(ran).toEqual({ strength: 22, recreational: 5, overtime: 1, doubleMinor: 13, undo: 2 });
});

// ---------------------------------------------------------------------------------------------------------------------
// Rule 16.2 - a minor ends only when the side scored against is short-handed
// ---------------------------------------------------------------------------------------------------------------------

/** A penalty still running: who, which class, and when it started (null when it was entered without a time). */
type Left = readonly [team: Team, cls: string, startedAt: number | null];
interface StrengthRow {
  name: string;
  book: string;
  cards: readonly Spec[];
  goal: Spec;
  left: readonly Left[];
  chip: string | null;
}

const minor = (team: Team, t: number | null, extra: Record<string, unknown> = {}): Spec => card(team, "minor", t, extra);

/** The rows the recreational variant (minors and bench minors only) repeats. */
const SHARED: readonly StrengthRow[] = [
  { name: "5 v 4", book: "16.2", cards: [minor("A", 100)], goal: goal("H", 160), left: [], chip: null },
  { name: "5 v 4, bench minor", book: "17.2", cards: [card("A", "bench_minor", 100)], goal: goal("H", 160), left: [], chip: null },
  { name: "4 v 5, the short side scores", book: "16.2", cards: [minor("A", 100)], goal: goal("A", 160), left: [["A", "minor", 100]], chip: "5v4" },
  {
    name: "4 v 4, home scores",
    book: "E1",
    cards: [minor("H", 100), minor("A", 130)],
    goal: goal("H", 160),
    left: [["H", "minor", 100], ["A", "minor", 130]],
    chip: "4v4",
  },
  {
    name: "4 v 4, away scores",
    book: "E1",
    cards: [minor("H", 100), minor("A", 130)],
    goal: goal("A", 160),
    left: [["H", "minor", 100], ["A", "minor", 130]],
    chip: "4v4",
  },
];

const STRENGTH: readonly StrengthRow[] = [
  ...SHARED,
  { name: "5 v 3", book: "C1", cards: [minor("A", 100), minor("A", 130)], goal: goal("H", 160), left: [["A", "minor", 130]], chip: "5v4" },
  {
    // The first has until 400, the second until 250: the least time left goes, not the first entered.
    name: "5 v 3, longer first",
    book: "16.2",
    cards: [minor("A", 100, { minutes: 5 }), minor("A", 130)],
    goal: goal("H", 160),
    left: [["A", "minor", 100]],
    chip: "5v4",
  },
  {
    name: "4 v 3",
    book: "F5",
    cards: [minor("H", 100), minor("A", 110), minor("A", 130)],
    goal: goal("H", 160),
    left: [["H", "minor", 100], ["A", "minor", 130]],
    chip: "4v4",
  },
  {
    name: "4 v 3, the short side scores",
    book: "16.2",
    cards: [minor("H", 100), minor("A", 110), minor("A", 130)],
    goal: goal("A", 160),
    left: [["H", "minor", 100], ["A", "minor", 110], ["A", "minor", 130]],
    chip: "4v3",
  },
  {
    name: "3 v 3",
    book: "16.2",
    cards: [minor("H", 100), minor("A", 110), minor("H", 120), minor("A", 130)],
    goal: goal("H", 160),
    left: [["H", "minor", 100], ["A", "minor", 110], ["H", "minor", 120], ["A", "minor", 130]],
    chip: "3v3",
  },
  {
    // Three penalties against two, and still three skaters each on the ice: 16.2 counts the players on the ice, not the penalties.
    name: "3 v 3 by the floor",
    book: "16.2",
    cards: [minor("H", 100), minor("A", 110), minor("H", 120), minor("A", 130), minor("A", 140)],
    goal: goal("H", 160),
    left: [["H", "minor", 100], ["A", "minor", 110], ["H", "minor", 120], ["A", "minor", 130], ["A", "minor", 140]],
    chip: "3v3",
  },
  { name: "major", book: "16.2 (II)", cards: [card("A", "major", 100)], goal: goal("H", 160), left: [["A", "major", 100]], chip: "5v4" },
  {
    name: "major and minor",
    book: "C3",
    cards: [card("A", "major", 100), minor("A", 130)],
    goal: goal("H", 160),
    left: [["A", "major", 100]],
    chip: "5v4",
  },
  {
    name: "major against a minor",
    book: "E2",
    cards: [card("A", "major", 100), minor("H", 130)],
    goal: goal("A", 160),
    left: [["A", "major", 100], ["H", "minor", 130]],
    chip: "4v4",
  },
  {
    // A misconduct leaves its side at full strength, so A is still short-handed.
    name: "misconduct on the other side",
    book: "16.2",
    cards: [minor("A", 100), card("H", "misconduct", 100)],
    goal: goal("H", 160),
    left: [["H", "misconduct", 100]],
    chip: null,
  },
  {
    // One stoppage, one minor each: neither side is short-handed, so nothing ends. The chip is the engine's own count of the box; by 19.1 both
    // sides substitute and play five.
    name: "coincidental minors",
    book: "16.2, 19.1",
    cards: [minor("H", 100), minor("A", 100)],
    goal: goal("A", 160),
    left: [["H", "minor", 100], ["A", "minor", 100]],
    chip: "4v4",
  },
  { name: "penalty shot", book: "16.2", cards: [minor("A", 100)], goal: goal("H", 160, { kind: "ps" }), left: [["A", "minor", 100]], chip: "5v4" },
  { name: "own goal by the short side", book: "16.2", cards: [minor("A", 100)], goal: goal("A", 160, { kind: "og" }), left: [], chip: null },
  {
    name: "own goal, one minor each",
    book: "E1",
    cards: [minor("H", 100), minor("A", 130)],
    goal: goal("A", 160, { kind: "og" }),
    left: [["H", "minor", 100], ["A", "minor", 130]],
    chip: "4v4",
  },
  { name: "no time on the goal", book: "engine", cards: [minor("A", 100)], goal: goal("H", null), left: [["A", "minor", 100]], chip: "5v4" },
  { name: "no time on the penalty", book: "engine", cards: [minor("A", null)], goal: goal("H", 160), left: [["A", "minor", null]], chip: "5v4" },
  { name: "penalty and goal at one instant", book: "engine", cards: [minor("A", 160)], goal: goal("H", 160), left: [["A", "minor", 160]], chip: "5v4" },
];

const leftOf = (state: PeriodState): Left[] => state.suspensions.map((s) => [TEAM[s.side], s.classKey, s.startedAt?.elapsed ?? null]);

describe("IH-SU-1 a goal ends a minor only when the side scored against has fewer players on the ice", () => {
  it.each(titled(STRENGTH))("IH-SU-1 %s (%s)", (_name, _book, row) => {
    const state = fold(DEFAULT, [start, ...row.cards, row.goal]);
    expect(state.goals.home + state.goals.away).toBe(1);
    expect(leftOf(state)).toEqual(row.left);
    expect(chipOf(state)).toBe(row.chip);
    ran.strength++;
  });

  it.each(titled(SHARED))("IH-SU-1 in the recreational variant: %s (%s)", (_name, _book, row) => {
    const state = fold(RECREATIONAL, [start, ...row.cards, row.goal]);
    expect(state.goals.home + state.goals.away).toBe(1);
    expect(leftOf(state)).toEqual(row.left);
    expect(chipOf(state)).toBe(row.chip);
    ran.recreational++;
  });

  it("IH-SU-1 in overtime the first goal ends the match, so no penalty is left for it to end", () => {
    // Level after P3, so the full-time whistle opens the 3-on-3 overtime: a minor there gives the other side a fourth skater.
    const overtime: Spec[] = [start, advance("P2"), advance("P3"), advance("FT"), card("A", "minor", ["OT", 30])];
    const before = fold(DEFAULT, overtime);
    expect(before.phase).toBe("OT");
    expect(chipOf(before)).toBe("4v3");
    const after = fold(DEFAULT, [...overtime, goal("H", ["OT", 60])]);
    expect(after.outcome).toEqual({ kind: "win", winner: ID.H, loser: ID.A, method: "extra_time" });
    expect(after.goals).toEqual({ home: 1, away: 0 });
    ran.overtime++;
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Appendix IV Table 14 - a double minor is two minors in a row, and a goal ends the one being served
// ---------------------------------------------------------------------------------------------------------------------

/** The player who takes the double minor. */
const OFFENDER = `${ID.A}-p3`;
const double = (t: Clock, extra: Record<string, unknown> = {}): Spec => card("A", "double_minor", t, { person: OFFENDER, ...extra });

/** A penalty still running: who, which class, when it runs out, and when a goal started its second minor (null when none did). */
type Running = readonly [team: Team, cls: string, expiresAt: Clock, secondFrom: Clock | null];
interface DoubleRow {
  name: string;
  book: string;
  events: readonly Spec[];
  left: readonly Running[];
  /** When the scoresheet row of the double minor says it runs out. */
  logged: Clock;
}

const DOUBLE_MINOR: readonly DoubleRow[] = [
  // 3:00 and 4:30: the second minor is 270 to 390.
  { name: "a goal in the first minor", book: "A1", events: [double(180), goal("H", 270)], left: [["A", "double_minor", 390, 270]], logged: 390 },
  {
    name: "a goal in the first minor, the four minutes sent with the penalty",
    book: "A1",
    events: [double(180, { minutes: 4 }), goal("H", 270)],
    left: [["A", "double_minor", 390, 270]],
    logged: 390,
  },
  { name: "a goal in the second minor, reached by time", book: "A2", events: [double(180), goal("H", 330)], left: [], logged: 420 },
  {
    // 180 + 120 = 300: the first minor is served and the second has just begun, with none of it served.
    name: "a goal exactly between the two",
    book: "engine",
    events: [double(180), goal("H", 300)],
    left: [["A", "double_minor", 420, null]],
    logged: 420,
  },
  { name: "two goals, one in each minor", book: "A1, then 16.2", events: [double(180), goal("H", 270), goal("H", 271)], left: [], logged: 390 },
  {
    name: "two goals at one instant",
    book: "engine",
    events: [double(180), goal("H", 270), goal("H", 270)],
    left: [["A", "double_minor", 390, 270]],
    logged: 390,
  },
  {
    // 1150 + 120 is 70 s into P2, so 30 s into P2 is still the first minor: the second runs from there to 150.
    name: "over the whistle, a goal in the first minor",
    book: "A1",
    events: [double(1150), advance("P2"), goal("H", ["P2", 30])],
    left: [["A", "double_minor", ["P2", 150], ["P2", 30]]],
    logged: ["P2", 150],
  },
  {
    name: "over the whistle, a goal in the second minor",
    book: "A2",
    events: [double(1150), advance("P2"), goal("H", ["P2", 100])],
    left: [],
    logged: ["P2", 190],
  },
  { name: "entered as two minutes, by hand", book: "18.2", events: [double(100, { minutes: 2 }), goal("H", 160)], left: [], logged: 220 },
  {
    name: "at 4 v 4",
    book: "E4",
    events: [double(180), minor("H", 210), goal("H", 270)],
    left: [["A", "double_minor", 420, null], ["H", "minor", 330, null]],
    logged: 420,
  },
  {
    name: "a goal on a penalty shot",
    book: "16.2",
    events: [double(180), goal("H", 270, { kind: "ps" })],
    left: [["A", "double_minor", 420, null]],
    logged: 420,
  },
  {
    // At 200 the first minor has 20 s left (to 220) and the other penalty 70 s (to 270).
    name: "beside a minor, its first minor ends sooner",
    book: "C4, the goal at 4:30",
    events: [double(100), minor("A", 150), goal("H", 200)],
    left: [["A", "double_minor", 320, 200], ["A", "minor", 270, null]],
    logged: 320,
  },
  {
    // At 250 the second minor has 90 s left (to 340) and the other penalty 20 s (to 270).
    name: "beside a minor that ends sooner",
    book: "C4, the goal at 5:30",
    events: [double(100), minor("A", 150), goal("H", 250)],
    left: [["A", "double_minor", 340, null]],
    logged: 340,
  },
];

const clock = (t: Clock | null) => (t === null ? undefined : time(t));
const running = (state: PeriodState) => state.suspensions.map((s) => [TEAM[s.side], s.classKey, s.expiresAt, s.secondFrom]);
const expected = (left: readonly Running[]) => left.map(([team, cls, expiresAt, secondFrom]) => [team, cls, time(expiresAt), clock(secondFrom)]);
const scoresheetOf = (state: PeriodState) => state.cardLog.filter((entry) => entry.classKey === "double_minor").map((entry) => entry.expiresAt);
const penaltyMinutesOf = (specs: readonly Spec[]) =>
  aggregatePlayerStats(stream(specs), icehockey.playerStats!).find((row) => row.personId === OFFENDER)?.stats.pim;

describe("IH-SU-1 a double minor is two minors in a row: a goal ends the one being served, and the second starts at that moment", () => {
  it.each(titled(DOUBLE_MINOR))("IH-SU-1 double minor, %s (%s)", (_name, _book, row) => {
    const events: Spec[] = [start, ...row.events];
    const state = fold(DEFAULT, events);
    expect(running(state)).toEqual(expected(row.left));
    // The scoresheet row follows the penalty, and it still costs the player four minutes.
    expect(scoresheetOf(state)).toEqual([time(row.logged)]);
    expect(penaltyMinutesOf(events)).toBe(4);
    ran.doubleMinor++;
  });

  it("IH-SU-1 an undone goal gives the double minor back the time it had, in either half", () => {
    // Undo is a void of the goal: e-0 is the start, e-1 the penalty, e-2 the first goal, e-3 the second.
    const first = fold(DEFAULT, [start, double(180), goal("H", 270), ["core.void", {}, "e-2"]]);
    expect(first.goals).toEqual({ home: 0, away: 0 });
    expect(running(first)).toEqual(expected([["A", "double_minor", 420, null]]));
    expect(scoresheetOf(first)).toEqual([time(420)]);
    ran.undo++;
    const second = fold(DEFAULT, [start, double(180), goal("H", 270), goal("H", 271), ["core.void", {}, "e-3"]]);
    expect(second.goals).toEqual({ home: 1, away: 0 });
    expect(running(second)).toEqual(expected([["A", "double_minor", 390, 270]]));
    expect(scoresheetOf(second)).toEqual([time(390)]);
    ran.undo++;
  });

  it("IH-SU-1 a double minor whose two halves cannot be timed is left as it is", () => {
    // A competition's own table that gives the class no length, and a replay under a config that has lost the period of the penalty's stamp.
    const classes = { double_minor: { minutes: null, teamShort: true } };
    const noLength = fold(icehockey.configSchema.parse({ suspensions: { classes } }), [start, double(180), goal("H", 270)]);
    expect(noLength.goals).toEqual({ home: 1, away: 0 });
    expect(noLength.suspensions.map((s) => [s.classKey, s.secondFrom])).toEqual([["double_minor", undefined]]);
    const lostPeriod = foldMatch(icehockey, DEFAULT, lineups, stream([start, double(["P9", 180]), goal("H", 270)]));
    expect(lostPeriod.goals).toEqual({ home: 1, away: 0 });
    expect(lostPeriod.suspensions.map((s) => [s.classKey, s.secondFrom])).toEqual([["double_minor", undefined]]);
  });

  it("IH-SU-1 two double minors nobody can tell apart each move their own scoresheet row", () => {
    // Both from 180 with no name: 5 v 3. At 270 both first minors have 30 s left, so the first entered ends and its second runs to 390. At 280
    // the other one's first minor has 20 s left against 110 s, so it is the one that ends, and its second runs to 400.
    const unnamed = card("A", "double_minor", 180);
    const state = fold(DEFAULT, [start, unnamed, unnamed, goal("H", 270), goal("H", 280)]);
    expect(running(state)).toEqual(expected([["A", "double_minor", 390, 270], ["A", "double_minor", 400, 280]]));
    expect(scoresheetOf(state)).toEqual([time(390), time(400)]);
  });
});
