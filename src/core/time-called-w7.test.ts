// W7a engine Task 8 — Time called: the kernel's `core.time_called` (plan 2026-12-03-w7a-americano-mexicano-engine.md, batch
// B4). Rows proved here live in rules/cross-sport.md: X-AM-11 (Time called on the five sports' timed matches ends the game at
// the target or Time, whichever first; the score stands; level is a draw; 0–0 is valid; then only its void, finalize or a
// note) and X-DR-1 as amended by it (a level score at Time is a draw for every sport with an americano points entry).
// Rulebook rulebook-W7-americano-mexicano-ladder.md RB7-T2, T3, T4, T7, T8; OWNER 312, 319, 323; design §10 designer's calls
// 25 (Time only on a match whose cfg is flagged `timed`; refused elsewhere and on generic win_loss) and 26 (after Time only
// its own undo, `core.finalize` and `core.note`; everything else `time_called_final`).
//
// Expected values are the rule's, never this code's: who wins is the side with more points at Time (RB7-T2), level is a
// draw (RB7-T3, X-DR-1), 0–0 is a draw (RB7-T4); every points figure is the script's own arithmetic in
// americano-scripts.testkit.ts (RB7-S2's unit), and the refusal codes are the design's (§10 calls 25, 26).
//
// differential: today core.time_called is INVALID_EVENT for every sport (not a core type). At 94f57e0 the kernel had no such
// type, so `validateCoreEvent` refused it as any unknown `core.*` type; the test "differential: an unknown core type is
// INVALID_EVENT …" below asserts exactly that refusal, today, on a type the kernel still does not declare.
import { describe, expect, it } from "vitest";
import {
  AM_AWAY,
  AM_HOME,
  americanoCfgOf,
  americanoScriptsOf,
  mirrored,
  timeScriptsOf,
  type TimeScripts,
} from "../competition/americano-scripts.testkit.ts";
import type { AnySportModule, ModuleEvent } from "../sport/module.ts";
import { builtinModules } from "../sports/index.ts";
import { forEachSport } from "../testkit/for-each-sport.ts";
import { lineupFromCatalog, makeEnvelope } from "../testkit/helpers.ts";
import { EngineError } from "./errors.ts";
import {
  CORE_EVENT_SCHEMAS,
  admitsLineupEvents,
  deciderPending,
  foldMatchWithStoppage,
  forfeitAdmission,
  isKernelOwnedEventType,
  kernelOwnsEvent,
  outcomeOf,
  settleApplies,
  settleOffered,
  summaryOf,
  type EventEnvelope,
} from "./events.ts";
import { matchEndFacts, pendingEndingSanction } from "./sanction-ending.ts";
import { FORFEIT_REASONS, StageKind, type MatchOutcome } from "./types.ts";

// ------------------------------------------------------------------------------------------------------------ helpers

type Ev = ModuleEvent & { readonly voids?: string };
const TIME: Ev = { type: "core.time_called", payload: {} };
const NOTE: Ev = { type: "core.note", payload: { text: "a note" } };
const FINALIZE: Ev = { type: "core.finalize", payload: {} };
const voidOf = (seq: number): Ev => ({ type: "core.void", payload: {}, voids: `e-${seq}` });

/** The ledger: seq from 1, ids `e-1`, `e-2`, … */
const ledger = (events: readonly Ev[]): EventEnvelope[] => events.map((ev, i) => makeEnvelope(i + 1, ev, ev.voids));
const lineupsOf = (m: AnySportModule) => ({ home: lineupFromCatalog(m.positions, AM_HOME), away: lineupFromCatalog(m.positions, AM_AWAY) });
/** The cfg a timed americano/mexicano fixture is played under: the rules, flagged `timed` (designer's call I7). */
const timedCfg = (m: AnySportModule, rules: Readonly<Record<string, unknown>>): unknown => americanoCfgOf(m, { rules: { ...rules, timed: true } });

/** The kernel's fold of `events`; `strictFrom` = the seq the write path judges from (absent = a replay). */
function fold(m: AnySportModule, cfg: unknown, events: readonly Ev[], strictFrom?: number) {
  return foldMatchWithStoppage(m as never, cfg as never, lineupsOf(m), ledger(events), strictFrom === undefined ? undefined : { strictFromSeq: strictFrom });
}
/** The write path: every event of `events` judged as new (a pad recording them one by one). */
const write = (m: AnySportModule, cfg: unknown, events: readonly Ev[]) => fold(m, cfg, events, 1);

