// HK-SU-1 - a goal ends no card in field hockey. FIH Rules of Hockey (effective 1 March 2026), Rule 14.1: a green card is 2 minutes, a yellow card
// a minimum of 5 and a red card the rest of the match, and the team plays one short for as long as it lasts; no rule shortens it for a goal.
//
// Field hockey shares its fold with ice hockey, where a goal can end a penalty (IH-SU-1, src/sports/icehockey/goal-ends-penalty.test.ts). This
// file holds the line between the two: every card of every shipped variant, a goal by either side, of every kind the variant allows.
// Expected: what was there before the goal is there after it. Field hockey only, because that is the claim.
import { describe, expect, it } from "vitest";
import { foldMatch, type EventEnvelope } from "../../core/events.ts";
import type { LineupPair } from "../../core/types.ts";
import type { ModuleEvent } from "../../sport/module.ts";
import { defaultLineupPair, makeEnvelope } from "../../testkit/helpers.ts";
import type { PeriodCfg, PeriodState } from "../period/kernel.ts";
import { hockey } from "./hockey.ts";

const lineups: LineupPair = defaultLineupPair(hockey.positions);
const SIDES = [lineups.home.entrantId, lineups.away.entrantId];
const VARIANTS: readonly (readonly [string, PeriodCfg])[] = Object.entries({ default: {}, ...hockey.variants }).map(
  ([name, raw]) => [name, hockey.configSchema.parse(raw)] as const,
);

const at = (elapsed: number) => ({ period: "Q1", elapsed });
const start: ModuleEvent = { type: "core.start", payload: {} };
const card = (by: string, cls: string, elapsed: number): ModuleEvent => ({ type: "hockey.suspension.start", payload: { by, class: cls, at: at(elapsed) } });
const goal = (by: string, kind: string, elapsed: number): ModuleEvent => ({ type: "hockey.goal", payload: { by, kind, at: at(elapsed) } });
/** The write path, as the pad sends it. */
const fold = (cfg: PeriodCfg, events: readonly ModuleEvent[]): PeriodState => {
  const envelopes: EventEnvelope[] = events.map((event, i) => makeEnvelope(i, event));
  return foldMatch(hockey, cfg, lineups, envelopes, { strictFromSeq: 0 });
};
const cardsOf = (state: PeriodState) => ({
  running: state.suspensions,
  scoresheet: state.cardLog,
  strength: (hockey.summary(state).detail as { strength: string | null }).strength,
});

/**
 * Seconds after the card at which the goal falls: in its first half and in its second, before any shipped card runs out (the shortest is the youth
 * green, one minute). At 31 a one-minute card is in its second half, so a rule that split a card in two would show at one of them.
 */
const AFTER = [20, 31, 50];

describe("HK-SU-1 a goal does not end a card early, whoever scores it and however", () => {
  it("HK-SU-1 every class of every variant, alone and with a card on the other side", () => {
    let cases = 0;
    const seen = new Set<string>();
    for (const [variant, cfg] of VARIANTS) {
      const classes = Object.keys(cfg.suspensions?.classes ?? {});
      const kinds = [...new Set([...cfg.goalKinds, "fg", "og"])];
      for (const cls of classes) {
        for (const carded of SIDES) {
          const other = SIDES.find((side) => side !== carded)!;
          // One short, then two short against one: a side can be short-handed with a card on each side.
          const boxes = [[card(carded, cls, 100)], [card(carded, cls, 100), card(carded, cls, 105), card(other, cls, 110)]];
          for (const box of boxes) {
            for (const scorer of SIDES) {
              for (const kind of kinds) {
                for (const after of AFTER) {
                  const before = fold(cfg, [start, ...box]);
                  const scored = fold(cfg, [start, ...box, goal(scorer, kind, 100 + after)]);
                  const label = `${variant} ${cls} on ${carded}, ${box.length} card(s), ${kind} goal by ${scorer} at +${after}`;
                  expect(before.suspensions.length, label).toBe(box.length);
                  expect(before.goals.home + before.goals.away, label).toBe(0);
                  expect(scored.goals.home + scored.goals.away, label).toBe(1);
                  expect(cardsOf(scored), label).toEqual(cardsOf(before));
                  cases++;
                }
              }
            }
          }
          seen.add(`${variant} ${cls}`);
        }
      }
    }
    // eslint-disable-next-line no-console -- TEST-STRATEGY anti-vacuity: the sweep reports what it checked
    console.info(`[hockey] a goal ends no card: ${cases} (variant, class, side, box, scorer, kind, time) cases`);
    // FIH's three cards in the default and in each of the variants shipped beside it.
    expect([...seen].sort()).toEqual(
      ["default", "fih-outdoor", "fih-shootout", "youth"].flatMap((variant) => ["green", "red", "yellow"].map((cls) => `${variant} ${cls}`)).sort(),
    );
    // 4 variants x 3 cards x 2 carded sides x 2 boxes x 2 scorers x 4 kinds (field goal, corner, stroke, own goal) x 3 times.
    expect(cases).toBe(4 * 3 * 2 * 2 * 2 * 4 * 3);
    expect(cases).toBeGreaterThan(0);
  });
});
