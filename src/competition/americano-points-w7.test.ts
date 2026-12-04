// W7a engine Task 7 — the per-sport americano/mexicano points table, any variant and any stage rules (plan
// 2026-12-03-w7a-americano-mexicano-engine.md, batch B4). Rows proved here live in rules/cross-sport.md: X-AM-9 (the
// points unit, from the sport's own table entry; no entry or generic win_loss is refused) and X-AM-10 (no variant added or
// defaulted; the entry reads any declared variant and any stage rules, summing every game or set played). Rulebook
// rulebook-W7-americano-mexicano-ladder.md RB7-S2 to RB7-S5, S8; OWNER 307, 321, 329; designer's call I7 (`timed`).
//
// Expected values are the sport's rule, never this code's: the five sports and their units are RB7-S2's table (badminton
// rally points, table tennis points, tennis GAMES, carrom points, generic `score` the score), every expected sum is the
// script's own arithmetic in americano-scripts.testkit.ts, and the variant names are the five modules' maps as they stood
// at 94f57e0, before W7a (OWNER 329: no variant is added).
//
// differential: the S3 sweep's `expect(declaring).toEqual(S2_SPORTS)` reds on a tree where no module declares an entry —
// before W7a only generic's state carried a score at all (design §5.1, FX-G10), and the americano panel read it for every sport.
import { describe, expect, it } from "vitest";
import { EngineError } from "../core/errors.ts";
import { timeCallAdmitted, timedFlag } from "../core/events.ts";
import type { AnySportModule } from "../sport/module.ts";
import { builtinModules } from "../sports/index.ts";
import { makeNestedModule, nestedGamesWon, type NestedPreset } from "../sports/nested/kernel.ts";
import { declaredCfgs } from "../testkit/declared-cfgs.ts";
import { forEachSport } from "../testkit/for-each-sport.ts";
import { lineupFromCatalog, makeEnvelope } from "../testkit/helpers.ts";
import { americanoPairPoints, americanoRefusal } from "./americano-points.ts";
import {
  AM_AWAY,
  AM_HOME,
  americanoCfgOf,
  americanoLedger,
  americanoScriptsOf,
  foldAmericano,
  type AmericanoScript,
} from "./americano-scripts.testkit.ts";

/** RB7-S2's table, in its own order: the sports with a points unit. */
// single-sport: RB7-S2's table names the five sports with a points unit; every sweep below walks the whole registry against it
const S2_SPORTS = ["badminton", "tabletennis", "tennis", "carrom", "generic"] as const;
const hasUnit = (key: string): boolean => (S2_SPORTS as readonly string[]).includes(key);

const moduleOf = (key: string): AnySportModule => {
  const m = builtinModules.find((x) => x.key === key);
  if (m === undefined) throw new Error(`no builtin module ${key}`);
  return m;
};

/** A cfg with a points unit for each S2 sport: the module's declared default — its schema over `{}` — and, for generic,
 *  whose schema has no default (resultMode and allowDraws are required), its `score` variant. */
// single-sport: generic's schema has no default cfg (resultMode and allowDraws are required), so its score variant stands in
const unitCfgOf = (m: AnySportModule): unknown =>
  m.configSchema.parse(m.key === "generic" ? m.variants.score : {});

const initOf = (m: AnySportModule, cfg: unknown): unknown =>
  m.init(cfg, { home: lineupFromCatalog(m.positions, AM_HOME), away: lineupFromCatalog(m.positions, AM_AWAY) });

function refusalOf(fn: () => unknown): EngineError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EngineError) return e;
    throw e;
  }
  throw new Error("expected an EngineError, none was thrown");
}

/** Plays every script of a sport under its own cfg and checks the points, the decision and that the cfg is the stage's. */
function playScripts(sport: string): number {
  const m = moduleOf(sport);
  const scripts: readonly AmericanoScript[] = americanoScriptsOf(sport);
  for (const s of scripts) {
    const cfg = americanoCfgOf(m, s);
    // The stage rule reached the cfg the fold plays (a rule the parse dropped would play the default and could still sum).
    for (const [k, v] of Object.entries(s.rules)) expect((cfg as Record<string, unknown>)[k], `${sport} ${s.name}: ${k}`).toEqual(v);
    const state = foldAmericano(m, cfg, americanoLedger(s.events));
    expect(americanoPairPoints(m, state), `${sport} ${s.name}`).toEqual(s.points);
    expect(m.outcome(state) !== null, `${sport} ${s.name}: decided`).toBe(s.decided);
  }
  return scripts.length;
}