function refusal(fn: () => unknown): EngineError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EngineError) return e;
    throw e;
  }
  throw new Error("expected an EngineError, none was thrown");
}
const dataOf = (e: EngineError): Record<string, unknown> => (e.data ?? {}) as Record<string, unknown>;

/** Each sport that declares an americano points entry, with its Time scripts; returns how many it visited. */
function eachDeclaring(fn: (m: AnySportModule, s: TimeScripts) => void): number {
  let n = 0;
  forEachSport(({ module }) => {
    if (module.americano === undefined) return;
    fn(module, timeScriptsOf(module.key));
    n++;
  });
  return n;
}
/** Each sport that declares none. */
function eachUndeclared(fn: (m: AnySportModule) => void): number {
  let n = 0;
  forEachSport(({ module }) => {
    if (module.americano !== undefined) return;
    fn(module);
    n++;
  });
  return n;
}

const DRAW: MatchOutcome = { kind: "draw" };
const winBy = (winner: string, loser: string): MatchOutcome => ({ kind: "win", winner, loser, method: "time_called" });
/** RB7-T2/T3: the side with more points at Time wins; level is a draw. The rule, stated on the points. */
const ruleOutcome = (p: { home: number; away: number }): MatchOutcome =>
  p.home === p.away ? DRAW : p.home > p.away ? winBy(AM_HOME, AM_AWAY) : winBy(AM_AWAY, AM_HOME);

// -------------------------------------------------------------------------------------------------- the event itself

describe("X-AM-11 RB7-T8 core.time_called is a kernel event", () => {
  it("X-AM-11 empty case first: Time before core.start is WRONG_PHASE (5)", () => {
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      expect(refusal(() => write(m, cfg, [TIME])).code, `${m.key}: Time on an empty ledger`).toBe("WRONG_PHASE");
      // a Start that was voided is no Start: still nothing to call Time on
      expect(refusal(() => write(m, cfg, [s.lead.events[0]!, voidOf(1), TIME])).code, `${m.key}: after a voided Start`).toBe("WRONG_PHASE");
      // and replay judges it the same: the phase is the ledger's, not the cfg's
      expect(refusal(() => fold(m, cfg, [TIME])).code, `${m.key}: replay`).toBe("WRONG_PHASE");
    });
    expect(n).toBe(5);
  });

  it("X-AM-11 differential: an unknown core type is INVALID_EVENT for every sport (what core.time_called was at 94f57e0) (11)", () => {
    const n = forEachSport(({ module }) => {
      const cfg = module.key === "generic" ? module.configSchema.parse(module.variants.score) : module.configSchema.parse({});
      const e = refusal(() => fold(module, cfg, [{ type: "core.start", payload: {} }, { type: "core.time_out", payload: {} }]));
      expect(e.code, module.key).toBe("INVALID_EVENT");
      expect(e.message, module.key).toMatch(/unknown core event type "core\.time_out"/);
    });
    expect(n).toBe(builtinModules.length);
  });

  it("X-AM-11 the payload is a strict {}, the kernel owns the type, and the type is not play", () => {
    const schema = CORE_EVENT_SCHEMAS["core.time_called"];
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ home: 3 }).success, "no score travels with Time: the kernel reads the score played").toBe(false);
    expect(isKernelOwnedEventType("core.time_called")).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------- the score stands

