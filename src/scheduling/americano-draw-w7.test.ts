// W7a americano: the one draw call — design §5.2, §5.3, §5.7, §10 calls 18–21 (OWNER 309, 310, 321); rulebook RB7-A1–A4,
// A6, A8, A10, A11, B1, B2, B3, B9, B10, E1–E4, E8, E14; §12 rows "6 players, 1 court, 6 rounds", "10 players, 2 courts,
// 9 rounds", "9 players, 2 courts, 9 rounds"; rows X-AM-1, X-AM-2 (via the call, preflight F2), X-AM-4, X-AM-5, X-AM-6
// (rules/cross-sport.md). Every expected number is derived in its comment from the rulebook text, never from americano.ts:
//   - c* = min(courtCount, ⌊n/4⌋) courts seat 4 each; the other n − 4c* players are byes (RB7-A1, E4);
//   - B1: after every round, max − min byes over the present players ≤ 1; B2: after R rounds each player has
//     ⌊R(n−4c*)/n⌋ or ⌈R(n−4c*)/n⌉ byes (all present throughout);
//   - whist (RB7-A2–A4): every pair partners exactly once and opposes exactly twice over n − 1 (n ≡ 0) or n (n ≡ 1)
//     rounds, each player sitting exactly once in the latter; every prefix repeats no partner (RB7-A6);
//   - a match {team1: [x, y], team2: [z, w]} has partners x–y, z–w and opponents x–z, x–w, y–z, y–w.
// The checkers below count seats, byes, partners and opponents themselves from the returned rounds.
import { describe, expect, it } from "vitest";
import { EngineError } from "../core/errors.ts";
import { shuffle } from "../core/rng.ts";
import {
  AMERICANO_MAX_PLAYERS,
  generateAmericano,
  joinerSitOutBaseline,
  redrawAmericano,
  type AmericanoHistoryRound,
  type AmericanoRedrawInput,
  type AmericanoRound,
} from "./americano.ts";