describe("X-AM-9 RB7-S3 the points table: exactly the S2 sports declare an entry, every other sport is refused", () => {
  it("X-AM-9 RB7-S2/S3 an empty match is 0–0 for each of the five (count 5)", () => {
    let checked = 0;
    const visited = forEachSport(({ key, module }) => {
      if (!hasUnit(key)) return;
      expect(americanoPairPoints(module, initOf(module, unitCfgOf(module)))).toEqual({ home: 0, away: 0 });
      checked++;
    });
    expect(visited).toBe(builtinModules.length);
    expect(checked).toBe(S2_SPORTS.length);
  });

  it("X-AM-9 RB7-S3 the declaring set is RB7-S2's five; every other module is refused no_points_unit and its points throw it (count 11)", () => {
    const declaring: string[] = [];
    let refused = 0;
    const visited = forEachSport(({ key, module }) => {
      const cfg = declaredCfgs(module)[0]!.cfg;
      if (module.americano !== undefined) declaring.push(key);
      if (hasUnit(key)) {
        expect(americanoRefusal(module, unitCfgOf(module)), key).toBeNull();
        return;
      }
      expect(americanoRefusal(module, cfg), key).toEqual({ reason: "no_points_unit", sport: key });
      const e = refusalOf(() => americanoPairPoints(module, initOf(module, cfg)));
      expect(e.code, key).toBe("CONFIG_INVALID");
      expect(e.data, key).toEqual({ reason: "no_points_unit", sport: key });
      refused++;
    });
    expect([...declaring].sort()).toEqual([...S2_SPORTS].sort());
    expect(visited).toBe(builtinModules.length);
    expect(visited).toBe(11);
    expect(refused).toBe(visited - S2_SPORTS.length);
  });

  it("X-AM-9 RB7-S5 generic win_loss has no points unit (result_mode_win_loss); generic score has one", () => {
    // single-sport: RB7-S5 is generic's alone (no other sport has a result mode)
    const generic = moduleOf("generic");
    expect(americanoRefusal(generic, generic.configSchema.parse(generic.variants.win_loss))).toEqual({ reason: "result_mode_win_loss", sport: "generic" });
    expect(americanoRefusal(generic, generic.configSchema.parse(generic.variants.score))).toBeNull();
  });

  it("X-AM-9 X-AM-10 RB7-S4 every DECLARED variant of the five has a points unit and plays from 0–0, but generic win_loss (no variant refused, none needed)", () => {
    let checked = 0;
    let refused = 0;
    forEachSport(({ key, module }) => {
      if (!hasUnit(key)) return;
      for (const { name, cfg } of declaredCfgs(module)) {
        const r = americanoRefusal(module, cfg);
        if (key === "generic" && name === "win_loss") {
          expect(r).toEqual({ reason: "result_mode_win_loss", sport: key });
          refused++;
        } else {
          expect(r, `${key} ${name}`).toBeNull();
          expect(americanoPairPoints(module, initOf(module, cfg)), `${key} ${name}`).toEqual({ home: 0, away: 0 });
        }
        checked++;
      }
    });
    // derived from the modules' own declarations: every declared cfg of the five
    expect(checked).toBe(S2_SPORTS.reduce((n, k) => n + declaredCfgs(moduleOf(k)).length, 0));
    expect(refused).toBe(1);
  });
});

describe("I7 timeCallAdmitted: a points entry, a cfg it admits, and the server's timed flag", () => {
  it("each of the five: defaults false, timed true (it parses and is kept); generic win_loss timed false; the six others false (5 + 5 + 1 + 6)", () => {
    let untimed = 0;
    let timed = 0;
    let winLoss = 0;
    let others = 0;
    forEachSport(({ key, module }) => {
      if (!hasUnit(key)) {
        const cfg = declaredCfgs(module)[0]!.cfg as Record<string, unknown>;
        expect(timeCallAdmitted(module, { ...cfg, timed: true }), key).toBe(false);
        others++;
        return;
      }
      const base = unitCfgOf(module) as Record<string, unknown>;
      expect(timeCallAdmitted(module, base), `${key} defaults`).toBe(false);
      untimed++;
      const parsed = module.configSchema.parse({ ...base, timed: true }) as Record<string, unknown>;
      expect(parsed.timed, `${key}: timed survives the parse`).toBe(true);
      expect(timeCallAdmitted(module, parsed), `${key} timed`).toBe(true);
      timed++;
      if (key === "generic") {
        const wl = module.configSchema.parse({ ...module.variants.win_loss, timed: true });
        expect(timeCallAdmitted(module, wl)).toBe(false);
        winLoss++;
      }
    });
    expect([untimed, timed, winLoss, others]).toEqual([S2_SPORTS.length, S2_SPORTS.length, 1, builtinModules.length - S2_SPORTS.length]);
    expect(others).toBe(6);
  });
});