describe("X-AM-11 X-DR-1 RB7-T2/T3/T4 at Time the score stands", () => {
  it("X-AM-11 X-DR-1 RB7-T4 Time at 0–0 is a draw, the time call recording 0–0 (5)", () => {
    const n = eachDeclaring((m, s) => {
      const events: Ev[] = [s.lead.events[0]!, TIME];
      const folded = write(m, timedCfg(m, s.rules), events);
      expect(outcomeOf(m as never, folded), m.key).toEqual(DRAW);
      expect(folded.timeCall, m.key).toMatchObject({ eventId: "e-2", home: 0, away: 0 });
      expect(m.outcome(folded.state as never), `${m.key}: the module never saw the Time`).toBeNull();
    });
    expect(n).toBe(5);
  });

  it("X-AM-11 RB7-T2 a leader at Time wins on the score played, method time_called; the same play mirrored wins for the other pair (5 × 2)", () => {
    let cases = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      const home = write(m, cfg, [...s.lead.events, TIME]);
      expect(home.timeCall, m.key).toMatchObject(s.lead.points);
      expect(outcomeOf(m as never, home), m.key).toEqual(winBy(AM_HOME, AM_AWAY));
      const away = write(m, cfg, [...mirrored(s.lead.events), TIME]);
      expect(away.timeCall, `${m.key} mirrored`).toMatchObject({ home: s.lead.points.away, away: s.lead.points.home });
      expect(outcomeOf(m as never, away), `${m.key} mirrored`).toEqual(winBy(AM_AWAY, AM_HOME));
      cases += 2;
    });
    expect(n).toBe(5);
    expect(cases).toBe(10);
  });

  it("X-AM-11 X-DR-1 RB7-T3 a level score at Time is a draw (badminton 15–15, table tennis 5–5, tennis 3–3 games, carrom 7–7, generic 4–4), and supportsDraws(cfg, americano) is unchanged by the flag (5)", () => {
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      expect(s.level.points.home, `${m.key}: the script is level`).toBe(s.level.points.away);
      const folded = write(m, cfg, [...s.level.events, TIME]);
      expect(folded.timeCall, m.key).toMatchObject(s.level.points);
      expect(outcomeOf(m as never, folded), m.key).toEqual(DRAW);
      // the time-called draw is the table's to pay; whether the SPORT stands a draw is untouched (ruling 312; tennis stands none)
      expect(m.supportsDraws(cfg as never, "americano"), m.key).toBe(m.supportsDraws(americanoCfgOf(m, { rules: s.rules }) as never, "americano"));
    });
    expect(n).toBe(5);
    const tennis = builtinModules.find((m) => m.key === "tennis")!;
    expect(tennis.supportsDraws(timedCfg(tennis, {}) as never, "americano"), "tennis stands no draw of its own").toBe(false);
  });

  it("X-AM-11 X-DR-1 Review Focus 3: tennis at 6–6 with the tie-break at 3–2 is level in games, so Time there is a draw", () => {
    const tennis = builtinModules.find((m) => m.key === "tennis")!;
    const script = americanoScriptsOf("tennis").find((s) => s.name.startsWith("defaults: 6–6, tie-break 3–2"))!;
    expect(script.points).toEqual({ home: 6, away: 6 });
    const folded = write(tennis, timedCfg(tennis, script.rules), [...script.events, TIME]);
    expect(folded.timeCall).toMatchObject({ home: 6, away: 6 });
    expect(outcomeOf(tennis as never, folded)).toEqual(DRAW);
  });
});

// ---------------------------------------------------------------------------------------- the target or Time, first

describe("X-AM-11 RB7-T7 the target under the resolved cfg or Time, whichever comes first", () => {
  it("X-AM-11 RB7-T7 under the stage rule the play reaches the target and decides, so a later Time is ALREADY_DECIDED; under the defaults the same play ends one game only and Time at 0–0 in the next wins on the sum (5 × 2)", () => {
    let cases = 0;
    const n = eachDeclaring((m, s) => {
      const short = timedCfg(m, s.target.rules);
      const decided = write(m, short, s.target.events);
      expect(m.outcome(decided.state as never), `${m.key}: the target decides under the stage rule`).not.toBeNull();
      const late = refusal(() => write(m, short, [...s.target.events, TIME]));
      expect(late.code, `${m.key}: Time after the target`).toBe("ALREADY_DECIDED");
      // guarantee 4's own refusal: the match was decided by play, not by a Time
      expect(dataOf(late).reason, m.key).toBeUndefined();
      cases++;
      const full = timedCfg(m, s.rules);
      const live = write(m, full, s.firstGame.events);
      expect(m.outcome(live.state as never), `${m.key}: the defaults leave the match live`).toBeNull();
      const timed = write(m, full, [...s.firstGame.events, TIME]);
      expect(timed.timeCall, `${m.key}: the points are the sum played (X-AM-10)`).toMatchObject(s.firstGame.points);
      expect(outcomeOf(m as never, timed), m.key).toEqual(ruleOutcome(s.firstGame.points));
      cases++;
    });
    expect(n).toBe(5);
    expect(cases).toBe(10);
  });
});

// ---------------------------------------------------------------------------------------------- timed matches only