/** n player ids p01, p02, … (zero-padded so the id order is the numeric order). */
const field = (n: number, prefix = "p"): string[] =>
  Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, "0")}`);

const pairKey = (x: string, y: string): string => (x < y ? `${x}|${y}` : `${y}|${x}`);

/** Full exact length per the rulebook: n − 1 rounds (n ≡ 0 mod 4) or n rounds (n ≡ 1 mod 4) (RB7-A3, A4). */
const fullLength = (n: number): number => (n % 4 === 0 ? n - 1 : n);

/** The 11 exact sizes of design §5.2 / RB7-A10, written out (not read from americano-whist.ts). */
const EXACT = [4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24] as const;

function refusalOf(fn: () => unknown): EngineError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EngineError) return e;
    throw e;
  }
  throw new Error("expected an EngineError, none was thrown");
}

/** The refusal's code and data, for one `toEqual`. */
function refusal(fn: () => unknown): { code: string; data: unknown } {
  const e = refusalOf(fn);
  return { code: e.code, data: e.data };
}

/** RB7-A1 legality of each round, counted here: c* courts numbered 1..c*, ids am-r{r}-c{c}, n − 4c* byes, every
 *  present player exactly once (a match or a bye), round numbers firstRound, firstRound + 1, …. Returns the problems. */
function legalityProblems(players: readonly string[], courtCount: number, rounds: readonly AmericanoRound[], firstRound = 1): string[] {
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

/** Bye counts per player after each round, starting from `start` (absent = 0). */
function rotationAfterEachRound(players: readonly string[], rounds: readonly AmericanoRound[], start: ReadonlyMap<string, number> = new Map()): Map<string, number>[] {
  const now = new Map(players.map((p) => [p, start.get(p) ?? 0]));
  return rounds.map((round) => {
    for (const p of round.byes) now.set(p, (now.get(p) ?? 0) + 1);
    return new Map(now);
  });
}

const spread = (m: ReadonlyMap<string, number>): number => Math.max(...m.values()) - Math.min(...m.values());

/** Partner and opponent counts over the rounds, counted from team1/team2. */
function tally(rounds: readonly { matches: readonly { team1: readonly string[]; team2: readonly string[] }[] }[]): {
  partners: Map<string, number>;
  opponents: Map<string, number>;
} {
  const partners = new Map<string, number>();
  const opponents = new Map<string, number>();
  const bump = (m: Map<string, number>, x: string, y: string): void => {
    m.set(pairKey(x, y), (m.get(pairKey(x, y)) ?? 0) + 1);
  };
  for (const round of rounds) {
    for (const { team1, team2 } of round.matches) {
      bump(partners, team1[0]!, team1[1]!);
      bump(partners, team2[0]!, team2[1]!);
      for (const x of team1) for (const y of team2) bump(opponents, x, y);
    }
  }
  return { partners, opponents };
}

/** Whist over the whole draw: every unordered pair partners once and opposes twice. Returns pairs checked and breaks. */
function whistBreaks(players: readonly string[], rounds: readonly AmericanoRound[]): { checked: number; bad: string[] } {
  const { partners, opponents } = tally(rounds);
  const bad: string[] = [];
  let checked = 0;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      checked++;
      const k = pairKey(players[i]!, players[j]!);
      if ((partners.get(k) ?? 0) !== 1 || (opponents.get(k) ?? 0) !== 2) {
        bad.push(`${k}: partners ${partners.get(k) ?? 0}, opposes ${opponents.get(k) ?? 0}`);
      }
    }
  }
  return { checked, bad };
}

/** Interfaces: a round's warnings are ["partner_repeat"] exactly when it repeats a partnership from `history` or an
 *  earlier round of the draw, else []. Counted here. */
function warningProblems(rounds: readonly AmericanoRound[], history: readonly AmericanoHistoryRound[] = []): string[] {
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

function redraw(over: Partial<AmericanoRedrawInput> & Pick<AmericanoRedrawInput, "players">): AmericanoRound[] {
  return redrawAmericano({ courtCount: 1, fromRound: 1, toRound: 1, history: [], sitOuts: new Map(), drawSeed: 1, ...over });
}

describe("X-AM-6 refusals, in the Interfaces order", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-6 RB7-E1: 0 players → americano_needs_four { players: 0 }, no empty round (R13: the empty case first)", () => {
    expect(refusal(() => generateAmericano([], { courtCount: 1, rounds: 1, drawSeed: 1 }))).toEqual({
      code: "CONFIG_INVALID",
      data: { reason: "americano_needs_four", players: 0 },
    });
  });

  it("X-AM-6 RB7-E2: 1, 2 and 3 players → americano_needs_four { players: n } (3 cases)", () => {
    let cases = 0;
    for (const n of [1, 2, 3]) {
      expect(refusal(() => generateAmericano(field(n), { courtCount: 1, rounds: 1, drawSeed: 1 })), `n=${n}`).toEqual({
        code: "CONFIG_INVALID",
        data: { reason: "americano_needs_four", players: n },
      });
      cases++;
    }
    expect(cases).toBe(3);
  });

  it("X-AM-6 RB7-E14 RB7-A11: 33 players → americano_field_cap { players: 33, max: 32 }; 32 players draw", () => {
    expect(AMERICANO_MAX_PLAYERS).toBe(32); // RB7-A11: "up to 32 players"
    expect(refusal(() => generateAmericano(field(33), { courtCount: 8, rounds: 1, drawSeed: 1 }))).toEqual({
      code: "CONFIG_INVALID",
      data: { reason: "americano_field_cap", players: 33, max: 32 },
    });
    const rounds = generateAmericano(field(32), { courtCount: 8, rounds: 1, drawSeed: 1 });
    expect(legalityProblems(field(32), 8, rounds)).toEqual([]);
    expect(rounds).toHaveLength(1);
  });

  it("X-AM-6 RB7-E3: courtCount 0, −1, 1.5 and NaN → americano_needs_court { courtCount } (4 cases)", () => {
    let cases = 0;
    for (const courtCount of [0, -1, 1.5, Number.NaN]) {
      expect(refusal(() => generateAmericano(field(8), { courtCount, rounds: 1, drawSeed: 1 })), String(courtCount)).toEqual({
        code: "CONFIG_INVALID",
        data: { reason: "americano_needs_court", courtCount },
      });
      cases++;
    }
    expect(cases).toBe(4);
  });

  it("X-AM-6 RB7-E8: rounds 0 → round_range_invalid { fromRound: 1, toRound: 0 }; a redraw range below 1, reversed or non-integer too (F18)", () => {
    expect(refusal(() => generateAmericano(field(8), { courtCount: 2, rounds: 0, drawSeed: 1 }))).toEqual({
      code: "CONFIG_INVALID",
      data: { reason: "round_range_invalid", fromRound: 1, toRound: 0 },
    });
    const ranges: [number, number][] = [
      [0, 3], // fromRound < 1
      [5, 4], // toRound < fromRound
      [1, 2.5], // not an integer (preflight F18)
      [1.5, 3], // not an integer (preflight F18)
    ];
    for (const [fromRound, toRound] of ranges) {
      expect(refusal(() => redraw({ players: field(8), courtCount: 2, fromRound, toRound })), `${fromRound}..${toRound}`).toEqual({
        code: "CONFIG_INVALID",
        data: { reason: "round_range_invalid", fromRound, toRound },
      });
    }
    expect(ranges).toHaveLength(4);
  });

  it("X-AM-6: a duplicate id → duplicate_player { playerId }", () => {
    expect(refusal(() => generateAmericano(["p1", "p2", "p3", "p2", "p4"], { courtCount: 1, rounds: 1, drawSeed: 1 }))).toEqual({
      code: "CONFIG_INVALID",
      data: { reason: "duplicate_player", playerId: "p2" },
    });
  });

  it("X-AM-6 RB7-A8: drawSeed 1.5 and NaN → draw_seed_invalid { drawSeed } (the seed is the stage's stored integer)", () => {
    for (const drawSeed of [1.5, Number.NaN]) {
      expect(refusal(() => generateAmericano(field(8), { courtCount: 2, rounds: 1, drawSeed })), String(drawSeed)).toEqual({
        code: "CONFIG_INVALID",
        data: { reason: "draw_seed_invalid", drawSeed },
      });
    }
  });

  it("X-AM-6: two faults at once report the earlier reason of the Interfaces order (6 adjacent pairs)", () => {
    // Interfaces order: draw_seed_invalid, duplicate_player, americano_needs_four, americano_field_cap,
    // americano_needs_court, round_range_invalid, sit_outs_invalid. Each case holds the named fault and the next one.
    const cases: [() => unknown, string][] = [
      [() => generateAmericano(["a", "a", "b", "c", "d"], { courtCount: 1, rounds: 1, drawSeed: 0.5 }), "draw_seed_invalid"],
      [() => generateAmericano(["a", "a", "b"], { courtCount: 1, rounds: 1, drawSeed: 1 }), "duplicate_player"],
      [() => generateAmericano(field(3), { courtCount: 0, rounds: 1, drawSeed: 1 }), "americano_needs_four"],
      [() => generateAmericano(field(33), { courtCount: 0, rounds: 1, drawSeed: 1 }), "americano_field_cap"],
      [() => generateAmericano(field(8), { courtCount: 0, rounds: 0, drawSeed: 1 }), "americano_needs_court"],
      [() => redraw({ players: field(8), fromRound: 0, toRound: 1, sitOuts: new Map([["p01", -1]]) }), "round_range_invalid"],
    ];
    for (const [fn, reason] of cases) {
      expect((refusalOf(fn).data as { reason: string }).reason, reason).toBe(reason);
    }
    expect(cases).toHaveLength(6);
  });

  it("X-AM-6: a sitOuts value that is NaN, −1 or 1.5 → sit_outs_invalid { playerId } (controller ruling, 3 kinds)", () => {
    let cases = 0;
    for (const bad of [Number.NaN, -1, 1.5]) {
      // p05 and p03 both bad, inserted p05 first; p01 good. The first bad id in id order is p03 (I9: not insertion order).
      const sitOuts = new Map([["p05", bad], ["p03", bad], ["p01", 1]]);
      expect(refusal(() => redraw({ players: field(8), courtCount: 2, fromRound: 1, toRound: 2, sitOuts })), String(bad)).toEqual({
        code: "CONFIG_INVALID",
        data: { reason: "sit_outs_invalid", playerId: "p03" },
      });
      cases++;
    }
    expect(cases).toBe(3);
  });
});

describe("X-AM-1 / X-AM-2 the exact whist tables through generateAmericano", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-1 RB7-A3 RB7-A4: 8 players, 2 courts, 7 rounds → all 28 partner pairs once, each pair opposes twice", () => {
    const players = field(8);
    const rounds = generateAmericano(players, { courtCount: 2, rounds: 7, drawSeed: 1 });
    expect(legalityProblems(players, 2, rounds)).toEqual([]);
    const { partners } = tally(rounds);
    expect(partners.size).toBe(28); // RB7-A4: n = 8, 7 rounds, 8·7/2 = 28 pairs
    const { checked, bad } = whistBreaks(players, rounds);
    expect(bad).toEqual([]);
    expect(checked).toBe(28);
  });

  it("X-AM-1 RB7-A3 §12: 9 players, 2 courts, 9 rounds → each sits exactly once, 36 partner pairs once", () => {
    const players = field(9);
    const rounds = generateAmericano(players, { courtCount: 2, rounds: 9, drawSeed: 1 });
    expect(legalityProblems(players, 2, rounds)).toEqual([]);
    const byes = rounds.flatMap((r) => r.byes).sort();
    expect(byes).toEqual(players); // RB7-A3: n ≡ 1, one bye a round, each player sits exactly once
    const { checked, bad } = whistBreaks(players, rounds);
    expect(bad).toEqual([]);
    expect(checked).toBe(36); // RB7-A4: 9·8/2
  });

  it("X-AM-1 RB7-A2 RB7-A10: all 11 sizes at full length, courts ⌊n/4⌋ and ⌊n/4⌋ + 1, seeds 1–3: whist; Σ 6 936 pairs", { timeout: 20_000 }, () => {
    // Σ C(n,2) over the 11 sizes = 6+10+28+36+66+78+120+136+190+210+276 = 1 156; × 2 court counts × 3 seeds = 6 936.
    let pairs = 0;
    let draws = 0;
    for (const n of EXACT) {
      const players = field(n);
      for (const courtCount of [Math.floor(n / 4), Math.floor(n / 4) + 1]) {
        for (const drawSeed of [1, 2, 3]) {
          const rounds = generateAmericano(players, { courtCount, rounds: fullLength(n), drawSeed });
          const where = `n=${n} c=${courtCount} seed=${drawSeed}`;
          expect(legalityProblems(players, courtCount, rounds), where).toEqual([]);
          const { checked, bad } = whistBreaks(players, rounds);
          expect(bad, where).toEqual([]);
          pairs += checked;
          // RB7-A3: n ≡ 0 → no byes; n ≡ 1 → each player sits exactly once
          expect(rounds.flatMap((r) => r.byes).sort(), where).toEqual(n % 4 === 0 ? [] : players);
          draws++;
        }
      }
    }
    expect(draws).toBe(66); // 11 sizes × 2 court counts × 3 seeds
    expect(pairs).toBe(6936);
  });

  it("X-AM-1 RB7-E4: 8 players, 1 court is not the exact case (c < ⌊n/4⌋) and draws legally: 1 court, 4 byes a round", () => {
    const players = field(8);
    const rounds = generateAmericano(players, { courtCount: 1, rounds: 8, drawSeed: 1 });
    expect(rounds).toHaveLength(8);
    expect(legalityProblems(players, 1, rounds)).toEqual([]);
    // B1 holds: 4 byes a round, 8 rounds → 32 byes, 4 each (RB7-B2: 8·4/8 = 4)
    const after = rotationAfterEachRound(players, rounds);
    expect(after.map(spread).every((s) => s <= 1)).toBe(true);
    expect([...after[7]!.values()]).toEqual(Array(8).fill(4));
  });

  it("X-AM-2 RB7-A6: every prefix R of every exact size through generateAmericano repeats no partner: 143 prefixes", { timeout: 20_000 }, () => {
    // prefixes = Σ full length = 3+5+7+9+11+13+15+17+19+21+23 = 143
    let prefixes = 0;
    for (const n of EXACT) {
      const players = field(n);
      const c = Math.floor(n / 4);
      for (let R = 1; R <= fullLength(n); R++) {
        const rounds = generateAmericano(players, { courtCount: c, rounds: R, drawSeed: 1 });
        const { partners } = tally(rounds);
        const where = `n=${n} R=${R}`;
        expect([...partners.values()].every((v) => v === 1), where).toBe(true);
        expect(partners.size, where).toBe(R * c * 2); // 2 partnerships a court, c courts a round, all distinct
        expect(rounds.every((r) => r.warnings.length === 0), where).toBe(true); // no partner_repeat in a prefix
        prefixes++;
      }
    }
    expect(prefixes).toBe(143);
  });
});

describe("X-AM-4 the same input gives the same draw", () => {
  // single-sport: americano scheduling reads no SportModule

  it("X-AM-4 RB7-A8: a second call with the same input deep-equals (fresh exact, fresh other, a redraw)", () => {
    const history: AmericanoHistoryRound[] = [{ roundNo: 1, matches: [{ team1: ["p01", "p02"], team2: ["p03", "p04"] }] }];
    const calls: (() => AmericanoRound[])[] = [
      () => generateAmericano(field(8), { courtCount: 2, rounds: 7, drawSeed: 11 }),
      () => generateAmericano(field(10), { courtCount: 2, rounds: 10, drawSeed: 11 }),
      () => redraw({ players: field(9), courtCount: 2, fromRound: 2, toRound: 6, history, sitOuts: new Map([["p05", 1]]), drawSeed: 11 }),
    ];
    for (const call of calls) {
      const first = call();
      const kept = structuredClone(first);
      expect(first.length).toBeGreaterThan(0);
      expect(call()).toEqual(kept);
    }
    expect(calls).toHaveLength(3);
  });

  it("X-AM-4 RB7-A8: drawSeed 1 and 2 on 8 players give different round-1 courts (the seed maps players to seats)", () => {
    const one = generateAmericano(field(8), { courtCount: 2, rounds: 1, drawSeed: 1 });
    const two = generateAmericano(field(8), { courtCount: 2, rounds: 1, drawSeed: 2 });
    expect(one[0]!.matches).toHaveLength(2);
    expect(two[0]!.matches).not.toEqual(one[0]!.matches);
  });

  it("X-AM-4 I9: 5 permutations of players for 8 (exact), 10 and 13 players → deep-equal draws (15)", () => {
    let checked = 0;
    for (const [n, courtCount] of [
      [8, 2],
      [10, 2],
      [13, 3],
    ] as const) {
      const sorted = field(n);
      const base = generateAmericano(sorted, { courtCount, rounds: n, drawSeed: 5 });
      for (let k = 1; k <= 5; k++) {
        const perm = shuffle(1000 + k, sorted);
        expect(perm, `n=${n} perm ${k} is a real permutation`).not.toEqual(sorted);
        expect(generateAmericano(perm, { courtCount, rounds: n, drawSeed: 5 }), `n=${n} perm ${k}`).toEqual(base);
        checked++;
      }
    }
    expect(checked).toBe(15);
  });

  it("X-AM-4 I9: a redraw with permuted players, history and sitOuts entries → deep-equal (1)", () => {
    const players = field(9);
    const history: AmericanoHistoryRound[] = [
      { roundNo: 1, matches: [{ team1: ["p01", "p02"], team2: ["p03", "p04"] }, { team1: ["p05", "p06"], team2: ["p07", "p08"] }] },
      { roundNo: 2, matches: [{ team1: ["p01", "p03"], team2: ["p02", "p09"] }, { team1: ["p04", "p05"], team2: ["p06", "p07"] }] },
    ];
    const sitOuts = new Map([["p09", 1], ["p08", 1], ["p01", 0]]);
    const input: AmericanoRedrawInput = { players, courtCount: 2, fromRound: 3, toRound: 7, history, sitOuts, drawSeed: 9 };
    const permuted: AmericanoRedrawInput = {
      ...input,
      players: [...players].reverse(),
      history: [...history].reverse().map((h) => ({ ...h, matches: [...h.matches].reverse() })),
      sitOuts: new Map([...sitOuts].reverse()),
    };
    const base = redrawAmericano(input);
    expect(base).toHaveLength(5);
    expect(redrawAmericano(permuted)).toEqual(base);
  });
});

describe("X-AM-5 even sit-outs: the lowest rotation sits", () => {
  // single-sport: americano scheduling reads no SportModule

  // Budget: T5's heuristic runs this sweep too (n = 32 at R = 32); the file stays under 20 s on CI (plan T4).
  it("X-AM-5 RB7-A1 RB7-B1 RB7-B2: n = 4…32 × courts 1…⌊n/4⌋+1 × R ∈ {1, n}: 298 draws legal, 3 335 rounds B1, B2 at R = n", { timeout: 20_000 }, () => {
    // cells Σ_{n=4}^{32} (⌊n/4⌋ + 1) = 149; × 2 R values = 298 draws;
    // rounds Σ_{n=4}^{32} (⌊n/4⌋ + 1)·(1 + n) = 3 335 (R = 1 gives 149, R = n gives 3 186).
    let draws = 0;
    let roundsChecked = 0;
    let b2Cells = 0;
    const bad: string[] = [];
    for (let n = 4; n <= 32; n++) {
      const players = field(n);
      for (let courtCount = 1; courtCount <= Math.floor(n / 4) + 1; courtCount++) {
        const k = n - 4 * Math.min(courtCount, Math.floor(n / 4)); // byes a round (RB7-A1)
        for (const R of [1, n]) {
          const rounds = generateAmericano(players, { courtCount, rounds: R, drawSeed: 1 });
          const where = `n=${n} c=${courtCount} R=${R}`;
          if (rounds.length !== R) bad.push(`${where}: ${rounds.length} rounds`);
          for (const p of [...legalityProblems(players, courtCount, rounds), ...warningProblems(rounds)]) bad.push(`${where}: ${p}`);
          const afters = rotationAfterEachRound(players, rounds);
          afters.forEach((after, i) => {
            if (spread(after) > 1) bad.push(`${where}: B1 spread ${spread(after)} after round ${i + 1}`); // RB7-B1
            roundsChecked++;
          });
          if (R === n) {
            // RB7-B2: R·k byes over n players, each ⌊R·k/n⌋ or ⌈R·k/n⌉
            const allowed = [Math.floor((R * k) / n), Math.ceil((R * k) / n)];
            for (const [p, v] of afters.at(-1)!) if (!allowed.includes(v)) bad.push(`${where}: B2 ${p} has ${v} byes`);
            b2Cells++;
          }
          draws++;
        }
      }
    }
    expect(bad).toEqual([]);
    expect(draws).toBe(298);
    expect(roundsChecked).toBe(3335);
    expect(b2Cells).toBe(149);
  });

  it("X-AM-5 RB7-B2 §12: 6 players, 1 court, 6 rounds → 2 byes each", () => {
    // k = 6 − 4 = 2 a round; 6·2 = 12 byes over 6 players = 2 each
    const players = field(6);
    const rounds = generateAmericano(players, { courtCount: 1, rounds: 6, drawSeed: 3 });
    expect(legalityProblems(players, 1, rounds)).toEqual([]);
    expect([...rotationAfterEachRound(players, rounds).at(-1)!.values()]).toEqual([2, 2, 2, 2, 2, 2]);
  });

  it("X-AM-5 RB7-B2 §12: 10 players, 2 courts, 9 rounds → 18 byes, 1 or 2 each", () => {
    // k = 10 − 8 = 2 a round; 9·2 = 18 byes; 18/10 → ⌊1.8⌋ = 1 or ⌈1.8⌉ = 2 each
    const players = field(10);
    const rounds = generateAmericano(players, { courtCount: 2, rounds: 9, drawSeed: 3 });
    expect(legalityProblems(players, 2, rounds)).toEqual([]);
    const last = rotationAfterEachRound(players, rounds).at(-1)!;
    expect([...last.values()].reduce((a, b) => a + b, 0)).toBe(18);
    expect([...last.values()].filter((v) => v === 1 || v === 2)).toHaveLength(10);
  });

  it("X-AM-5 RB7-B10: from a wide spread {p01: 2, p02: 1}, 6 players, 1 court, 6 rounds: sitters ≤ players, never wider than 2", () => {
    const players = field(6);
    const start = new Map([["p01", 2], ["p02", 1]]);
    const rounds = redraw({ players, courtCount: 1, fromRound: 1, toRound: 6, sitOuts: start, drawSeed: 4 });
    expect(legalityProblems(players, 1, rounds)).toEqual([]);
    const now = new Map(players.map((p) => [p, start.get(p) ?? 0]));
    let before = spread(now);
    expect(before).toBe(2);
    let checked = 0;
    for (const round of rounds) {
      const playing = round.matches.flatMap((m) => [...m.team1, ...m.team2]);
      // X-AM-5: every sitter's rotation (before the round) ≤ every player's who plays
      const sitMax = Math.max(...round.byes.map((p) => now.get(p)!));
      const playMin = Math.min(...playing.map((p) => now.get(p)!));
      expect(sitMax, `round ${round.roundNo}`).toBeLessThanOrEqual(playMin);
      for (const p of round.byes) now.set(p, now.get(p)! + 1);
      const after = spread(now);
      expect(after, `round ${round.roundNo}`).toBeLessThanOrEqual(Math.max(before, 1)); // X-AM-5: ≤ max(before, 1)
      expect(after, `round ${round.roundNo}`).toBeLessThanOrEqual(2); // never wider than the input's 2
      before = after;
      checked++;
    }
    expect(checked).toBe(6);
  });

  it("X-AM-5 RB7-B9: joinerSitOutBaseline is the present minimum (0 when empty); a joiner put at it keeps max − min ≤ 1", () => {
    expect(joinerSitOutBaseline(new Map())).toBe(0); // RB7-B9: no present field → 0 (R13: the empty case first)
    expect(joinerSitOutBaseline(new Map([["a", 2], ["b", 1], ["c", 3]]))).toBe(1); // min(2, 1, 3)
    // 9 present players after some nights of byes: p01 sat twice, the rest once (spread 1); a 10th joins.
    const present = new Map(field(9).map((p) => [p, p === "p01" ? 2 : 1]));
    const baseline = joinerSitOutBaseline(present);
    expect(baseline).toBe(1); // min(2, 1, …, 1)
    const players = [...field(9), "q01"];
    const sitOuts = new Map([...present, ["q01", baseline]]);
    const rounds = redraw({ players, courtCount: 2, fromRound: 11, toRound: 14, sitOuts, drawSeed: 6 });
    expect(legalityProblems(players, 2, rounds, 11)).toEqual([]);
    const after = rotationAfterEachRound(players, rounds, sitOuts);
    expect(after).toHaveLength(4);
    for (const m of after) expect(spread(m)).toBeLessThanOrEqual(1);
  });

  it("X-AM-5 RB7-B10: a credited no-show (sitOuts 1) is never sat while anyone is on 0 — 5 players 1 court and 9 players 2 courts (exact n, not the exact path): 14 cases", () => {
    // k = 1 a round in both. The others start on 0 and the lowest rotation sits (B1), so the credited player sits in none
    // of the first n − 1 rounds. An exact whist schedule ignoring sitOuts would sit some credited player early.
    let cases = 0;
    for (const [n, courtCount] of [
      [5, 1],
      [9, 2],
    ] as const) {
      const players = field(n);
      for (const credited of players) {
        const rounds = redraw({ players, courtCount, fromRound: 1, toRound: n - 1, sitOuts: new Map([[credited, 1]]), drawSeed: 2 });
        expect(legalityProblems(players, courtCount, rounds), `${n} ${credited}`).toEqual([]);
        expect(rounds[0]!.byes, `${n} ${credited} round 1`).not.toContain(credited);
        expect(rounds.flatMap((r) => r.byes), `${n} ${credited}`).not.toContain(credited);
        cases++;
      }
    }
    expect(cases).toBe(14);
  });

  it("X-AM-5 RB7-B3 RB7-B1: 5 players, 1 court, 5 rounds → 4 games each", () => {
    // differential: today 5 players play 4,3,3,3,3 (the pivot never sits, RB7-B3)
    // B1/B2: 5 rounds × 1 bye = 5 byes, 1 each → 5 − 1 = 4 games each
    const players = field(5);
    const rounds = generateAmericano(players, { courtCount: 1, rounds: 5, drawSeed: 1 });
    const games = new Map(players.map((p) => [p, 0]));
    for (const r of rounds) for (const m of r.matches) for (const p of [...m.team1, ...m.team2]) games.set(p, games.get(p)! + 1);
    expect([...games.values()]).toEqual([4, 4, 4, 4, 4]);
  });
});

describe("a redraw from round k > 1 is never the fresh path", () => {
  // single-sport: americano scheduling reads no SportModule

  it("8 players, 2 courts, rounds 3–5, no history, every rotation 0 (earlier rounds voided): 3 rounds numbered 3–5", () => {
    // A fresh draw always starts at round 1; drawing 3..5 must return exactly those three rounds, ids am-r3-c1 …,
    // so no id collides with the rounds 1–2 rows the app already holds (design §5.7 redraw keys).
    const players = field(8);
    const rounds = redraw({ players, courtCount: 2, fromRound: 3, toRound: 5 });
    expect(rounds).toHaveLength(3);
    expect(legalityProblems(players, 2, rounds, 3)).toEqual([]);
  });
});

describe("warnings: [] or [\"partner_repeat\"] (Interfaces, machine codes)", () => {
  // single-sport: americano scheduling reads no SportModule

  it("4 players after all 3 partitions in history: every redrawn round repeats a partnership → [\"partner_repeat\"]", () => {
    // 4 players split into 2 pairs in exactly 3 ways ({ab,cd}, {ac,bd}, {ad,bc}); with all 3 played, any round repeats.
    const history: AmericanoHistoryRound[] = [
      { roundNo: 1, matches: [{ team1: ["a", "b"], team2: ["c", "d"] }] },
      { roundNo: 2, matches: [{ team1: ["a", "c"], team2: ["b", "d"] }] },
      { roundNo: 3, matches: [{ team1: ["a", "d"], team2: ["b", "c"] }] },
    ];
    const rounds = redraw({ players: ["a", "b", "c", "d"], fromRound: 4, toRound: 5, history });
    expect(rounds).toHaveLength(2);
    expect(rounds.map((r) => r.warnings)).toEqual([["partner_repeat"], ["partner_repeat"]]);
    expect(warningProblems(rounds, history)).toEqual([]);
  });
});