describe("X-AM-9 X-AM-10 RB7-S2/S4 each sport's points: its own unit, summed across every game or set played, at its defaults and under stage rules", () => {
  it("X-AM-9 X-AM-10 badminton: rally points; defaults 21–15, 18–21, 21–10 → 60–46; stage bestOf 1 → 21–15; stage setTo/finalSetTo 11 → 11–7; a game.summary scores as its rallies (RB7-S8)", () => {
    // single-sport: RB7-S2 names this sport's unit
    expect(playScripts("badminton")).toBe(5);
  });

  it("X-AM-9 X-AM-10 table tennis: points; defaults 11–7, 9–11, 11–5, 11–8 → 42–31; stage bestOf 1 → 11–7", () => {
    // single-sport: RB7-S2 names this sport's unit
    expect(playScripts("tabletennis")).toBe(2);
  });

  it("X-AM-9 X-AM-10 tennis: games across sets, a tie-break game once; defaults 6–4, 3–6, 7–6 → 16–16; bestOf 1 → 6–4; set to 4 → 4–2; doubles-noad-mtb10 6–4, 4–6, MTB 10–8 → 11–10 and MTB 5–3 in play → 10–10 (call 31); 6–6 with the tie-break at 3–2 → 6–6 (Review Focus 3)", () => {
    // single-sport: RB7-S2 names this sport's unit
    expect(playScripts("tennis")).toBe(6);
  });

  it("X-AM-9 X-AM-10 carrom: points; defaults three games 25–13, 5–27, 27–0 → 57–40; bestOf 1 → 25–13; the stage gameTo moves the game end, not the sum", () => {
    // single-sport: RB7-S2 names this sport's unit
    expect(playScripts("carrom")).toBe(4);
  });

  it("X-AM-9 X-AM-10 generic score: the score; a tally 9–4 → 9–4; generic.result 21–18 → 21–18, also over a tally of 9–4", () => {
    // single-sport: RB7-S2 names this sport's unit
    expect(playScripts("generic")).toBe(3);
  });

  it("X-AM-9 RB7-S2 a void takes its point back: voiding the last rally of a badminton game at 10–7 reads 10–6", () => {
    // single-sport: RB7-S2 names this sport's unit (one case, the brief's sequence question)
    const m = moduleOf("badminton");
    const events = [{ type: "core.start", payload: {} }, ...Array.from({ length: 10 }, () => ({ type: "badminton.rally", payload: { wonBy: AM_HOME } })), ...Array.from({ length: 7 }, () => ({ type: "badminton.rally", payload: { wonBy: AM_AWAY } }))];
    const ledger = americanoLedger(events);
    const cfg = m.configSchema.parse({});
    expect(americanoPairPoints(m, foldAmericano(m, cfg, ledger))).toEqual({ home: 10, away: 7 });
    const voided = [...ledger, makeEnvelope(ledger.length + 1, { type: "core.void", payload: {} }, `e-${ledger.length}`)];
    expect(americanoPairPoints(m, foldAmericano(m, cfg, voided))).toEqual({ home: 10, away: 6 });
  });

  it("X-AM-9 RB7-S2 a retirement mid-play keeps the points played (badminton 10–7 in its one game), never the retirement's credit (21–7)", () => {
    // single-sport: RB7-S2 names this sport's unit; the credit compared is badminton's own forfeitCredit
    const m = moduleOf("badminton");
    const cfg = m.configSchema.parse({ bestOf: 1 });
    const rallies = [...Array.from({ length: 10 }, () => ({ type: "badminton.rally", payload: { wonBy: AM_HOME } })), ...Array.from({ length: 7 }, () => ({ type: "badminton.rally", payload: { wonBy: AM_AWAY } }))];
    const ledger = americanoLedger([{ type: "core.start", payload: {} }, ...rallies, { type: "core.forfeit", payload: { by: AM_AWAY, reason: "retired" } }]);
    const state = foldAmericano(m, cfg, ledger);
    expect(m.outcome(state)).toMatchObject({ kind: "award", winner: AM_HOME, reason: "retired" });
    expect(americanoPairPoints(m, state)).toEqual({ home: 10, away: 7 });
    // The table's credit completes the retired game to the winner's target (21) and keeps the loser's 7: not the points.
    const credit = m.forfeitCredit(cfg, state, "retired", "away");
    expect([credit.perSide[0].points_won, credit.perSide[1].points_won]).toEqual([21, 7]);
  });

  it("X-AM-9 RB7-S2 Review Focus 4: a walkover before play under an award score is 0–0 for each of the five, never the award", () => {
    let checked = 0;
    forEachSport(({ key, module }) => {
      if (!hasUnit(key)) return;
      const ledger = americanoLedger([{ type: "core.forfeit", payload: { by: AM_AWAY, reason: "walkover" } }]);
      const state = foldAmericano(module, unitCfgOf(module), ledger, { forfeitAward: [21, 0] });
      expect(module.outcome(state), `${key}: the walkover decided it`).toMatchObject({ kind: "award", winner: AM_HOME });
      expect(americanoPairPoints(module, state), key).toEqual({ home: 0, away: 0 });
      checked++;
    });
    expect(checked).toBe(S2_SPORTS.length);
  });
});

