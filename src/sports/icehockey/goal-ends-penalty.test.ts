// IH-SU-1 - which goal ends which penalty. Edition used: IIHF Official Rule Book 2024/25 (Rules 15.4, 16.2, 17.2, 18.2, 19.1, 19.2, 19.4 and
// 20.1, and Appendix IV Table 14 with its worked examples A1 to H10). The 2026/27 edition was not reachable on 2026-12-23.
//
// The rule, in the book's own words (16.2): "'Short-handed' means that the Team is below the numerical strength of its opponent on the ice at
// the time the goal is scored"; "(I) Is the Team scored against 'short-handed'? (II) Is the Team scored against serving a Minor Penalty on the
// clock?"; "the Minor Penalty with the least amount of time on the clock shall terminate except when 'Coincidental Penalties' are being
// served"; "This rule does not apply when a goal is scored on a 'Penalty Shot'". Table 14 A1, a double minor at 3:00 and a goal at 4:30: "First
// penalty ends, the second begins at 4:30". Table 14, last line: "Coincident penalties must always be served in their entirety".
//
// Every expected value below is read off that text or worked out by hand from it. `book` names the rule or the Table 14 example a row follows;
// "engine" marks a row the book does not speak to. Times are seconds of P1 unless a row says otherwise (3:00 is 180); a period is 1200 s.
// H is home and A is away, so a chip reads H v A. Every fold is the write path (`strictFromSeq: 0`).
//
// COINCIDENTAL PENALTIES. One stoppage is one time on the match clock, so two penalties of equal length, one a side, with one start time cancel
// (19.1, 19.2, 19.4): both sides substitute, neither penalty counts for the rule and no goal ends either. The strength chip is not the rule: it
// is the engine's count of the box, so it still counts them (4v4 for one minor each).
//
// WHERE THE ENGINE STILL DIFFERS FROM TABLE 14, each pinned under "limit" below with the book's own answer beside it:
//   * G15: a double minor against a minor at one stoppage. The book cancels one half of the double minor; the engine cancels only whole penalties.
//   * B1, C6, E2, G1, and C7, C9, E3: one player with a major and a minor serves the major first (20.1). Entered together, the engine runs both
//     from the start. In the first four it counts him twice; in the other three his minor is over at 5:00, where the book starts it at 8:00.
//     Entered as the major, and the minor when it begins, all seven are right, and so is B2.
//   * C8, E5: that same minor, when the goal falls in the very second it begins. A penalty entered at the goal's own time is read as one called
//     at that whistle (S* in the table), and a goal does not end those.
// D1 and F13 agree on who returns; the third penalty's own clock (Rule 26.1) is IH-ST-1's.
//
// WHERE IT DIFFERS FROM THE BOOK OUTSIDE THAT TABLE, read off the rules and not pinned here:
//   * A double minor against TWO minors at one stoppage. The book cancels all of them (19.4). Here their lengths differ, so none cancels, and a
//     goal by the side with the double minor ends one of the two minors.
//   * The last five minutes and overtime (19.3). A minor or a double minor against a major at one stoppage leaves a difference that the book has
//     served as a major. The engine runs both penalties.
//   * A minor entered at the goal's own second does not count for its own side either, also when it began with that second and was not called at
//     the whistle. In E3 with the goal by the other team that ends B12's minor, where the book has 4 v 4.
//   * A goal scored in the delay before a double minor is called does not wash out one of its minors (18.2): w2e-rows.test.ts pins that one.
import { describe, expect, it } from "vitest";
import { foldMatch, type EventEnvelope } from "../../core/events.ts";
import type { LineupPair } from "../../core/types.ts";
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
  {
    // Two fights: the four majors cancel (19.2) and both sides substitute, so on the ice it is 5 v 4 by the minor. The chip counts the box, 3 v 3:
    // limit (g) of IH-SU-1 in rules/icehockey.md. Which penalty the goal ends is the book's own answer.
    name: "limit (g): two fights and one minor more, the chip says 3v3 where the book plays 5 v 4",
    book: "19.2, then 16.2",
    cards: [card("H", "major", 100), card("A", "major", 100), card("H", "major", 100), card("A", "major", 100), minor("A", 130)],
    goal: goal("H", 160),
    left: [["H", "major", 100], ["A", "major", 100], ["H", "major", 100], ["A", "major", 100]],
    chip: "3v3",
  },
  {
    // Table 14 H1 with one more pair: two of A's three minors cancel with H's two, and the third is on the clock. Which one is the captain's
    // choice (19.4); the engine cancels in the order entered.
    name: "one stoppage, three minors against two",
    book: "H1",
    cards: [minor("A", 100), minor("A", 100), minor("A", 100), minor("H", 100), minor("H", 100)],
    goal: goal("H", 160),
    left: [["A", "minor", 100], ["A", "minor", 100], ["H", "minor", 100], ["H", "minor", 100]],
    chip: "3v3",
  },
  {
    // The penalties of Table 14 F14 with the goal at 4:30, when all five still run: A23 alone is on the clock.
    name: "two coincidental pairs and one minor between them",
    book: "F14",
    cards: [minor("A", 180), minor("H", 180), minor("A", 195), minor("A", 210), minor("H", 210)],
    goal: goal("H", 270),
    left: [["A", "minor", 180], ["H", "minor", 180], ["A", "minor", 210], ["H", "minor", 210]],
    chip: "3v3",
  },
  {
    // 19.4 (II) cancels "Minor, Bench Minor and or Double-minor Penalties" alike: it is the length that must be equal, not the class.
    name: "a bench minor and a minor cancel",
    book: "19.4 (II), G4",
    cards: [card("A", "bench_minor", 180), minor("H", 180), minor("A", 210)],
    goal: goal("H", 270),
    left: [["A", "bench_minor", 180], ["H", "minor", 180]],
    chip: "4v4",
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
  {
    // With no time the engine cannot tell one stoppage from two, so nothing cancels: two against three is 3 v 3, as in the row by the floor.
    name: "untimed penalties do not cancel",
    book: "engine",
    cards: [minor("A", null), minor("H", null), minor("A", null), minor("H", null), minor("A", 130)],
    goal: goal("H", 160),
    left: [["A", "minor", null], ["H", "minor", null], ["A", "minor", null], ["H", "minor", null], ["A", "minor", 130]],
    chip: "3v3",
  },
  {
    // Two stoppages, one end: the double minor from 100 and H's minor from 220 both run to 340 and are not coincidental. So it is 3 v 4, and the
    // double minor's second minor (100 s left) ends before the other penalty (110 s left).
    name: "penalties of two stoppages that end together do not cancel",
    book: "19.1, 16.2",
    cards: [card("A", "double_minor", 100), minor("H", 220), minor("A", 230)],
    goal: goal("H", 240),
    left: [["H", "minor", 220], ["A", "minor", 230]],
    chip: "4v4",
  },
  { name: "penalty and goal at one instant", book: "15.4", cards: [minor("A", 160)], goal: goal("H", 160), left: [["A", "minor", 160]], chip: "5v4" },
];