describe("X-AM-11 designer's call 25 (I7): Time only on a timed match of a sport with a points entry", () => {
  it("X-AM-11 a cfg not flagged timed refuses Time: INVALID_EVENT time_called_not_timed naming the sport (5)", () => {
    const n = eachDeclaring((m, s) => {
      const e = refusal(() => write(m, americanoCfgOf(m, { rules: s.rules }), [...s.lead.events, TIME]));
      expect(e.code, m.key).toBe("INVALID_EVENT");
      expect(dataOf(e), m.key).toMatchObject({ reason: "time_called_not_timed", sport: m.key });
    });
    expect(n).toBe(5);
  });

  it("X-AM-11 RB7-S5 generic win_loss, even flagged timed, has no points unit: INVALID_EVENT time_called_unsupported", () => {
    const generic = builtinModules.find((m) => m.key === "generic")!;
    const cfg = generic.configSchema.parse({ resultMode: "win_loss", allowDraws: true, timed: true });
    const e = refusal(() => write(generic, cfg, [{ type: "core.start", payload: {} }, TIME]));
    expect(e.code).toBe("INVALID_EVENT");
    expect(dataOf(e)).toMatchObject({ reason: "time_called_unsupported", sport: "generic" });
  });

  it("X-AM-11 RB7-S3 the six sports with no points entry refuse Time as time_called_unsupported naming the sport, on a write AND on a replay (6)", () => {
    const n = eachUndeclared((m) => {
      const cfg = m.configSchema.parse({});
      for (const [mode, strictFrom] of [["write", 1], ["replay", undefined]] as const) {
        const e = refusal(() => fold(m, cfg, [{ type: "core.start", payload: {} }, TIME], strictFrom));
        expect(e.code, `${m.key} ${mode}`).toBe("INVALID_EVENT");
        expect(dataOf(e), `${m.key} ${mode}`).toMatchObject({ reason: "time_called_unsupported", sport: m.key });
      }
    });
    expect(n).toBe(builtinModules.length - 5);
    expect(n).toBe(6);
  });

  it("X-AM-11 a replay whose cfg has since lost the flag still folds the recorded Time (the flag is a write-path refusal) (5)", () => {
    const n = eachDeclaring((m, s) => {
      const untimed = americanoCfgOf(m, { rules: s.rules });
      const replayed = fold(m, untimed, [...s.lead.events, TIME]);
      expect(replayed.timeCall, m.key).toMatchObject(s.lead.points);
      expect(outcomeOf(m as never, replayed), m.key).toEqual(winBy(AM_HOME, AM_AWAY));
    });
    expect(n).toBe(5);
    // and generic win_loss likewise (review m5): its refusal (time_called_unsupported) is cfg-derived, the write path's only, so
    // a Time recorded while the cfg was `score` and replayed under win_loss still folds — 0–0 here, a draw (RB7-T4)
    const generic = builtinModules.find((m) => m.key === "generic")!;
    const winLoss = generic.configSchema.parse({ resultMode: "win_loss", allowDraws: true, timed: true });
    const ledgerOf: Ev[] = [{ type: "core.start", payload: {} }, TIME];
    const replayed = fold(generic, winLoss, ledgerOf);
    expect(replayed.timeCall).toMatchObject({ home: 0, away: 0 });
    expect(outcomeOf(generic as never, replayed)).toEqual(DRAW);
    expect(dataOf(refusal(() => write(generic, winLoss, ledgerOf))).reason, "the write path refuses the same ledger").toBe("time_called_unsupported");
  });

  it("X-AM-11 (plan's call) Time over an active abandon is refused: an abandoned match is not a timed result (5)", () => {
    let wrongPhase = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      const abandoned = [...s.lead.events, { type: "core.abandon", payload: { reason: "rain" } }];
      const decidedByAbandon = m.outcome(write(m, cfg, abandoned).state) !== null;
      const e = refusal(() => write(m, cfg, [...abandoned, TIME]));
      // a sport whose abandon decides answers guarantee 4 first; one whose abandon holds nothing is refused by the phase
      expect(e.code, m.key).toBe(decidedByAbandon ? "ALREADY_DECIDED" : "WRONG_PHASE");
      if (!decidedByAbandon) wrongPhase++;
      // the void of the abandon reopens play, and Time is admitted again
      expect(write(m, cfg, [...abandoned, voidOf(abandoned.length), TIME]).timeCall, m.key).toMatchObject(s.lead.points);
    });
    expect(n).toBe(5);
    expect(wrongPhase, "the abandon guard itself was reached").toBeGreaterThan(0);
  });
});

// ------------------------------------------------------------------------------------------------------ Time is final

/** One payload per core type swept after a Time: every key of CORE_EVENT_SCHEMAS except the three admitted (F11). */
const slot = (personId: string) => ({ personId, slot: "bench", orderNo: 99 });
const SWEPT_PAYLOADS: Readonly<Record<string, unknown>> = {
  "core.start": {},
  "core.forfeit": { by: AM_HOME, reason: "withdrew" },
  "core.abandon": { reason: "rain" },
  "core.award": { person: "am-home-p1", key: "motm" },
  "core.suspend": {},
  "core.resume": {},
  "core.settle": { winner: AM_HOME, method: "organiser" },
  "core.lineup.substitution": { side: AM_HOME, off: "x", on: slot("y") },
  "core.lineup.replacement": { side: AM_HOME, off: "x", on: slot("y"), exemption: "concussion" },
  "core.lineup.position": { side: AM_HOME, personId: "x", positionKey: "P" },
  "core.lineup.retirement": { side: AM_HOME, personId: "x" },
  "core.lineup.entry": { side: AM_HOME, on: slot("y") },
  "core.time_called": {},
};
/** Design §10 call 26: after Time only its own undo, the finalize and a note. */
const ADMITTED_AFTER_TIME = ["core.void", "core.finalize", "core.note"] as const;