describe("the nested kernel gates `timed` on the preset's entry, as the set kernel does (fix round 1, M-4)", () => {
  it("a nested preset without an americano entry has no entry and its schema drops `timed`; the same preset with one keeps it", () => {
    // A bare nested preset (padel's stand-in: tennis is the kernel's only shipped sport, so it alone cannot tell the gate
    // from an always-on key; volleyball does that job for the set kernel).
    const bare: NestedPreset = {
      key: "nestedbare",
      version: "1.0.0",
      defaults: { bestOf: 3, set: { gamesTo: 6, winBy: 2, tiebreakAt: 6, tiebreakTo: 7 }, finalSet: "same", game: { noAd: false }, tiebreak: { winBy: 2 }, points: { win: 2, loss: 0 } },
      variants: {},
      positions: { groups: [], lineup: { size: 1, benchMax: 1 } },
      defaultTiebreakers: ["points"],
      swissTiebreakers: ["points"],
      primaryTableKey: "points",
      officialLabel: { scorer: "Umpire" },
    };
    const without = makeNestedModule(bare, () => without);
    expect(without.americano).toBeUndefined();
    expect(without.configSchema.parse({ timed: true })).not.toHaveProperty("timed");
    const withEntry = makeNestedModule({ ...bare, americano: { timed: timedFlag, pointsWon: nestedGamesWon } }, () => withEntry);
    expect(withEntry.americano).toBeDefined();
    expect(withEntry.configSchema.parse({ timed: true })).toHaveProperty("timed", true);
  });
});

describe("a missing cfg answers instead of throwing (fix round 1, M-3)", () => {
  it("timeCallAdmitted is false for every sport on null and undefined; americanoRefusal reads it as {}: generic has no unit, the other four admit, the six others are no_points_unit (11 sports × 2)", () => {
    let checked = 0;
    forEachSport(({ key, module }) => {
      for (const missing of [null, undefined]) {
        expect(timeCallAdmitted(module, missing), `${key} ${String(missing)}`).toBe(false);
        const expected = !hasUnit(key) ? { reason: "no_points_unit", sport: key } : key === "generic" ? { reason: "result_mode_win_loss", sport: key } : null;
        expect(americanoRefusal(module, missing), `${key} ${String(missing)}`).toEqual(expected);
        checked++;
      }
    });
    expect(checked).toBe(builtinModules.length * 2);
  });
});

describe("X-AM-10 RB7-S4 no variant is added or defaulted (OWNER 329)", () => {
  it("X-AM-10 each S2 sport's variant names are exactly those it shipped before W7a (94f57e0): 15 names", () => {
    // The five maps as they stood at 94f57e0 (badminton.ts, tabletennis.ts, tennis.ts, carrom.ts, generic.ts).
    const SHIPPED: Readonly<Record<string, readonly string[]>> = {
      badminton: ["bwf", "bwf-3x15", "short"],
      tabletennis: ["bo5", "bo7", "hardbat-21"],
      tennis: ["tour", "grand-slam", "fast4", "doubles-noad-mtb10", "short-sets"],
      carrom: ["icf", "club-29"],
      generic: ["win_loss", "score"],
    };
    let names = 0;
    forEachSport(({ key, module }) => {
      if (!hasUnit(key)) return;
      expect(Object.keys(module.variants), key).toEqual(SHIPPED[key]);
      names += Object.keys(module.variants).length;
    });
    expect(names).toBe(15);
    expect(Object.keys(SHIPPED).sort()).toEqual([...S2_SPORTS].sort());
  });
});