/**
 * A penalty entered at the goal's own second beside others. "At the time the goal is scored" (16.2) it was not being served yet, so it neither
 * counts for either side nor ends, and which of the two the ledger holds first changes nothing.
 */
interface InstantRow {
  name: string;
  book: string;
  before: readonly Spec[];
  goal: Spec;
  same: Spec;
  left: readonly Left[];
  chip: string | null;
}
const SAME_INSTANT: readonly InstantRow[] = [
  {
    name: "the scorers' own minor",
    book: "16.2",
    before: [minor("A", 100)],
    goal: goal("H", 160),
    same: minor("H", 160),
    left: [["H", "minor", 160]],
    chip: "4v5",
  },
  {
    // Table 14 E6 (4 v 4, a further penalty signalled, a goal: "No player returns ... Team A was not short-handed"), with a major, which 15.4
    // imposes "regardless of whether or not a goal is scored".
    name: "a major against the side scored on, at 4 v 4",
    book: "E6",
    before: [minor("H", 100), minor("A", 130)],
    goal: goal("H", 160),
    same: card("A", "major", 160),
    left: [["H", "minor", 100], ["A", "minor", 130], ["A", "major", 160]],
    chip: "4v3",
  },
  {
    name: "a minor against the side scored on, already short",
    book: "D2, F15",
    before: [minor("A", 100), minor("A", 130)],
    goal: goal("H", 160),
    same: minor("A", 160),
    left: [["A", "minor", 130], ["A", "minor", 160]],
    chip: "5v3",
  },
];