/** The two Times a match can end on: level (a draw) and a leader (a win). */
const timedEnds = (s: TimeScripts): readonly (readonly [string, readonly Ev[]])[] => [
  ["level", [...s.level.events, TIME]],
  ["lead", [...s.lead.events, TIME]],
];

/** The candidate's refusal on the write path, after `before` (which must fold). */
function refusedAfter(m: AnySportModule, cfg: unknown, before: readonly Ev[], candidate: Ev): EngineError {
  return refusal(() => fold(m, cfg, [...before, candidate], before.length + 1));
}

describe("X-AM-11 designer's call 26 (I5): Time is final", () => {
  it("X-AM-11 every core type but the three a Time admits is refused time_called_final (or its own earlier refusal), after a level and after a winning Time; the sweep covers every other key of CORE_EVENT_SCHEMAS (5 × 2 × 13)", () => {
    const keys = Object.keys(CORE_EVENT_SCHEMAS);
    const swept = keys.filter((k) => !(ADMITTED_AFTER_TIME as readonly string[]).includes(k));
    expect(Object.keys(SWEPT_PAYLOADS).sort(), "a payload for every swept key, and nothing else").toEqual([...swept].sort());
    expect(swept.length, "R25: every key but the three admitted").toBe(keys.length - 3);
    const bad: string[] = [];
    let checked = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      for (const [end, before] of timedEnds(s)) {
        for (const type of swept) {
          const e = refusedAfter(m, cfg, before, { type, payload: SWEPT_PAYLOADS[type] });
          // a sport that declares no lineup policy refuses a lineup event before any state is judged (owner ruling 2026-10-15)
          const earlier = type.startsWith("core.lineup.") && !admitsLineupEvents(m) ? "LINEUP_NOT_SUPPORTED" : null;
          const got = earlier !== null ? e.code : `${e.code}:${String(dataOf(e).reason)}`;
          const want = earlier ?? "ALREADY_DECIDED:time_called_final";
          if (got !== want) bad.push(`${m.key} ${end} ${type}: ${got}, want ${want}`);
          checked++;
        }
      }
    });
    expect(bad).toEqual([]);
    expect(n).toBe(5);
    expect(checked).toBe(5 * 2 * (keys.length - 3));
  }, 20_000);

  it("X-AM-11 a sport event, a second Time, core.forfeit of every reason (withdrew too), settle, abandon, award and a void of an earlier event are each time_called_final (5 × 2)", () => {
    const bad: string[] = [];
    let checked = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      for (const [end, before] of timedEnds(s)) {
        const candidates: (readonly [string, Ev])[] = [
          ["a sport event", s.lead.events[1]!],
          ["a second Time", TIME],
          ...FORFEIT_REASONS.map((reason) => [`core.forfeit ${reason}`, { type: "core.forfeit", payload: { by: AM_AWAY, reason } }] as const),
          ["a double walkover", { type: "core.forfeit", payload: { by: "both", reason: "walkover" } }],
          ["core.settle", { type: "core.settle", payload: { winner: AM_AWAY, method: "lot" } }],
          ["core.abandon", { type: "core.abandon", payload: { reason: "rain" } }],
          ["core.award", { type: "core.award", payload: { person: "am-away-p1", key: "motm" } }],
          // e-2 is the first sport event of the play, recorded before the Time
          ["a void of an earlier sport event", voidOf(2)],
          // a void of an event recorded AFTER the Time (a note) is refused too: only the Time's own void is admitted
        ];
        for (const [what, candidate] of candidates) {
          const e = refusedAfter(m, cfg, before, candidate);
          const got = `${e.code}:${String(dataOf(e).reason)}`;
          if (got !== "ALREADY_DECIDED:time_called_final") bad.push(`${m.key} ${end} ${what}: ${got} (${e.message})`);
          checked++;
        }
        const noted = [...before, NOTE];
        const e = refusedAfter(m, cfg, noted, voidOf(noted.length));
        if (`${e.code}:${String(dataOf(e).reason)}` !== "ALREADY_DECIDED:time_called_final") bad.push(`${m.key} ${end} a void of a note after Time: ${e.code}`);
        checked++;
      }
    });
    expect(bad).toEqual([]);
    expect(n).toBe(5);
    expect(checked).toBe(5 * 2 * (2 + FORFEIT_REASONS.length + 1 + 3 + 1 + 1));
  });

  it("X-AM-11 core.finalize and core.note are admitted after Time and move nothing; the kernel owns that finalize; settleApplies and settleOffered(americano) answer false (5 × 2)", () => {
    let cases = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      for (const [end, before] of timedEnds(s)) {
        const timed = write(m, cfg, before);
        const after = write(m, cfg, [...before, NOTE, FINALIZE]);
        expect(outcomeOf(m as never, after), `${m.key} ${end}`).toEqual(outcomeOf(m as never, timed));
        expect(after.timeCall, `${m.key} ${end}`).toEqual(timed.timeCall);
        expect(kernelOwnsEvent(m as never, makeEnvelope(99, FINALIZE), { state: timed.state, settled: false, timeCalled: true }), `${m.key} ${end}: finalize`).toBe(true);
        // without the time call the module would be handed a finalize of an undecided match, which it refuses
        expect(kernelOwnsEvent(m as never, makeEnvelope(99, FINALIZE), { state: timed.state, settled: false, timeCalled: false }), `${m.key} ${end}: no Time`).toBe(false);
        const facts = { outcome: outcomeOf(m as never, timed), abandoned: false, state: timed.state, timeCalled: true };
        expect(settleApplies(m as never, facts), `${m.key} ${end}: settleApplies`).toBe(false);
        expect(settleOffered(m as never, "americano", facts), `${m.key} ${end}: settleOffered`).toBe(false);
        cases++;
      }
    });
    expect(n).toBe(5);
    expect(cases).toBe(10);
  });
});

// -------------------------------------------------------------------------------------------------- void and stoppage

describe("X-AM-11 the void of the Time reopens play; a stoppage takes a Time", () => {
  it("X-AM-11 X-DR-1 the void of the Time leaves no outcome and play continues; a new Time decides by the new score (5)", () => {
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      const timed = [...s.lead.events, TIME];
      const reopened = [...timed, voidOf(timed.length)];
      const r = write(m, cfg, reopened);
      expect(r.timeCall, m.key).toBeNull();
      expect(outcomeOf(m as never, r), m.key).toBeNull();
      // the other pair plays the same points back: level, so the new Time is a draw on the new sum
      const again = write(m, cfg, [...reopened, ...mirrored(s.lead.events.slice(1)), TIME]);
      const sum = s.lead.points.home + s.lead.points.away;
      expect(again.timeCall, m.key).toMatchObject({ eventId: `e-${reopened.length + s.lead.events.length}`, home: sum, away: sum });
      expect(outcomeOf(m as never, again), m.key).toEqual(DRAW);
    });
    expect(n).toBe(5);
  });

  it("X-AM-11 core.suspend then Time: admitted in the stoppage, the match decided and the stoppage closed (5)", () => {
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      const suspended = write(m, cfg, [...s.lead.events, { type: "core.suspend", payload: { reason: "court needed" } }]);
      expect(suspended.stoppage, m.key).not.toBeNull();
      const folded = write(m, cfg, [...s.lead.events, { type: "core.suspend", payload: { reason: "court needed" } }, TIME]);
      expect(outcomeOf(m as never, folded), m.key).toEqual(winBy(AM_HOME, AM_AWAY));
      expect(folded.stoppage, `${m.key}: a decided match awaits no restart`).toBeNull();
    });
    expect(n).toBe(5);
  });
});

// ------------------------------------------------------------------------------------------------------- I6 readers

/** The headline after Time, per sport × end, written out from the scripts (americano-scripts.testkit.ts): the score played, never
 *  the module's own summary of the overlay (the code under test). Carrom's headline counts games, and the Time falls inside game 1
 *  (carrom.ts summary), so it reads 0 — 0: the pad leads with the detail on a time-called carrom match (pr-body, PR B). */
const TIME_HEADLINES: Readonly<Record<string, { level: string; lead: string }>> = {
  badminton: { level: "0 — 0 (15–15)", lead: "0 — 0 (10–7)" },
  carrom: { level: "0 — 0", lead: "0 — 0" },
  generic: { level: "4 — 4", lead: "9 — 4" }, // the running tally the Time stood on (final review I1)
  tabletennis: { level: "0 — 0 (5–5)", lead: "0 — 0 (7–4)" },
  tennis: { level: "0 — 0 · 3–3", lead: "0 — 0 · 4–2" },
};