const leftOf = (state: PeriodState): Left[] => state.suspensions.map((s) => [TEAM[s.side], s.classKey, s.startedAt?.elapsed ?? null]);

describe("IH-SU-1 a goal ends a minor only when the side scored against has fewer players on the ice", () => {
  it.each(titled(STRENGTH))("IH-SU-1 %s (%s)", (_name, _book, row) => {
    const state = fold(DEFAULT, [start, ...row.cards, row.goal]);
    expect(state.goals.home + state.goals.away).toBe(1);
    expect(leftOf(state)).toEqual(row.left);
    expect(chipOf(state)).toBe(row.chip);
  });

  it.each(titled(SHARED))("IH-SU-1 in the recreational variant: %s (%s)", (_name, _book, row) => {
    const state = fold(RECREATIONAL, [start, ...row.cards, row.goal]);
    expect(state.goals.home + state.goals.away).toBe(1);
    expect(leftOf(state)).toEqual(row.left);
    expect(chipOf(state)).toBe(row.chip);
  });

  it.each(titled(SAME_INSTANT))("IH-SU-1 a penalty at the goal's own second, in either order: %s (%s)", (_name, _book, row) => {
    for (const events of [[row.goal, row.same], [row.same, row.goal]]) {
      const state = fold(DEFAULT, [start, ...row.before, ...events]);
      expect(state.goals.home + state.goals.away).toBe(1);
      expect(leftOf(state)).toEqual(row.left);
      expect(chipOf(state)).toBe(row.chip);
    }
  });

  it("IH-SU-1 a penalty that leaves its side at full strength is never ended, whatever a competition's class table says", () => {
    // 16.2 ends a penalty that makes the side short-handed. A one-minute sit-out that does not would be the first to run out (160 against 220).
    const classes = { minor: { minutes: 2, teamShort: true, releaseOnGoal: true }, sit_out: { minutes: 1, teamShort: false, releaseOnGoal: true } };
    const cfg = icehockey.configSchema.parse({ suspensions: { classes } });
    const cards = [card("A", "sit_out", 100), minor("A", 100)];
    expect(leftOf(fold(cfg, [start, ...cards, goal("H", 130)]))).toEqual([["A", "sit_out", 100]]);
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
  /** Side A's penalty minutes on the scoresheet: four for the double minor, two for a minor beside it. A goal takes none of them back. */
  pim: number;
}

const DOUBLE_MINOR: readonly DoubleRow[] = [
  // 3:00 and 4:30: the second minor is 270 to 390.
  { name: "a goal in the first minor", book: "A1", events: [double(180), goal("H", 270)], left: [["A", "double_minor", 390, 270]], logged: 390, pim: 4 },
  {
    name: "a goal in the first minor, the four minutes sent with the penalty",
    book: "A1",
    events: [double(180, { minutes: 4 }), goal("H", 270)],
    left: [["A", "double_minor", 390, 270]],
    logged: 390,
    pim: 4,
  },
  { name: "a goal in the second minor, reached by time", book: "A2", events: [double(180), goal("H", 330)], left: [], logged: 420, pim: 4 },
  {
    // 180 + 120 = 300: the first minor has been served and the second is the one on the clock. E5 and C8 have a minor that begins at 8:00, when
    // the major before it is over, and a goal at 8:00: it "ends on the scoring of the goal".
    name: "a goal exactly when the second minor begins",
    book: "E5, C8",
    events: [double(180), goal("H", 300)],
    left: [],
    logged: 420,
    pim: 4,
  },
  {
    // The same second at equal strength: "The first minor to A15 is completed but Teams remain at equal strength".
    name: "a goal exactly when the second minor begins, at 4 v 4",
    book: "E4, the goal at 5:00",
    events: [double(180), minor("H", 210), goal("H", 300)],
    left: [["A", "double_minor", 420, null], ["H", "minor", 330, null]],
    logged: 420,
    pim: 4,
  },
  { name: "two goals, one in each minor", book: "A1, then 16.2", events: [double(180), goal("H", 270), goal("H", 271)], left: [], logged: 390, pim: 4 },
  {
    name: "two goals at one instant",
    book: "engine",
    events: [double(180), goal("H", 270), goal("H", 270)],
    left: [["A", "double_minor", 390, 270]],
    logged: 390,
    pim: 4,
  },
  {
    // 1150 + 120 is 70 s into P2, so 30 s into P2 is still the first minor: the second runs from there to 150.
    name: "over the whistle, a goal in the first minor",
    book: "A1",
    events: [double(1150), advance("P2"), goal("H", ["P2", 30])],
    left: [["A", "double_minor", ["P2", 150], ["P2", 30]]],
    logged: ["P2", 150],
    pim: 4,
  },
  {
    // 1150 + 120 = 1270, and P1 is 1200 long: the second minor starts before the whistle and ends 70 s into P2.
    name: "a second minor that crosses the whistle",
    book: "A1",
    events: [double(1100), goal("H", 1150)],
    left: [["A", "double_minor", ["P2", 70], 1150]],
    logged: ["P2", 70],
    pim: 4,
  },
  {
    name: "over the whistle, a goal in the second minor",
    book: "A2",
    events: [double(1150), advance("P2"), goal("H", ["P2", 100])],
    left: [],
    logged: ["P2", 190],
    pim: 4,
  },
  { name: "entered as two minutes, by hand", book: "18.2", events: [double(100, { minutes: 2 }), goal("H", 160)], left: [], logged: 220, pim: 4 },
  {
    name: "at 4 v 4",
    book: "E4",
    events: [double(180), minor("H", 210), goal("H", 270)],
    left: [["A", "double_minor", 420, null], ["H", "minor", 330, null]],
    logged: 420,
    pim: 4,
  },
  {
    name: "a goal on a penalty shot",
    book: "16.2",
    events: [double(180), goal("H", 270, { kind: "ps" })],
    left: [["A", "double_minor", 420, null]],
    logged: 420,
    pim: 4,
  },
  {
    // At 200 the first minor has 20 s left (to 220) and the other penalty 70 s (to 270).
    name: "beside a minor, its first minor ends sooner",
    book: "C4, the goal at 4:30",
    events: [double(100), minor("A", 150), goal("H", 200)],
    left: [["A", "double_minor", 320, 200], ["A", "minor", 270, null]],
    logged: 320,
    pim: 6,
  },
  {
    // At 250 the second minor has 90 s left (to 340) and the other penalty 20 s (to 270).
    name: "beside a minor that ends sooner",
    book: "C4, the goal at 5:30",
    events: [double(100), minor("A", 150), goal("H", 250)],
    left: [["A", "double_minor", 340, null]],
    logged: 340,
    pim: 6,
  },
];

const clock = (t: Clock | null) => (t === null ? undefined : time(t));
const running = (state: PeriodState) => state.suspensions.map((s) => [TEAM[s.side], s.classKey, s.expiresAt, s.secondFrom]);
const expected = (left: readonly Running[]) => left.map(([team, cls, expiresAt, secondFrom]) => [team, cls, time(expiresAt), clock(secondFrom)]);
const scoresheetOf = (state: PeriodState) => state.cardLog.filter((entry) => entry.classKey === "double_minor").map((entry) => entry.expiresAt);
/** Side A's penalty minutes as the standings read them: off the folded state's scoresheet. */
const penaltyMinutesOf = (state: PeriodState) => icehockey.standingsDelta({ kind: "draw" }, DEFAULT, { kind: "league" }, state)[1].metrics.pim;

describe("IH-SU-1 a double minor is two minors in a row: a goal ends the one being served, and the second starts at that moment", () => {
  it.each(titled(DOUBLE_MINOR))("IH-SU-1 double minor, %s (%s)", (_name, _book, row) => {
    const state = fold(DEFAULT, [start, ...row.events]);
    expect(running(state)).toEqual(expected(row.left));
    // The scoresheet row follows the penalty, and it still costs the side four minutes.
    expect(scoresheetOf(state)).toEqual([time(row.logged)]);
    expect(penaltyMinutesOf(state)).toBe(row.pim);
  });

  it("IH-SU-1 an undone goal gives the double minor back the time it had, in either half", () => {
    // Undo is a void of the goal: e-0 is the start, e-1 the penalty, e-2 the first goal, e-3 the second.
    const first = fold(DEFAULT, [start, double(180), goal("H", 270), ["core.void", {}, "e-2"]]);
    expect(first.goals).toEqual({ home: 0, away: 0 });
    expect(running(first)).toEqual(expected([["A", "double_minor", 420, null]]));
    expect(scoresheetOf(first)).toEqual([time(420)]);
    const second = fold(DEFAULT, [start, double(180), goal("H", 270), goal("H", 271), ["core.void", {}, "e-3"]]);
    expect(second.goals).toEqual({ home: 1, away: 0 });
    expect(running(second)).toEqual(expected([["A", "double_minor", 390, 270]]));
    expect(scoresheetOf(second)).toEqual([time(390)]);
    // The second minor reached by time: the goal at 330 ended it, and undone it has until 420 again.
    const byTime = fold(DEFAULT, [start, double(180), goal("H", 330), ["core.void", {}, "e-2"]]);
    expect(byTime.goals).toEqual({ home: 0, away: 0 });
    expect(running(byTime)).toEqual(expected([["A", "double_minor", 420, null]]));
    expect(scoresheetOf(byTime)).toEqual([time(420)]);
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

// ---------------------------------------------------------------------------------------------------------------------
// Appendix IV Table 14, every worked example
// ---------------------------------------------------------------------------------------------------------------------

/**
 * One example in the book's own notation: a line per penalty ("3:00 A15 2+2") and, after each goal by Team B, who is still in the box ("nobody"
 * when it is empty). "A15 to 6:30" also says until when; the book gives that for a double minor. A penalty signalled as the goal is scored (S*)
 * carries the goal's time. 5+2 to one player is entered as the major, and the minor when it begins (20.1). Where the book leaves the captain a
 * choice, the box is the one of the allowed answers that the order of entry gives.
 */
type Example = readonly [id: string, ...lines: string[]];
const TABLE_14: readonly Example[] = [
  ["A1", "3:00 A15 2+2", "4:30 GOAL: A15 to 6:30"],
  ["A2", "3:00 A15 2+2", "5:30 GOAL: nobody"],
  ["B1", "3:00 A15 5", "4:30 GOAL: A15"],
  ["B2", "3:00 A15 5", "8:00 A15 2", "8:30 GOAL: nobody"],
  ["C1", "3:00 A15 2", "4:00 A23 2", "4:30 GOAL: A23"],
  ["C2", "3:00 A15 2", "4:00 A23 5", "4:30 GOAL: A23"],
  ["C3", "3:00 A15 5", "4:00 A23 2", "4:30 GOAL: A15"],
  ["C4", "3:00 A15 2+2", "4:00 A23 2", "4:30 GOAL: A15 to 6:30, A23", "5:30 GOAL: A15 to 6:30"],
  ["C5", "3:00 A15 2", "4:30 A23 2+2", "4:30 GOAL: A23 to 8:30"],
  ["C6", "3:00 A15 5", "4:00 A23 2", "4:30 GOAL: A15"],
  ["C7", "3:00 A15 5", "7:30 A23 2", "8:00 A15 2", "8:30 GOAL: A15"],
  ["C9, captain's choice", "3:00 A15 5", "8:00 A15 2", "8:00 A23 2", "9:00 GOAL: A23"],
  ["D1", "3:00 A15 2", "3:30 A23 2", "4:00 A6 2", "4:30 GOAL: A23, A6", "5:00 GOAL: A6", "5:30 GOAL: nobody"],
  ["D2", "3:00 A15 2", "3:30 A23 2", "4:30 A6 2", "4:30 GOAL: A23, A6", "5:00 GOAL: A6"],
  ["D3", "3:00 A15 5", "3:30 A23 2", "4:30 A6 2", "4:30 GOAL: A15, A6"],
  ["D4", "3:00 A15 5", "7:30 A23 2", "8:00 A6 2", "8:00 GOAL: A6"],
  ["E1", "3:00 A15 2", "3:30 B12 2", "4:30 GOAL: A15, B12", "5:00 GOAL: B12"],
  ["E2", "3:00 A15 5", "3:30 B12 2", "4:30 GOAL: A15, B12"],
  ["E3", "3:00 A15 5", "7:30 B12 2", "8:00 A15 2", "8:00 GOAL: A15, B12"],
  ["E4", "3:00 A15 2+2", "3:30 B12 2", "4:30 GOAL: A15 to 7:00, B12", "5:00 GOAL: A15 to 7:00, B12", "5:30 GOAL: nobody"],
  // The penalty signalled against A23 is cancelled by the goal, so nobody enters it.
  ["E6", "3:00 A15 2", "3:30 B12 2", "4:10 GOAL: A15, B12"],
  ["F1", "3:00 A15 2", "3:30 B12 2", "4:00 A23 2", "4:30 GOAL: B12, A23"],
  ["F2", "3:00 A15 2", "3:30 B12 2", "4:00 A23 2", "5:00 GOAL: B12, A23"],
  ["F3", "3:00 A15 2", "3:30 A23 2", "4:00 B12 2", "4:30 GOAL: A23, B12"],
  ["F4", "3:00 B12 2", "3:30 A15 2", "4:00 A23 5", "4:30 GOAL: B12, A23"],
  ["F5", "3:00 B12 2", "3:30 A15 2", "4:00 A23 2", "4:30 GOAL: B12, A23", "5:00 GOAL: nobody"],
  ["F6", "3:00 A15 5", "3:30 B12 5", "4:00 A23 2", "4:30 GOAL: A15, B12"],
  ["F7", "3:00 A15 2", "3:30 B12 5", "4:00 A23 5", "4:30 GOAL: B12, A23"],
  ["F8", "3:00 A15 5", "3:30 A23 2", "4:00 B12 2", "4:30 GOAL: A15, B12"],
  ["F9", "3:00 A15 5", "3:30 B12 2", "4:00 A23 2", "4:30 GOAL: A15, B12"],
  ["F10", "3:00 A15 2", "3:30 A23 5", "4:00 B12 2", "4:30 GOAL: A23, B12"],
  ["F11", "3:00 B12 5", "3:30 A15 2", "4:00 A23 2", "4:30 GOAL: B12, A23"],
  ["F12", "3:00 A15 2+2", "3:30 B12 2", "4:00 A23 2", "4:30 GOAL: A15 to 6:30, B12, A23"],
  ["F13", "3:00 A15 2", "3:15 A23 2", "3:30 B12 2", "3:45 A6 2", "4:00 GOAL: A23, B12, A6", "4:30 GOAL: B12, A6"],
  ["F14", "3:00 A15 2", "3:00 B12 2", "3:15 A23 2", "3:30 A6 2", "3:30 B3 2", "5:10 GOAL: A6, B3"],
  ["F15", "3:00 A15 2", "3:30 B12 2", "4:00 A23 2", "4:30 A6 2", "4:30 GOAL: B12, A23, A6"],
  ["G1", "3:00 A15 5", "3:00 B12 2+2", "4:30 GOAL: A15, B12 to 7:00"],
  ["G2", "3:00 A15 2", "3:00 A15 5", "3:00 B12 5", "4:30 GOAL: A15 to 8:00, B12"],
  ["G3", "3:00 A15 2", "3:30 A23 2", "3:30 B12 2", "4:30 GOAL: A23, B12"],
  ["G4", "3:00 A15 2", "3:00 B12 2", "3:30 A23 2", "4:30 GOAL: A15, B12"],
  ["G5", "3:00 A15 2", "3:00 B12 2", "3:30 A23 5", "4:30 GOAL: A15, B12, A23"],
  ["G6", "3:00 A15 2", "3:00 B12 5", "3:30 A23 5", "4:30 GOAL: B12, A23"],
  ["G7", "3:00 A15 2", "3:30 A23 2", "4:30 GOAL: A23"],
  ["G8", "3:00 A15 2", "3:30 A23 5", "3:30 B12 5", "4:30 GOAL: A23, B12"],
  ["G9", "3:00 A15 5", "3:30 A23 2", "3:30 B12 2", "4:30 GOAL: A15, A23, B12"],
  ["G10", "3:00 A15 5", "3:00 B12 5", "3:30 A23 2", "4:30 GOAL: A15, B12"],
  ["G11", "3:00 A15 2+2", "3:00 B12 5", "3:30 A23 2", "4:30 GOAL: A15 to 6:30, B12, A23"],
  // The signalled penalty is not assessed "unless it is a major penalty", so it is a major here.
  ["G12", "3:00 A15 2", "3:00 B12 2", "3:30 A23 5", "4:30 A26 5", "4:30 GOAL: A15, B12, A23, A26"],
  ["G13", "3:00 A15 2", "3:30 A23 2", "3:30 B12 2", "4:00 A26 2", "4:30 GOAL: A23, B12, A26", "4:45 GOAL: A23, B12"],
  ["G14", "3:00 A15 2", "3:30 A23 2", "3:30 B12 2", "4:30 A26 2", "4:30 GOAL: A23, B12, A26"],
  ["H1, captain's choice", "3:00 A15 2", "3:00 B12 2", "3:00 A23 2", "4:30 GOAL: A15, B12"],
  ["H2", "3:00 A15 2", "3:00 B12 2", "3:00 A23 5", "4:30 GOAL: A15, B12, A23"],
  ["H3, captain's choice", "3:00 A15 2", "3:00 B12 5", "3:00 A23 2", "3:30 GOAL: B12, A23"],
  ["H4", "3:00 A15 2", "3:00 B12 5", "3:00 A23 5", "4:30 GOAL: B12, A23"],
  ["H5", "3:00 A15 5", "3:00 B12 2", "3:00 A23 2", "4:30 GOAL: A15, B12, A23"],
  ["H6, captain's choice", "3:00 A15 2+2", "3:00 B12 2", "3:00 A23 2", "4:30 GOAL: A15 to 6:30, B12, A23"],
  ["H7, captain's choice", "3:00 A15 2", "3:00 B12 2", "3:00 A23 2+2", "4:30 GOAL: A15, B12, A23 to 6:30"],
  ["H8, captain's choice", "3:00 A15 2", "3:00 B12 2", "3:00 A23 2", "3:00 A6 2", "4:00 GOAL: A15, B12, A6", "4:30 GOAL: A15, B12"],
  ["H9, captain's choice", "3:00 A15 5", "3:00 B12 2", "3:00 A23 2", "3:00 A6 2", "4:30 GOAL: A15, B12, A23"],
  ["H10", "4:00 A15 2", "4:00 B12 2", "4:30 A23 2+2", "5:00 GOAL: A15, B12, A23 to 7:00"],
];

/** Where the engine does not follow the table (see the header). The last entry is the box the book leaves after the goal. */
const LIMITS: readonly (readonly [example: Example, book: string])[] = [
  // The book: the half that cancels nothing is served from 3:00 by another player, and the goal ends it. A15 and B12 sit until 5:00. The table
  // gives this example no time for the goal; 4:30, the time of most of the others, is assumed.
  [["G15", "3:00 A15 2+2", "3:00 B12 2", "4:30 GOAL: A15 to 7:00, B12"], "A15 to 5:00, B12"],
  [["B1, both entered at 3:00", "3:00 A15 5", "3:00 A15 2", "4:30 GOAL: A15"], "A15, A15"],
  [["C6, both entered at 3:00", "3:00 A15 5", "3:00 A15 2", "4:00 A23 2", "4:30 GOAL: A15, A23"], "A15, A15"],
  [["E2, both entered at 3:00", "3:00 A15 5", "3:00 A15 2", "3:30 B12 2", "4:30 GOAL: A15, B12"], "A15, A15, B12"],
  [["G1, both entered at 3:00", "3:00 A15 5", "3:00 A15 2", "3:00 B12 2+2", "4:30 GOAL: A15, B12"], "A15, A15, B12"],
  // In these three the goal comes after 5:00, when the engine's minor is over. The book starts it at 8:00, when the major is over, so A15 is still
  // in the box after the goal: "A23 returns" (C7), "No Player returns" (E3), and in C9 "Captain's choice" of two minors that end together: A15 or
  // A23 stays, and A15 is the one written here.
  [["C7, both entered at 3:00", "3:00 A15 5", "3:00 A15 2", "7:30 A23 2", "8:30 GOAL: nobody"], "A15"],
  [["C9, both entered at 3:00", "3:00 A15 5", "3:00 A15 2", "8:00 A23 2", "9:00 GOAL: nobody"], "A15"],
  [["E3, both entered at 3:00", "3:00 A15 5", "3:00 A15 2", "7:30 B12 2", "8:00 GOAL: B12"], "A15, B12"],
  [["C8", "3:00 A15 5", "6:00 A23 2", "8:00 A15 2", "8:00 GOAL: A15"], "nobody"],
  [["E5", "3:00 A15 5", "6:00 B12 2", "8:00 A15 2", "8:00 GOAL: A15"], "nobody"],
];

const PENALTY: Record<string, string> = { "2": "minor", "2+2": "double_minor", "5": "major" };
const secondsOf = (clockTime: string): number => {
  const [minutes, seconds] = clockTime.split(":").map(Number);
  return minutes! * 60 + seconds!;
};
const boxIn = (text: string): string[] => (text === "nobody" ? [] : text.split(", ")).sort();

interface Line {
  at: number;
  event: Spec;
  /** After a goal: who is still in the box. */
  box?: string[];
}
function lineOf(text: string): Line {
  const [when, who, ...rest] = text.split(" ");
  const t = secondsOf(when!);
  if (who === "GOAL:") return { at: t, event: goal("H", t), box: boxIn(rest.join(" ")) };
  const cls = PENALTY[rest.join(" ")];
  if (cls === undefined) throw new Error(`not a penalty of the table: "${text}"`);
  return { at: t, event: card(who!.startsWith("A") ? "A" : "H", cls, t, { person: who }) };
}

/** Who the engine has in the box, said the way `wanted` says it: with the end for the players it gives an end for. */
function boxOf(state: PeriodState, wanted: readonly string[]): string[] {
  const timed = new Set(wanted.filter((w) => w.includes(" to ")).map((w) => w.split(" to ")[0]));
  return state.suspensions
    .map((s) => {
      const end = s.expiresAt!.elapsed;
      return timed.has(s.person) ? `${s.person} to ${Math.floor(end / 60)}:${String(end % 60).padStart(2, "0")}` : s.person!;
    })
    .sort();
}

/** Plays an example up to each goal, everything of that second included, and holds the box to the table. */
function play([, ...text]: Example): void {
  const asWritten = text.map(lineOf);
  // A penalty with the goal's own time may be entered before the goal or after it.
  const goalFirst = [...asWritten].sort((a, b) => a.at - b.at || Number(b.box !== undefined) - Number(a.box !== undefined));
  for (const lines of [asWritten, goalFirst]) {
    for (const { at, box } of lines) {
      if (box === undefined) continue;
      const state = fold(DEFAULT, [start, ...lines.filter((line) => line.at <= at).map((line) => line.event)]);
      expect(boxOf(state, box)).toEqual(box);
    }
  }
}

describe("IH-SU-1 Appendix IV Table 14, every example", () => {
  it.each(TABLE_14.map((example): [string, Example] => [example[0], example]))("IH-SU-1 Table 14 %s", (_id, example) => {
    expect.hasAssertions();
    play(example);
  });

  it.each(LIMITS.map(([example, book]): [string, Example, string] => [example[0], example, book]))(
    "IH-SU-1 limit: Table 14 %s is not what the engine does",
    (_id, example, book) => {
      play(example);
      // The last line's box is the engine's, and it is not the book's. A limit that is lifted belongs in the table above.
      expect(lineOf(example[example.length - 1]!).box).not.toEqual(boxIn(book));
    },
  );
});

it("IH-SU-1 the tables above hold the rows they should", () => {
  expect({
    strength: STRENGTH.length,
    shared: SHARED.length,
    sameInstant: SAME_INSTANT.length,
    doubleMinor: DOUBLE_MINOR.length,
    table14: TABLE_14.length,
    limits: LIMITS.length,
  }).toEqual({ strength: 28, shared: 5, sameInstant: 3, doubleMinor: 15, table14: 60, limits: 10 });
  // 2 + 2 + 9 + 4 + 6 + 15 + 15 + 10 examples, A1 to H10: each is in one of the two tables.
  const ids = new Set([...TABLE_14, ...LIMITS.map(([example]) => example)].map(([id]) => id.split(",")[0]));
  const sizes = { A: 2, B: 2, C: 9, D: 4, E: 6, F: 15, G: 15, H: 10 };
  const all = Object.entries(sizes).flatMap(([group, n]) => Array.from({ length: n }, (_, i) => `${group}${i + 1}`));
  expect([...ids].sort()).toEqual([...all].sort());
  expect(all.length).toBe(63);
});