describe("X-AM-11 the readers of a fold read the time call (I6)", () => {
  it("X-AM-11 X-DR-1 after Time: matchEndFacts is decided, no ending sanction is pending, no decider is owed, and summaryOf lays the outcome over the score played, for a win and a draw (5 × 2)", () => {
    let cases = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      for (const [end, before, points] of [["level", [...s.level.events, TIME], s.level.points], ["lead", [...s.lead.events, TIME], s.lead.points]] as const) {
        const events = ledger(before);
        const folded = write(m, cfg, before);
        const facts = matchEndFacts(m as never, folded, events);
        expect(facts.decided, `${m.key} ${end}: matchEndFacts`).toBe(true);
        expect(pendingEndingSanction(m, events, facts), `${m.key} ${end}`).toBeNull();
        expect(deciderPending(m as never, folded), `${m.key} ${end}`).toBe(false);
        const want = ruleOutcome(points);
        expect(outcomeOf(m as never, folded), `${m.key} ${end}`).toEqual(want);
        const summary = summaryOf(m as never, folded);
        expect(summary.headline, `${m.key} ${end}: the score played`).toBe(TIME_HEADLINES[m.key]![end]);
        expect(summary.perSide.map((p) => p.entrantId), `${m.key} ${end}`).toEqual([AM_HOME, AM_AWAY]);
        cases++;
      }
    });
    expect(n).toBe(5);
    expect(cases).toBe(10);
  });
});

// ----------------------------------------------------------------------------------------- fix round 1 (review C1, C2, m3, m6)

describe("X-AM-11 the table ranks a Time's result in every stage kind (review C2)", () => {
  it("X-AM-11 X-DR-1 standingsDelta ranks a time-called win (won 1 / lost 1) and a time-called draw (drawn 1 each) in every stage kind, for each sport with an americano points entry; volleyball, with no entry, still refuses an ordinary draw and stands none (5 × 2 × stage kinds)", () => {
    const kinds = StageKind.options;
    let checked = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      for (const [end, before] of timedEnds(s)) {
        const folded = write(m, cfg, before);
        const outcome = outcomeOf(m as never, folded)!;
        for (const kind of kinds) {
          const [home, away] = m.standingsDelta(outcome, cfg, { kind }, folded.state);
          expect([home.entrantId, away.entrantId], `${m.key} ${end} ${kind}`).toEqual([AM_HOME, AM_AWAY]);
          expect([home.played, away.played], `${m.key} ${end} ${kind}`).toEqual([1, 1]);
          const wdl = (d: typeof home) => [d.won, d.drawn, d.lost];
          if (end === "level") expect([wdl(home), wdl(away)], `${m.key} ${end} ${kind}`).toEqual([[0, 1, 0], [0, 1, 0]]);
          else expect([wdl(home), wdl(away)], `${m.key} ${end} ${kind}`).toEqual([[1, 0, 0], [0, 0, 1]]);
          checked++;
        }
      }
    });
    expect(n).toBe(5);
    expect(checked).toBe(5 * 2 * kinds.length);
    // an ordinary draw is still refused where the sport stands none and declares no points entry: volleyball (set kernel)
    const volleyball = builtinModules.find((m) => m.key === "volleyball")!;
    const vcfg = volleyball.configSchema.parse({});
    const vstate = fold(volleyball, vcfg, [{ type: "core.start", payload: {} }]).state;
    expect(() => volleyball.standingsDelta(DRAW, vcfg as never, { kind: "league" } as never, vstate as never)).toThrow(/cannot rank outcome "draw"/);
    expect(volleyball.supportsDraws(vcfg as never, "league")).toBe(false);
  });
});

describe("X-AM-11 readers take an absent timeCall as no Time (review m3)", () => {
  it("X-AM-11 outcomeOf, summaryOf and matchEndFacts answer the same for timeCall undefined as for null (5)", () => {
    const n = eachDeclaring((m, s) => {
      const events = [...s.lead.events];
      const folded = write(m, timedCfg(m, s.rules), events);
      const asNull = { ...folded, timeCall: null };
      const asUndefined = { ...folded, timeCall: undefined } as unknown as typeof asNull;
      expect(outcomeOf(m as never, asUndefined), m.key).toEqual(outcomeOf(m as never, asNull));
      expect(summaryOf(m as never, asUndefined), m.key).toEqual(summaryOf(m as never, asNull));
      expect(matchEndFacts(m as never, asUndefined, ledger(events)), m.key).toEqual(matchEndFacts(m as never, asNull, ledger(events)));
      expect(matchEndFacts(m as never, asNull, ledger(events)).decided, `${m.key}: live`).toBe(false);
    });
    expect(n).toBe(5);
    // a module whose state keeps no `outcome` field (summaryOf's refusal when it must overlay one): absent reads as no Time, so
    // its own summary is returned as is, never the overlay's refusal
    const bare = { summary: (st: { n: number }) => ({ n: st.n }) as never, outcome: () => null };
    const facts = { state: { n: 7 }, settlement: null, levelWithdrawal: null, timeCall: undefined } as unknown as Parameters<typeof summaryOf<{ n: number }>>[1];
    expect(summaryOf(bare, facts)).toEqual({ n: 7 });
  });
});

describe("X-AM-11 the forfeit dialog offers nothing after Time (review m6)", () => {
  it("X-AM-11 forfeitAdmission with timeCalled answers over, no reason, no double walkover; without it the module's live phase still offers forfeits, each of which the fold then refuses time_called_final (5 × 2)", () => {
    let cases = 0;
    const n = eachDeclaring((m, s) => {
      const cfg = timedCfg(m, s.rules);
      for (const [end, before] of timedEnds(s)) {
        const folded = write(m, cfg, before);
        const facts = { playRecorded: true };
        expect(forfeitAdmission(m as never, folded.state, { ...facts, timeCalled: true }), `${m.key} ${end}`).toEqual({ phase: "over", reasons: [], both: false });
        // the module never saw the Time: without the fact its own phase is live and offers what the guard refuses
        const unaware = forfeitAdmission(m as never, folded.state, facts);
        expect(unaware.reasons.length, `${m.key} ${end}: the module alone offers a forfeit`).toBeGreaterThan(0);
        for (const reason of unaware.reasons) {
          const e = refusedAfter(m, cfg, before, { type: "core.forfeit", payload: { by: AM_AWAY, reason } });
          expect(`${e.code}:${String(dataOf(e).reason)}`, `${m.key} ${end} ${reason}`).toBe("ALREADY_DECIDED:time_called_final");
        }
        // absent reads as no Time: the same answer as the module alone
        expect(forfeitAdmission(m as never, folded.state, { ...facts, timeCalled: false }), `${m.key} ${end}`).toEqual(unaware);
        cases++;
      }
    });
    expect(n).toBe(5);
    expect(cases).toBe(10);
  });
});

describe("X-AM-11 generic shows and ranks a Time over a running tally on that tally (final review I1)", () => {
  it("X-AM-11 generic score: a 9–4 Time win reads 9 — 4 and ranks for 9 / against 4; a 4–4 Time draw reads 4 — 4 and ranks 4 / 4; a live tally and a result card are unchanged", () => {
    const generic = builtinModules.find((m) => m.key === "generic")!;
    const s = timeScriptsOf("generic");
    const cfg = timedCfg(generic, s.rules);
    const rank = (before: Ev[]) => {
      const folded = write(generic, cfg, before);
      const outcome = outcomeOf(generic as never, folded)!;
      return {
        headline: summaryOf(generic as never, folded).headline,
        metrics: generic.standingsDelta(outcome, cfg as never, { kind: "league" } as never, folded.state as never).map((d) => d.metrics),
      };
    };
    expect(rank([...s.lead.events, TIME])).toEqual({
      headline: "9 — 4",
      metrics: [{ for: 9, against: 4, diff: 5 }, { for: 4, against: 9, diff: -5 }],
    });
    expect(rank([...s.level.events, TIME])).toEqual({
      headline: "4 — 4",
      metrics: [{ for: 4, against: 4, diff: 0 }, { for: 4, against: 4, diff: 0 }],
    });
    // the same tally with no Time: live, the tally as it runs (the pre-W7a line)
    expect(summaryOf(generic as never, write(generic, cfg, [...s.lead.events])).headline).toBe("9 — 4");
    // a result card over a tally: the card, as before
    const carded = [...s.lead.events, { type: "generic.result", payload: { p1Score: 21, p2Score: 18 } }];
    expect(rank(carded)).toEqual({ headline: "21 — 18", metrics: [{ for: 21, against: 18, diff: 3 }, { for: 18, against: 21, diff: -3 }] });
    // a settle over an abandoned tally (no Time) ranks as before W7a: no score played on the card, 0–0
    const settled = [...s.lead.events, { type: "core.abandon", payload: { reason: "weather" } }, { type: "core.settle", payload: { winner: AM_HOME, method: "lot" } }];
    expect(rank(settled).metrics).toEqual([{ for: 0, against: 0, diff: 0 }, { for: 0, against: 0, diff: 0 }]);
  });
});
