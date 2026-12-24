# @onryde/seazn-engine

## 13.0.0

### Major Changes

- ca8b87f: Ice hockey: a goal ends the penalty the rule book says it ends (IH-SU-1; owner ruling 335, 2026-12-23). Ice hockey's fold epoch rises to 4 (FOLD_MINOR stays 0). **A capture app must update to score ice hockey:** the server's 426 gate refuses every ice hockey scoring write from an epoch-3 client, not only the penalties. Edition used: IIHF Official Rule Book 2024/25, Rules 16.2 and 19 and Appendix IV Table 14; the 2026/27 edition was not reachable on 2026-12-23.
  
  **What a scorer sees**
  
  - A goal ends a minor or a bench minor only when the side scored against has fewer skaters on the ice. At 4 v 4, and when the short-handed side scores, both penalties keep running. Until now any timed goal ended the other side's minor.
  - A goal on a penalty shot ends no penalty.
  - Coincidental penalties (one on each side, entered at the same time and of the same length) are left out of that count, and no goal ends either of them.
  - A double minor is two minors in a row. A goal in the first minor ends that one, and the second starts at the goal and runs its two minutes. A goal in the second minor ends the penalty. Until now no goal ended a double minor. The player keeps all four penalty minutes.
  - Both the goal and the penalty need a time, as before. Majors, misconducts and match penalties run their full time, as before.
  
  **What stays the same**
  
  - Results, standings, tables and player statistics of finished matches do not change. No recorded golden stream moved.
  - What can change on a match already scored: which penalties are in the box after a goal, and so the strength shown (`summary.detail.strength`). On the penalty list, a double minor whose first minor was ended by a goal shows its new end time.
  - Every stored match still opens. A stored `icehockey.suspension.end` for a penalty that a goal has already ended under the new rule does nothing on replay, where it would otherwise have made the match unreadable.
  - Field hockey is unchanged: no FIH card is ended by a goal, and its epoch stays 5.
  
  **For a server or an app**
  
  - A release sent as a new event for a penalty that is over is refused (`INVALID_EVENT`), as before. If a division runs under an epoch override, an old app may still show a double minor that a goal has ended; when its scorer releases that penalty by hand, the server refuses the release. The penalty is already over, so nothing is lost.
  - One undo that used to be refused is now accepted: taking back a penalty that a hand-made release had ended, when another penalty of that side still fits the release.
  - New optional state field `suspensions[].secondFrom`: when a goal started the second minor of a double minor. It is absent on every other penalty. `icehockey.schema.json` gains it.
  - `strengthChip` and `overtimeStrengthChip` are gone from `sports/period/suspensions.ts`. Both were internal: neither could be reached through the package's export map.
  - Golden: two appended ice hockey streams, `storedPenalties#90030` and `storedPenalties#90031`, are the epoch-4 witnesses.
  
  Where the engine still differs from the rule book is listed in `rules/icehockey.md`, row IH-SU-1.

## 12.1.0

### Minor Changes

- 61ff7eb: Football: new `6-a-side` and `5-a-side` variants (two 20-minute halves, rolling substitutions, six or five a side, five
  shoot-out kicks), appended after `mini-soccer` so `11-a-side` stays first. No existing variant and no recorded fold
  changes.

## 12.0.0

### Major Changes

- a6261dd: W7a americano and mexicano (format matrix): an americano draw that partners every pair once where a whist table exists and otherwise draws fewest repeats, even sit-outs, a redraw from history, the mexicano draw on one shared order with the bye credit, the americano points table for five sports, and `core.time_called`, which ends a timed americano/mexicano match at the score played. Design of record: seazn-club/seazn.club `docs/superpowers/specs/2026-12-03-format-matrix-w7-americano-mexicano-ladder-design.md` (rulings 307–329); the rules are in `rules/cross-sport.md`.
  
  - BREAKING: `generateAmericano` returns new schedules (X-AM-1 … X-AM-4, X-AM-7, X-AM-12; rulings 310, 321, 325). For n ∈ {4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24} and `courtCount` ≥ ⌊n/4⌋ it draws the exact whist tables (every pair partners once and opposes twice); otherwise, and past a table's length, it draws the fewest repeat partners, inside ruling 325's bar, then the most distinct opponents. A fresh draw is a seed-free schedule relabelled by `shuffle(drawSeed, sorted ids)`, so input order never reaches it. Match ids (`am-r{round}-c{court}`), `AmericanoMatch` and `AmericanoRound` keep their shapes. Migration: a stored americano keeps its stored fixtures. Never regenerate and diff a stored schedule.
  - BREAKING: `AmericanoConfig` loses `mode` and requires `drawSeed` (the stage's stored integer seed). Migration: pass the stage's seed; mexicano is `drawMexicanoRound`, below.
  - BREAKING: `generateAmericano` and `redrawAmericano` refuse, each `CONFIG_INVALID` with a `reason`, in this order: `draw_seed_invalid` (`drawSeed`), `duplicate_player` (`playerId`), `americano_needs_four` (`players`; below 4, 0 included; before, it returned rounds with no match), `americano_field_cap` (`players`, `max: 32`), `americano_needs_court` (`courtCount`; below 1 or not an integer), `round_range_invalid` (`fromRound`, `toRound`; `rounds` 0 included, or either not an integer), `sit_outs_invalid` (`playerId`; a `sitOuts` value that is NaN, negative or not an integer). Migration: size-check before drawing, and answer 0 lines below 4.
  - BREAKING (meaning): `AmericanoRound.warnings` is `[]` or `["partner_repeat"]` (this round repeats a partnership): machine codes, per round. Before, round 1 carried an English sentence when n was not a multiple of 4. Migration: map the code to copy; never display it.
  - BREAKING: sit-outs are even (X-AM-5, RB7-B1, B2; ruling 309). Each round the n − 4c* players with the lowest rotation sit, and a draw never widens the rotation spread past max(before, 1). The first player in the list, the old rotation's fixed pivot who never sat, now sits in turn. Migration: rewrite any assertion that a given player is always seated.
  - BREAKING: `pairMexicanoRound` and `AmericanoStanding` are removed (X-MX-1 … X-MX-5; rulings 311, 313, 326, 327). Migration: `drawMexicanoRound` with `AmericanoRow` rows: the fewest sit-outs sit, ties the lowest placed; places 1–4 to court 1; p1+p4 v p2+p3, then the fallback shapes on a repeat.
  - BREAKING: `core.time_called` raises `FOLD_EPOCH` for five sports: badminton 2 → 3, carrom 4 → 5, generic 4 → 5, tabletennis 2 → 3, tennis 4 → 5 (X-AM-11; ruling 323). A capture client below a sport's new epoch is refused EVERY scoring write in that sport (the 426 gate), not only a Time, until it updates. Football, cricket, boardgame, volleyball, icehockey and hockey are unchanged. `CoreEventType` and `CORE_EVENT_SCHEMAS` gain `core.time_called`: an exhaustive switch over core event types must handle it.
  - BREAKING: `FoldedOutcomeFacts.timeCall: TimeCall | null` and `kernelOwnsEvent`'s `folded.timeCalled: boolean` are required, as are `foldMatchWithStoppage`'s result `timeCall` and `matchEndFacts`' folded `timeCall`. Migration: a reader that hand-builds fold facts passes the fold's `timeCall` (null when no Time). A loop that omits it forwards a `core.finalize` after a Time to the module, which refuses it.
  - Added (`/scheduling`): `redrawAmericano`, `AmericanoRedrawInput`, `AmericanoHistoryRound`, `joinerSitOutBaseline`, `AMERICANO_MAX_PLAYERS` (32); `creditedPoints`, `CreditedPoints`, `compareAmericanoRows`, `rankAmericano`, `AmericanoPlace`, `AmericanoRow`, `ByeCredit` (the one order for the table and the mexicano draw: credited points in tenths, shown and ranked to one decimal, half-up; point difference; matches won; shared places 1, 2, 2, 4; refuses `row_invalid`); `drawMexicanoRound`, `MexicanoDrawInput`, `MexicanoRound` (with `splitByDrawSeed`). `drawMexicanoRound` refuses, each `CONFIG_INVALID`, in this order: `draw_seed_invalid` (`drawSeed`), `round_range_invalid` (`fromRound: roundNo`, `toRound: roundNo`; `roundNo` below 1 or not an integer), `duplicate_player` (`playerId`), `mexicano_needs_four` (`players`), `americano_field_cap` (`players`, `max: 32`), `americano_needs_court` (`courtCount`), then `row_invalid` (`playerId`) for a non-integer or negative field of any row, in id order, round 1 included.
  - Added (`/core`): `AmericanoDecl`, `FoldableModule.americano?`, `timedFlag`, `timeCallAdmitted`, `CoreTimeCalled`, `TimeCall` (`eventId`, `home`, `away`, `entrants`), `TIME_CALLED_METHOD` (`"time_called"`); optional `SettleFacts.timeCalled` and `forfeitAdmission`'s `timeCalled` fact (answers `over`). Time's refusals: INVALID_EVENT `time_called_unsupported` (no americano points entry: on every fold) and, on the write path only (`strict`), `time_called_unsupported` for generic `win_loss` and `time_called_not_timed` for a cfg not flagged `timed` (a replay folds a Time it once admitted); WRONG_PHASE before a start or over an active abandon, ALREADY_DECIDED once decided and `time_called_final` for anything after a Time but its own void, `core.finalize` and `core.note`.
  - Added (`/sport`): `winMethodTable`'s optional `americano` argument (declares `time_called` decided in regulation for a sport with an americano points entry). Set and nested `standingsDelta` rank a time-called draw as played 1, drawn 1, 0 points, where the preset declares americano; `supportsDraws` and `reachableResultKinds` are unchanged.
  - Added (`/competition`): `americanoRefusal`, `AmericanoRefusal` (`no_points_unit`, `result_mode_win_loss`), `americanoPairPoints`.
  - Added (sports): the americano points entry (`americano`) on carrom, generic (`resultMode: "score"` only), badminton, tabletennis and tennis (`SetBasedPreset.americano?`), and the `timed` cfg flag (`timed: z.literal(true).optional()`, on `CarromCfg`, `GenericCfg`, `SetBasedCfg` and tennis's nested cfg; absent = not timed). No variant is added and none is a default (ruling 329).
  - Rules: 17 W7a rows (rulings 307–329), X-AM-1 … X-AM-12 and X-MX-1 … X-MX-5, all proved here, none awaiting proof; X-DR-1 amended (rulings 312, 319).
  - Stryker: `americano-order.ts`, `americano-whist.ts` and `mexicano.ts` are homed in `draws-1` beside the rewritten `americano.ts`, and `americano-points.ts` in `competition-2` (W7a, not yet measured); the two W7a testkits are excluded. Legs `draws-1`, `competition-2`, `core-2`, `sports-nested-4` and `sports-other-3` owe a re-measure.

### Patch Changes

- 2cf8fe4: W6 app PR B rows proved (the last 12 W6 rules-reference entries closed: X-DE-7, X-DE-8, X-DE-9, X-DE-13, X-DE-14, X-DE-15, X-CH-10, X-LE-15, X-LE-16, X-LE-17, X-RB-2, X-TP-8; app PR B proving paths appended on 10 more double-elimination rows)
- 94f57e0: W6 rows name the double-elimination DB tests the checker could not count before (the app wrote their titles as it.skipIf, so 15 more proving paths are appended on 12 rows: X-DE-1, X-DE-8, X-DE-11, X-DE-12, X-DE-13, X-DE-14, X-DE-15, X-LE-15, X-LE-16, X-RB-2, X-CH-9, X-DW-2; X-LE-17's one path now counts)

## 11.2.0

### Minor Changes

- 9f9b5b2: carrom declares natural breaks: board_end (minor) when a board is banked and its game stays open, game_end (major) when a game closes and the match stays open; nothing opens on the event that ends the match. No fold, state, outcome or summary change (no FOLD_EPOCH raise).

## 11.1.0

### Minor Changes

- ffce445: Swiss pairing applies FIDE's float criteria (C.04.3 Dutch, 1 February 2026; rule X-SW-32).
  
  **New optional field.** `SwissHistory` gains `rounds: SwissRoundFacts[]`. It lists every earlier round of the stage, oldest first. Each round carries:
  - its boards: `home`, `away`, and both sides' scores before that round;
  - `forfeit: "home" | "away" | "none"` on a board that was not played;
  - its pairing-allocated `bye`.
  
  **What the pairer does with it.** When `rounds` is present, `pairRound` derives who floated which way in each round itself (Art. 1.4.2–1.4.4):
  - On a played board between different scores, the higher side downfloats and the lower side upfloats.
  - A bye and a forfeit win are downfloats.
  - A forfeit loss, a double forfeit and an equal-score board are not floats.
  
  In each score group, after the fewest floaters, it weighs [C7] (the floaters' scores) and then [C14]–[C21] in FIDE's order, over the previous round and the one before it. Two details:
  - **A moved-down player left unpaired (the Limbo, Art. 3.2.4).** It counts for [C18]/[C20] with the pre-2026 A.8 PSD value: its score less one point under the bracket's lowest. This follows a controller ruling on FIDE's intent; the 2026 text gives it none.
  - **The bye.** It is the last bracket's downfloater (Art. 1.9.1), so among equal-score candidates it goes first to one who did not downfloat the previous round, then to one who did not two rounds before.
  
  **New export.** `swissRoundFloats(round)` returns one round's floats.
  
  **Facts that are refused `CONFIG_INVALID`.** Facts are refused when they:
  - seat an entrant twice;
  - give a score that is not a finite number;
  - mark a forfeit other than those three;
  - miss a meeting: a pair in `played` that no round holds as a played board.
  
  **Deviations kept (recorded in X-SW-32).**
  - The colour criteria [C8]–[C13] are not applied.
  - Candidates that tie on every criterion resolve in the engine's order, not FIDE's S1/S2 transpositions and exchanges.
  - Two moved-down players may be seated together.
  - The bye is chosen before the brackets.
  - The whole-remainder fallback ignores the float criteria.
  - A requested half-point bye has no fact shape.
  
  **Deprecation.** `SwissHistory.floats` is deprecated. It is read only when `rounds` is absent, and then exactly as in 10.0.4; a pinned corpus proves the output byte-identical.
  
  **Other.** The testkit simulation now builds `rounds`. Pairing is not part of the fold, so no golden or `FOLD_EPOCH` moves. To adopt the change, the app sends `rounds` instead of `floats`, with every meeting in `played` held as a played board.

## 11.0.0

### Major Changes

- f373eca: W6 double elimination (format matrix): losers'-bracket drops that cross by the four-step cycle, a named refusal below 2 entrants, the `resetOwed` predicate with the `reset_owed` completion refusal, and places shared by losers'-bracket exit round with a completed-places check that reads relations. Design of record: seazn-club/seazn.club `docs/superpowers/specs/2026-11-23-format-matrix-w6-double-elim-design.md` (rulings 293–306); the rules are in `rules/cross-sport.md`.
  
  - BREAKING: `generateDoubleElim` crosses the losers'-bracket drops (X-DE-4, RB6-X2, rulings 295 and 300). For every field of 5 or more, the `awayFrom` of each LB drop round names a different winners'-bracket game: `lb-r{L}-i{j}` takes the loser of `wb-r{m+1}-i{lbDropGameRB6X2(m, G, j)}` with m = (L − 1) / 2, where it took `wb-r{m+1}-i{j}`. Fields of 4 or fewer are unchanged. Fixture ids, `round` values and every other feed are unchanged. Migration: a stored bracket keeps its stored edges. Never regenerate and diff a stored double elimination's feeds, and never derive an LB seat's source from the game index: read the stored feed.
  - BREAKING: `generateDoubleElim` throws `CONFIG_INVALID` `{ reason: "double_elim_needs_two", entrants }` below 2 entrants (X-DE-16). Before, it returned no fixture at all. `generateSingleElim` is unchanged. Migration: size-check before generating, and answer 0 lines below 2.
  - BREAKING: a double elimination's places are shared by losers'-bracket exit round (`bracketRanks`, `completeBracketStage`'s `finalRanks`; X-FR-6 … X-FR-8; rulings 297, 303, 305(d), 306(c)). Entrants out in one LB round share one rank, 1 + entrants placed above them (5 (shared), 7 (shared), 9 (shared) …); a winners'-bracket withdrawal ranks at the LB round of the seat it vacates. LB rounds are compared only with LB rounds, so per-lane rounds rank the same as the generator's. Before: strict by raw round, then seed, then id. `FinalPlace` is unchanged; `BRACKET_SHARED_RANKS` keeps its value and now bounds knockout, stepladder and page playoff only. Migration: any reader of `FinalPlace[]` must accept a tie of any size at any rank below the title, and a skipped rank.
  - BREAKING (meaning): in a double elimination `BracketFixture.walkedOver: "loser"` means the loser is out of the stage there (X-DE-1 amended, X-FR-3, RB6-F1, F4). A one-loss forfeit, award or retirement written with it now ranks as a withdrawal, at the vacated LB round, not by the second loss. Migration: write a one-loss forfeit or retirement as a plain loss (winner, loser, no `walkedOver`), and keep `walkedOver: "loser"` for withdrawn or disqualified entrants.
  - BREAKING: the completed-places check for a double elimination is different (`assertCompletedBracketPlaces`, `completeBracketStage`; X-FR-9). "At most two" and `BRACKET_SHARED_RANKS` no longer apply to it. After the structural check it refuses, in this order, each `CONFIG_INVALID` with `stageId`: `lane_missing` (`fixtureId`: a row with no `bracket`), `exit_round_unreadable` (`entrantId`, `fixtureId`), `title_shape` (`title`: `champion` | `joint` | `vacant` | `none`, `rankOne`), `exit_round_order` (`entrantId`, `rank`, `laterEntrantId`, `laterRank`), `exit_round_split` (`entrantId`, `rank`, `sameRoundEntrantId`, `sameRoundRank`), `not_competition_ranking`. Migration: pass `bracket` on every double-elimination row, and the generator's feeds on every row (the WB loser feeds above all).
  - BREAKING: `not_competition_ranking` now has TWO data shapes. For a double elimination it carries `{ stageId, entrantId, rank, expected }`; for knockout, stepladder and page playoff it still carries `{ stageId, rank, holders }`. Migration: a reader that formats this refusal branches on the stage kind, or reads only `reason`.
  - BREAKING: `completeBracketStage` refuses a void reset that the losers' champion earned (X-DE-12, ruling 298): it throws `STAGE_NOT_READY` `{ stageId, reason: "reset_owed", reset, grandFinal }`, checked after `no_final` and `fixtures_undecided`, and `isBracketStageComplete` is false. It applies only to rows that carry the new `BracketFixture.conditional`: a consumer still sending rows without it never sees `reset_owed`. Migration: set `conditional` on the reset row, decide owed or not with `resetOwed`, and never void a reset that is owed.
  - BREAKING: `bracketTitle` waits for an owed reset (X-DE-11). With `conditional` set and the reset owed, the deciding match is the reset, and the title is undefined until the reset decides something. Before, GF1's winner was the title when the reset was void. Migration: read the title from `bracketTitle` or `completeBracketStage`, never from GF1's winner.
  - BREAKING: new throws on reset wiring. When a `conditional` row exists, `resetOwed`, `bracketTitle`, `bracketRanks`, `isBracketStageComplete` and `completeBracketStage` can throw `CONFIG_INVALID` `reset_not_unique` (`fixtureIds`), `reset_feed_invalid` (`fixtureId`) or `grand_final_feed_invalid` (`fixtureId`); these carry no `stageId`. Migration: attach `homeFrom` / `awayFrom` to the reset and to GF1, and `bracket` to GF1's two source rows.
  - BREAKING (testkit): `simulateDivision`'s double-elimination outcomes change: crossed drops, places shared by exit round, and the reset is played only when `resetOwed` (a GF1 walkover with no loser now voids it). Migration: re-record any pinned double-elimination simulation output or replay expectation.
  - New: `lbDropGameRB6X2(m, games, i)` (`/scheduling`): the 0-based LB game that takes the loser of 0-based WB game `i` in the m-th drop after WB round 1. Refuses `CONFIG_INVALID` `drop_game_invalid` (`m`, `games`, `i`). A stored bracket is its stored edges: do not call it to interpret stored rows.
  - New: `resetOwed(fixtures)` (`/competition`): false when no row is `conditional`; else true iff GF1 has no walkover, names a winner and a loser, its winner is what GF1's LB feed delivered and its loser what its WB feed delivered. Seat order is never read.
  - New: `BracketFixture.conditional` (true on the reset row only), and the `reset_owed` `STAGE_NOT_READY` reason.
  - Rules: 26 W6 rows (rulings 293–306); X-DE-1, X-FR-1, X-FR-2, X-FR-3 amended; X-DE-1's status is now 294. The 14 engine rows (X-DE-2 … X-DE-6, X-DE-10 … X-DE-12, X-DE-16, X-CH-9, X-FR-6 … X-FR-9) are proved, with their `AWAITING_PROOF` entries removed; the 12 W6 app rows await proof ("W6 app PR B").
  - Stryker: no new file; legs `draws-3` (`bracket.ts`) and `competition-5` (`stage.ts`) owe a re-measure.
  - No fold change: `FOLD_EPOCH` and `FOLD_MINOR` are unchanged.

### Minor Changes

- 97090f3: Football's FIFA 2026 tie-break order now re-applies the head-to-head criteria to the teams still level, as FIFA World Cup 26 Regulations Art. 13 step 2 requires (owner approval 2026-11-23), with one named deviation in how often it re-applies (below). Before, it applied them once and went on to overall goal difference.
  
  **HEADS UP: EXISTING FOOTBALL STANDINGS WITH THREE OR MORE TEAMS LEVEL ON POINTS CAN REORDER ON READ.** Any football table ranked at read time by football's default order or by the `fifa2026` preset (no stored or pinned order of its own) is ranked by the new order on this version. A tie of two teams never moves: their own match is the whole head-to-head, so re-applying it decides nothing new.
  
  - **The order.** `FOOTBALL_TIEBREAKERS.fifa2026` is now `points, h2h_points, h2h_diff, h2h_for, h2h_reapply, diff, for, fair_play, lots`. Before, it was the same without `h2h_reapply`. It follows Art. 13 except for the two deviations named here: step 1 a) to c) are head-to-head points, goal difference and goals among the teams concerned. Step 2 applies a) to c) again "to the matches between the remaining teams only". Then come d) overall goal difference, e) overall goals and f) team conduct (`fair_play`: yellow −1, indirect red −3, direct red −4, yellow and direct red −5). Step 3 is FIFA's world ranking, which the product does not have, so a drawing of lots stands in for it (deviation RB2B-4, unchanged). Once d) to f) start, nothing goes back to head-to-head, as Art. 13 says: "the second step of the ranking does not restart".
  - **The default moves with it.** Football's `defaultTiebreakers` for league, group and americano reads that same list, so a new football division ranks by it. It still drops `fair_play` when the division does not track fair play (FB-TB-4). The Swiss default (FB-TB-5), the `uefa` and `classic` presets, and the cross-group order (`points, diff, for, fair_play, lots`) are unchanged. `fifa2026` and `uefa` now hold the same keys.
  - **What reorders.** A tie of three or more teams where step 1 separates some of them and leaves two or more still level. Those teams are now ranked on the matches among themselves only, before overall goal difference. Example: X, Y and Z have 6 points each. The mini-league puts Z first and leaves X and Y level, and X beat Y. X now ranks above Y, even when Y has the better overall goal difference. Before, Y was above X.
  - **What does not reorder.** These cases rank exactly as before:
    - a tie that step 1 settles;
    - a tie of two;
    - `h2hScope: "overall"`;
    - an incomplete mini-schedule (`partialSchedule`);
    - any order a division or stage stores itself, and any pinned order.
    In seazn.club a stage pins its order when it starts, so a started stage keeps the order it was pinned with. Only pending and new stages take this one, with one exception: when an organiser clears the own order of an active stage that has no score yet, `repinStageOwnRules` re-reads the live default and re-pins it, so that stage takes this order too.
  - **DEVIATION from Art. 13: the re-application repeats** (owner 2026-11-23). The order uses the existing `h2h_reapply` modifier (UEFA 20.01(d), IIHF), which reruns the block on each smaller subset left level, among that subset's own matches, until no subset shrinks. FIFA's text re-applies a) to c) once: "If no decision can be made through this procedure, criteria d) to f) below shall apply". The two differ only with four or more teams level in a table of five or more teams, or a double round-robin, when the first re-application itself leaves two level and their own match decides; FIFA's own (single round-robin) groups of four cannot reach it. Example (the rulebook's witness): A, B, C and D on 9 points, step 2 leaves C and D level, C beat D. The engine gives A, C, D, B; FIFA's text would give A, D, C, B on overall goal difference.
  - **No fold change.** `FOLD_EPOCH` and `FOLD_MINOR` are unchanged. Ranking a table is not part of a match's fold, and no golden stream, state, outcome, summary or standings delta moves.
  - **Rules.** FB-TB-1 (`rules/football.md`) now states step 2, cites Art. 13 and names the repeat as a deviation. FB-TB-2 says that `uefa` and FIFA 2026 now share an order. The status stays `deviation 197 2026-10-24`, because the owner's 2026-11-23 approval has no ruling number. The citation column cites it instead.

## 10.0.4

### Patch Changes

- 33cf1bc: Faster Swiss standings: `rankStandings` (and so `completeTableStage` and every refold of a Swiss stage) now indexes the Swiss ledger once per call and reads each entrant's Buchholz, Buchholz Cut-1, Sonneborn-Berger and opponents' goal difference once, instead of re-indexing the whole ledger on every comparison of the tie-break sort. The same applies to Sonneborn-Berger on a round-robin pool. The output is byte-identical (order, columns, tie-break traces, lots), so no fold moves and `FOLD_EPOCH` is unchanged. `buchholz`, `buchholzCut1`, `sonnebornBerger` and `opponentsDiff` keep their signatures and results. At 500 entrants, ranking a Swiss stage is 17-55x faster and the whole `completeTableStage` 6-25x (engine bench, median; e.g. badminton after round 7 of 7: rank 1.9 s -> 36 ms, stage 2.3 s -> 189 ms). Nothing to change in the app beyond taking the version.

## 10.0.3

### Patch Changes

- ef1e046: W5 app PR B rows proved (the last 3 W5 rules-reference entries closed: X-QS-2, X-ADJ-4, X-ADJ-5; app PR B proving paths appended on 26 more W5 rows)

## 10.0.2

### Patch Changes

- 79c7074: The package is now published as `@seazn-club/seazn-engine` (the repository moved from the `onryde` GitHub org to `seazn-club`, and GitHub Packages cannot move a package between owners). Consumers change the alias to `"@seazn/engine": "npm:@seazn-club/seazn-engine@^10.0.2"` and the scope line to `@seazn-club:registry=https://npm.pkg.github.com`. No code change.

## 10.0.1

### Patch Changes

- 4fa0666: W5 app PR A rows proved (37 rules-reference entries closed; proving paths on X-CU-4, X-PO-3, X-RT-1)

## 10.0.0

### Major Changes

- 6186199: W5 round robin (format matrix): an order-free line key, the late-entry catch-up set, pools seated by membership with a floor of two, withdrawal decisions that report their counts, best-Nth across unequal pools always normalised, a cross-pool first-round draw with no pool-mates, frozen Qualified / Out markers on a finished table, and reasoned points adjustments. Design of record: onryde/seazn.club `docs/superpowers/specs/2026-11-05-format-matrix-w5-round-robin-design.md` (rulings 276–291); the rules are in `rules/cross-sport.md`.
  
  - BREAKING: `QualStatus` gains `{ kind: "qualified" }`. An exhaustive switch over it needs the new member.
  - BREAKING: `qualificationStatus` on a complete stage no longer returns null when it has an order source. It reads frozen markers (X-QS-1): Qualified / Out from `QualificationInput.qualified` (who actually went through), else from the first `cut` active ids of `QualificationInput.order`. Both fields are new and optional. No order source, a malformed one, or a `qualified` that names no active row still gives null. A departed row stays null.
  - BREAKING: best-Nth no longer refuses unequal pools, and ignores `normaliseUnequalPools` (ruling 286). Every comparison across unequal pools drops each candidate's results against its pool's bottom k entrants (k = the pool's effective size minus the smallest supplying pool's, ruling 280); equal pools drop nothing. The normalised row is the full row minus the dropped results, so carried openings, sit-out awards and adjustments stay in. `normaliseUnequalPools` is `@deprecated` on `TakeRule` and `SlotDescriptor`: accepted, ignored, kept so stored progressions parse.
  - BREAKING: best-Nth over unequal pools needs `PoolTable.results`. A larger pool with none is STAGE_NOT_READY `pool_results_missing` (`pool`). A caller that passed no results and set the flag used to resolve on the raw rows.
  - BREAKING: a caller passing results over EQUAL pools with `normaliseUnequalPools: true` stops dropping a result.
  - BREAKING: a pool short of nth rows supplies no best-Nth candidate instead of refusing the comparison (RB5-U7); the minimum is taken over the supplying pools only. No supplying pool at all is STAGE_NOT_READY `best_nth_no_supplier` (`rank`, `available`).
  - BREAKING: `completeTableStage` with `TableStage.pools` (new: the seating, entrant → pool) seats each pool by membership, so a seated entrant with nothing played is a row. It refuses, each CONFIG_INVALID by name: a pool under two (`pool_too_small`, with `suggestedPools`), invalid rank locks (`rank_lock_out_of_range`, `rank_lock_duplicate_in_pool`, `rank_lock_unknown_entrant`), invalid adjustments (`adjustment_*`, below), a seated entrant the stage does not declare (`entrant_undeclared`), a seated entrant in another pool's result (`fixture_pool_mismatch`), and a result or award naming a declared entrant that is not seated (`entrant_unseated`, only when a result names the entrant; a waiting arrival with no result is not a row and not refused). Without `pools`, rank locks are validated per pool too: a lock outside its pool's range is a named refusal where `applyRankLocks` used to throw unnamed.
  - BREAKING: `SEEDING_BESTNTH_UNEQUAL_POOLS` is deprecated: no longer thrown (ruling 286). It stays in the error-code union so a client switching on it still compiles.
  - A withdrawal decision ignores a voided fixture even when the caller hands it in `played` with its result (RB5-W4); a walkover counts as played.
  - Adjustments rank in the sport's unit: the first of `points` and `wins` in the pool's cascade (`adjustmentUnitOf`). Where wins rank first (badminton, tennis, volleyball) an adjustment of N is N matches' worth on wins; otherwise points. `AdjustmentNote.unit` records it.
  - `crossGroupRulesOf` forwards the stage's `gamePoints`, so a reduced best-Nth row recomputes its Sonneborn-Berger in game points without a second wire. `CrossGroupRules.gamePoints` and `SourceTables.gamePoints` (an override) are new and optional. A reduced row holding `sberger` with no game-points rule is CONFIG_INVALID `game_points_missing`.
  - `ResolvedProgressionEntry` gains `pool` (the source pool of a best-Nth or group-rank qualifier) and `basis: ComparisonBasis` (`nth`, `matchesCounted` = the largest `played` among the candidates, carried openings and awards included, `dropped`, `levelWith`). `tieUnbroken` on a best-Nth entry now also covers a candidate the cross-group order left level; `basis.levelWith` names the cross-pool part.
  - New: `roundRobinLineKey(a, b, leg)`: the order-free key of a round-robin line. It refuses a self-pair, a leg that is not an integer of at least 1, and an empty id or one holding its `:` separator (`line_key_invalid`).
  - New: `lateEntryFixtures({ members, newcomer, legs, lines, byes, lastRoundNo })` (`ExistingLine`, `ByeSlot`, `CatchUpPlacement`, `CatchUpFixture`, `CatchUpResult`): the catch-up set for an entrant who joins a started round robin. A future bye holder's unstarted bye slot takes their fixture; the rest are appended as catch-up rounds after `lastRoundNo`. Order: leg first, then the earliest round the opponent played, then listed (seed) order. Within a leg the newcomer's sides alternate, and each pair's side flips between legs. Named refusals: `newcomer_is_member`, `legs_invalid`, `last_round_invalid`, `last_round_below_lines`, `nothing_to_add`.
  - New: `crossPoolDraw(seeded, shape, drawSeed)` (`PooledSeed`, `FirstRoundShape`, `CrossPoolDraw`): a first-round draw for `single_elim`, `stepladder` or `page_playoff` that keeps pool-mates apart, deterministic from the STORED draw seed. Named refusals: `no_qualifiers`, `tier_invalid`, `tiers_out_of_order`, `duplicate_entrant`, `tie_link_invalid`, `draw_seed_invalid`, `page_playoff_needs_four`, `pool_separation_impossible`.
  - New: `validatePoolSizes(pools, min = 2)` (`pool_too_small`, `suggestedPools`), `validateRankLocks(locks, entrants, pools?)` and `validatePointsAdjustments(adjustments, entrants)` (`adjustment_not_finite`, `adjustment_zero`, `adjustment_reason_missing`, `adjustment_unknown_entrant`): the write-time checks `completeTableStage` runs, for the app to call before it stores.
  - New: `TableStage.adjustments` (`PointsAdjustment`: `entrantId`, `delta`, `reason`, `at`) fold into the pool's table before the cascade, and count toward its counted fixtures. A seated stage refuses an adjustment for an unseated entrant (`adjustment_unseated`). `PoolTable.notes` carries one `AdjustmentNote` per adjustment.
  - New: `PoolTable.expunged`: entrants a withdrawal expunged. An expunged entrant is never a best-Nth candidate and counts in no pool's effective size. One that the pool has no row for, or that its results still name, is CONFIG_INVALID (`expunged_not_in_pool`, `expunged_has_results`).
  - New: the `entrant_withdrawn` `DivisionEvent` carries `played` and `scheduled` under `void_remaining`: the counts the 50 percent decision used (X-WDT-4).
  - Stryker: `src/scheduling/catch-up.ts` joins leg `draws-1`.
  - Rules: X-RR-1..5, X-CU-1..5, X-PO-1..3, X-WDT-1..4, X-WDT-6, X-UP-1..5, X-PD-1..7, X-QS-1, X-ADJ-1..3 proved: 34 rows, with their `AWAITING_PROOF` entries removed. The W5 app rows still await proof (37 "W5 app PR A", 3 "W5 app PR B").

## 9.1.0

### Minor Changes

- d96daec: W5 round-robin rule rows (rulings 276-291) recorded, awaiting proof; no engine behaviour change.
  
  The testkit rule-id grammar accepts a three-letter area (X-WDT, X-ADJ, X-CUT); every id that parsed before still parses.

## 9.0.0

### Major Changes

- f0c63c4: Tennis: a set entered as its summary hands the serve on exactly as the same set played point by point would (T12-F2, seen on a phone in Seazn Capture S2-7). Tennis's fold epoch rises to 4 (FOLD_MINOR stays 0), so the server's 426 gate refuses tennis scoring writes from an epoch-3 client (the capture app on engine 8.x included) until it updates.
  
  - **The bug.** A tier-0 `tennis.set_summary` banked its set without advancing `state.serving`, while `serveContext`'s turn walk advanced across it. After any summary set with an odd number of games (6-3, 6-1, 7-6 …) `serveContext().serveOrderKnown` was false and `personId` null for the rest of the match, so apps hid the server for every later set. Example: a Grand Slam best of five, away tossed to serve, set 1 entered as 7-6 (7-5): home serves set 2's first game (Rule 5(b)), and the fold still said away.
  - **The rule (`bankSummarySet`, nested kernel).** Relative to the side due when the set opened, the same transitions the rally path applies: a set of standard games passes the serve when its games are odd (Rule 14); a tie-break set always passes it, since the tie-break's first server receives the next set (Rule 5(b)) — which is its games (7-6, 5-4) being odd, the tie-break banked as the one game it adds, the same parity on replay where a tie-break score was banked on its games alone; a match tie-break passes it when its turns of serve, `ceil(points / 2)`, are odd (App VI: no next set, no hand-off), and it opens with the side the summary sets leave due. The doubles pair order follows `expectedDoublesServer` as before; `personId` is now named after a summary set.
  - **What moves.** `state.serving`, a match tie-break's `tbFirstServer` and `summary.detail.serving`. 17 of tennis's 39 recorded golden streams were re-baselined (events, configs, outcomes and standings deltas byte for byte). No other sport uses the nested kernel.

## 8.0.0

### Major Changes

- 7efe8b8: Tennis records the toss: who serves first (TN-TS-1; owner ruling 233, Seazn Capture S2-7, 2026-11-12: "Toss event first"). Tennis's fold epoch rises to 3 (FOLD_MINOR stays 0), so the server's 426 gate refuses tennis scoring writes from an epoch-2 client (the capture app on engine 7.x included) until it updates.
  
  - **New event `tennis.toss` `{ serving: EntrantId }`** (strict: any other key is refused). It names the entrant who serves the match's first game (ITF Rule 9). It is accepted before `core.start` and after it, once per match while it is held, at any time before the match is over, play or not; a voided toss may be recorded again. A toss recorded after play seats the serve for the whole match exactly as if it had been recorded before play (`state.serving` and a live tie-break's first server are re-seated, and `serveContext` recomputes every past turn and the doubles pair order). A second live toss is refused `WRONG_PHASE`; a toss after an abandon too; a toss naming a non-entrant, or a malformed payload, is `INVALID_EVENT`; a toss after the match is decided is the fold's `ALREADY_DECIDED`. Undo is `core.void`.
  - **Serve order follows the toss.** `state.serving` and a new optional `NestedState.opener` (absent until a toss, so every ledger without one folds exactly as before: home serves first) are set to the toss's side, and `serveContext`'s turn walk starts from it, so `serveOrderKnown` stays true when away serves first: games alternate from that side, a tie-break's first server is the side due, the next set opens with its opponent (Rule 5(b)), the match tie-break carries the order in (App VI), and in doubles the side's first-named partner (`pairOrder`) serves its first service game.
  - **Pad.** `tennisPadRules.tossOpen(state)` is the fold's own predicate (exported from the nested kernel as `tossOpen`); false with no folded state. `padSpec` offers the toss (`pad.tennis.action.toss`, attribution `side` at `serving`) in a `pre` and a `live` panel (`pad.tennis.panel.toss`), each gated on no toss being held; a client chooses whether to show the live one after play. The toss sits at fidelity band 3, the points' band. `NestedToss` (the schema) is exported from the kernel.
  - **Ruling 112 applies to it as to any sport event:** a toss after the Start is play, so a walkover is no longer recordable after it (a retirement, a disqualification or a withdrawal is); a toss before the Start is not play. A client that controls the order and wants the walkover kept open sends the toss before `core.start`.
  - An epoch-2 engine refuses `tennis.toss` as an unknown event type on write and on replay, so a ledger holding one does not fold there at all.
  - Golden: two appended branch streams, tennis `doubles-noad-mtb10#90018` (`tennis.toss_away_serves`, the toss after the Start) and `#90019` (`tennis.toss_before_start`, before it), are the epoch-3 witnesses; no recorded stream moved. `tennis.schema.json` gains the event.

## 7.0.0

### Major Changes

- 67d687f: football: `extraTimeSubs` — Law 3's extra substitution and window in extra time
  
  A new optional football cfg key, `extraTimeSubs: { subs, windows }` (stage-scoped rule key), with no default. Once the match has reached extra time (ET_H1, ET_H2, or the shoot-out after extra time), the substitution cap is `maxSubs + subs` and the window cap is `subWindows + windows`, each only where its base cap is declared. Absent, every fold is unchanged. One reader, `effectiveSubCaps(cfg, phase)`: the fold's window check, football's `lineupPolicy` and the pad's `footballPadRules.subWindowsCap(cfg, phase)`. **Breaking:** `phase` is a new REQUIRED argument of `subWindowsCap` (pad and `sports/football`), so a caller that has not been updated fails to compile rather than quietly reading the cap before extra time; pass the match's phase.
  
  The kernel now asks a module's `lineupPolicy(cfg, state)` per lineup event with the state the event is judged in (the hook's `state` argument is new and optional), so `core.lineup.substitution` gets the extra-time cap too.
  
  Major, not minor: football's `FOLD_EPOCH` rises to 5. The key is opt-in and an epoch-4 client strips it, so a match that uses it folds differently there (GOLDEN-POLICY "Unexercised branches", the W2c precedent for opt-in keys), and a moved `FOLD_EPOCH` needs a major release. Found by the phone's replay of the 2022 World Cup final (F-R3).

### Patch Changes

- 8be8ffb: Rules reference: the 17 W4 app PR B rows (X-TP-1/2/3/6/7, X-FR-4/5, X-PL-2/5/6/7/8, X-SD-11, X-LE-14, X-CH-3/4/6) now name the app tests that prove them and the files that enforce them. X-WD-4's text now carries the vacant-title and third-place exceptions (rulings 267 and 274), and X-CH-3 says the title is reversed by Reinstate.

## 6.0.3

### Patch Changes

- 68697dd: A repair's greedy board keeps the organiser's order. `slotFixtures` takes an optional `current` (the organiser's board), and `buildSchedule` forwards its own `current` to it. With it, lines of one `roundNo` are placed in their order on that board — start time, then court order in `config.courts` — before falling back to fixture id; lines the board does not hold follow, by id. Before, same-round lines were ordered by fixture id alone, a random uuid.
  
  This is the board a repair ships when the placement service's board is rejected by the verifier (`verifier_rejected`). In a knockout repair with both semis played and caller-frozen, the solver is not told the frozen semis feed the final and third-place match, proposes a board with both before the semis, and the verifier rejects it. With the two lines clashing side by side, the id-ordered seed moved BOTH whenever the organiser had the higher-id line on the first court, so `repairDecomposedCpsat` reported `moved` 2 and minimality `upper_bound` about half the time, where one move and `proved` is right (seazn.club smoke #401). It now moves one line in either id order.
  
  What a caller sees changes only when `current` is supplied and non-empty: same-round lines may be placed in a different order, so `assignments`, `moved` and the D6 tie outcome can differ. Without `current` (or with an empty one) the seed is byte-identical to before.

## 6.0.2

### Patch Changes

- fb15395: A repair that ties greedy keeps the board that moves fewer matches. `buildSchedule` ships the greedy seed when the placement service's proved board ties it on every rung of the ladder (`already_optimal`), because shipping an indistinguishable board is churn. The seed ignores `current`, though: greedy orders sibling lines by fixture id. Since 6.0.1 bounds a fed line by its existing feeders, the seed is legal in a bracket repair where it used to be disqualified, so it reached the tie and shipped:
  
  - With both semis played and the final and third-place match clashing side by side, a repair moved both TBD lines whenever the organiser had the higher-id one on the first court, where moving one would do. `repairDecomposedCpsat` then reported `moved` 2 and minimality `upper_bound` instead of 1 and `proved`, depending on fixture id order.
  
  What a caller sees changes for one case. When `current` is supplied, the service proved our ladder, the two boards tie on it, and the service's board disturbs `current` less than the seed (fewer of its cards dropped, then fewer moved), `buildSchedule` now ships the service's board: `engine: "optimized"`, `status: "ok"`, and `moved` counted against `current` as before. On an equal count, on every run without `current`, on a reply that places fewer, and on a reply that did not prove our ladder, the seed ships exactly as before. The placement service is not told `current`, so this picks the better of the two tied boards; it does not search for the fewest moves.

## 6.0.1

### Patch Changes

- 02996c4: Greedy placer honours rest before a fed bracket line, and pinned or already-placed feeders. When the placement service refuses a bracket and `buildSchedule` falls back to greedy, `slotFixtures` now starts a line fed by another line no earlier than the feeder's end plus `effectiveRestMinutes(config, line)`, the same rule `validateAssignments` enforces (`order_before_feeder`, `order_inside_feeder_rest`). Greedy's own verifier flagged every line that broke it, and the seed dropped them; two cases did:
  
  - At any rest above 0, greedy started a fed line at its feeder's final whistle, so a bracket kept only its first round (a 4-entrant knockout placed 2 of 3 lines).
  - A feeder that was pinned (`locked`) or already on the board (`existing`) set no floor at all, at rest 0 included. With both semis pinned, Auto put the final before them.
  
  One floor now covers every fed shape (knockout rounds, third place, double-elimination loser feeds, page playoff and stepladder rungs), wherever the feeder sits: placed in this pass, pinned, or in `existing`. Boards with no feed into a movable line, and fed lines at rest 0 whose feeders are both movable, place exactly as before.
  
  What a caller sees changes for one case. If the new floor pushes a fed line past the horizon or past the last session window, the line is still not placed, but it is now reported as `no_slot` with detail `no_slot_horizon`, naming no feeder. Before, greedy placed it too early and the line came back as `order_before_feeder` (pinned feeder) or `order_inside_feeder_rest` (feeder plus rest), naming each feeder.

## 6.0.0

### Major Changes

- c204059: Cricket's summary reads the last super over, never a sum across them (CK-SO-4). Under `superOverStillTied: "repeat"` a tied super over is played again and only the last one decides, but `summary.headline` added every super over's runs into its ` · SO h–a` suffix, a score nobody made (a Final tied 9–9 and 36–36 before its third super over decided 32–36 read "SO 77–81").
  
  - `summary.headline` ends ` · SO 9–8` while there has been one super over (unchanged), and ` · SO<n> h–a` from the second on (` · SO3 32–36`): the runs of the last super over played or being played, home first. A side yet to bat in it reads 0.
  - `summary.detail.superOver` is that same super over's `{ home, away }`, not the sum.
  - BREAKING: cricket's `FOLD_EPOCH` rises from 3 to 4, because a phone computes and renders the summary. The server's epoch gate refuses all cricket scoring writes from an epoch-3 client until it updates. No golden stream moved (the corpus's one super over is a single pair); this is a manual major.

## 5.0.0

### Major Changes

- f76f06f: W4 knockout (format matrix): bracket ranks that can tie, a bracket that completes only when every fixture is settled, the title (champion, joint winners, vacant), a third place only behind two real semi-finals, and the first-loss plate feed. Design of record: onryde/seazn.club `docs/superpowers/specs/2026-11-04-format-matrix-w4-knockout-design.md` (rulings 263–275); the rules are in `rules/cross-sport.md`.
  
  - BREAKING: `finalRanks` is `FinalPlace[]` (`{ entrantId, rank }`), not `EntrantId[]`, on `CompletedBracketStage` and on the `stage_completed` `DivisionEvent` of bracket and table stages alike. A table stage ranks by position (rank = index + 1). A bracket stage's ranks may tie, but only at `BRACKET_SHARED_RANKS` (1, 2, 3, 4). At most two entrants share a rank: checked at completion only (`assertCompletedBracketPlaces`). Provisional reads may show more. `bracketRanks` returns `FinalPlace[]` too.
  - BREAKING (testkit): `SimulationResult.finalRanks` and `SimStageRecord.finalRanks` are `FinalPlace[]`, and `SimulationResult.champion` is the entrant ranked 1st (the rank-1 holder), not the first place listed.
  - BREAKING: `BracketStage.entrants` is required. It lists every entrant of the stage, including a withdrawn one and one in no fixture, in the order the bracket was drawn with. The ranks cover exactly these entrants, each once.
    - A repeat in the list is CONFIG_INVALID `duplicate_declared_entrant`.
    - Every ranking, provisional or final, passes the structural `assertBracketPlaces`. Each of these is CONFIG_INVALID: a fixture naming an undeclared entrant (`undeclared_entrant`), an entrant ranked twice (`duplicate_entrant`), a rank that is not a positive integer (`rank_not_positive_integer`), ranks out of order (`rank_order`), and a declared entrant left unranked (`missing_entrant`).
  - BREAKING: `isBracketStageComplete` is stricter, for every bracket kind. It needs a final, and EVERY fixture settled (decided, void or walkover): the earlier rounds, a third-place play-off and a double-elimination reset alike. The final alone no longer completes a stage. The new `undecidedBracketFixtures` names the fixtures still owed.
  - BREAKING: `completeBracketStage` refuses to rank an open bracket.
    - STAGE_NOT_READY `no_final` when no fixture is the final.
    - STAGE_NOT_READY `fixtures_undecided` naming every fixture still owed (`undecided`).
    - CONFIG_INVALID `no_title` when the settled final decided nothing (a void final with no reset after it).
    - It returns the new `title: BracketTitle` beside `finalRanks`.
  - BREAKING: at completion `assertCompletedBracketPlaces` holds the ranks to the strict shapes the stage's own fixtures declare: standard competition ranking, plus only the shared places those fixtures allow. `more_than_two`, `not_a_shared_rank`, `undeclared_shared_place` and `not_competition_ranking` are each CONFIG_INVALID there. A provisional read never takes this check.
  - BREAKING: `generateSingleElim` refuses a third place without two real semi-finals. `thirdPlace: true` with 2 or 3 entrants is CONFIG_INVALID `third_place_needs_two_semis` (`entrants`, `realSemis`). n = 2 used to drop the request silently, and n = 3 fed the play-off from a bye's absent loser.
  - BREAKING: `TakeRule` gains `{ kind: "firstLosses" }`, and `SlotDescriptor` gains `{ kind: "first_loss"; position }` (key `first:<p>`, label `slot.first_loss`). An exhaustive switch over either type needs the new member.
  - BREAKING: `placementTable` and `rank_range` keep ties.
    - `placementTable` accepts `FinalPlace[]`; an `EntrantId[]` still ranks by position. A list mixing the two forms is CONFIG_INVALID `mixed_places`, and places out of rank order are CONFIG_INVALID `places_out_of_order`.
    - `rank_range` takes by POSITION. A row whose rank another row shares comes back flagged `tieUnbroken`, with `tieBreak.key: "shared_place"`. A strict table resolves exactly the rows it did before.
    - `group_rank` and `best_nth` still find by rank.
  - New: `bracketTitle(fixtures)` is `{ kind: "champion" }`, `{ kind: "joint" }` or `{ kind: "vacant" }`. It is `undefined` while ANY final is unsettled, a pending double-elimination reset included, so no champion is named before the reset is played.
  - New: `SourceShape.firstLossCount` is the number of slots a `firstLosses` source expands to. At resolve time a field still open is STAGE_NOT_READY `first_loss_field_incomplete` (`pending`), and a count that differs from the field's size is STAGE_NOT_READY `first_loss_field_changed` (`expected`, `found`).
  - New: `firstLossField(rows)` refuses rows it cannot read, each CONFIG_INVALID: `first_loss_row_without_id`, `first_loss_row_without_status` and `first_loss_not_single_elimination` (a losers'-bracket or grand-final row). Rows given with none in round 0 are `first_loss_no_opening_round` (`lowestRound`): `BracketFixture.round` is 0-based, as the generators emit it. No rows at all is no main draw yet (`complete: false`), never refused.
  - Shared 3rd by default, so ranks change value: a knockout's two semi-final losers share 3rd (1, 2, 3, 3, then 5 …). Only a decided third-place play-off splits them into 3rd and 4th, and a voided play-off still shares 3rd, never a seed split. A bracket that 3.x ranked by splitting its semi-final losers by seed ranks them level now. Below the semi-finals every rank is strict: elimination round (later first), then seed, then entrant id, each rank `max(previous + 1, placed + 1)`.
  - Vacant 3rd: a play-off that neither side played (double walkover) leaves 3rd vacant, and both rank 4th (1, 2, 4, 4, 5 …).
  - Joint winners: `BracketFixture.jointWinners`, on a decided final with no winner, no loser and no walkover, ranks both finalists 1st (1, 1, then the 3rd-place block). Set in any other shape it is a wiring bug, CONFIG_INVALID with a named reason (and `fixtureId`): `joint_winners_not_final`, `joint_winners_side_missing`, `joint_winners_result_named` (a winner or loser recorded), `joint_winners_walked_over` and `joint_winners_not_decided`.
  - Vacant title: a final that both sides walked over ranks both finalists 2nd (2, 2, then the 3rd-place block), with `title: { kind: "vacant" }`.
  - Walkovers: a walkover loser is out at that fixture, and so are its onward loser feeds (the third place, page-playoff Q2, the losers' bracket). After a semi-final double walkover, the other semi-final's winner takes the final by walkover and nobody ranks 2nd (1, 3, 4 …).
  - Dead-seat attribution: an entrant who withdrew while their next opponent was still to be decided left that seat empty and stamped dead, and the side that arrived walked over it with no loser named. The seat's feed still names them, so the walkover is THEIR loss (`resolveDeadSeats`, read by `bracketRanks`, `assertCompletedBracketPlaces` and `firstLossField`).
    - A withdrawn finalist ranks 2nd. A withdrawn semi-final loser forfeits the play-off and ranks 4th. A winners'-bracket loser who withdrew before their losers'-bracket fixture is out there.
    - In the plate feed, a bye holder or a round-0 walkover winner who withdrew before their round-1 opponent was known is excluded (a forfeit), and the field completes instead of waiting forever.
    - A double walkover over dead seats seats each side its feed names: both lost there, so a final's title is vacant.
    - Mid-bracket, a not-yet-settled fixture's dead seat keeps its fed entrant in play.
    - A feed whose fixture names nobody (a double walkover, a void) attributes nothing. With no feed passed, nothing changes.
  - New: `BracketFixture.homeFrom` / `awayFrom` and `BracketFixtureRow.homeFrom` / `awayFrom`, optional, typed as the generator's `BracketSlotRef`: the fixture whose winner or loser fills each seat. The app must pass them on dead-seat rows. The new `resolveDeadSeats(rows)` is the one reader of them.
  - `BracketFixture.round` is 0-based. Map app rows once (`round_no − 1 − laneOffset`) for EVERY bracket read: ranks, completion, the title and the plate field alike.
  - Provisional ranks mid-bracket: an entrant still in play ranks above every entrant out, fewest losses first. A void final's seated sides count as still in.
  - `firstLossField` (the plate feed) reads everyone's first loss in the main draw. That is round 0, or round 1 for a bye holder or a round-0 walkover winner, never later.
    - Forfeits are excluded: walkover, retirement, disqualification and withdrawal are one engine input, `walkedOver`.
    - Losses are ordered by round, then bracket position, and the field reports whether it is complete. A voided round-0 line waits for nobody.
    - `BracketFixtureRow` gains optional `id`, `status`, `home`, `away`, `winner`, `walkedOver`, `bracket`, `thirdPlace`, `homeFrom` and `awayFrom`.
  - Stepladder: a seed who left before their rung ranks at that rung (X-SP-4). The rung is read from the draw seeds (`BracketStage.seeds`, by seed order), and only where the rung holds their empty seat. A missing seed, or no seed map, ranks them last, as before; it is never refused.
  - Page playoff: an entrant put out by a walkover ranks below one put out by play in the same round (X-SP-5). Every other bracket kind keeps round, then seed, then id.
  - Rules: X-SD-3, X-SD-4, X-SD-5, X-TP-4, X-TP-5, X-CH-1, X-CH-7, X-FR-1, X-FR-2, X-FR-3, X-PL-3, X-PL-4, X-SP-1, X-SP-2, X-SP-4, X-SP-5 proved: 16 rows, with their `AWAITING_PROOF` entries removed. The W4 app rows still await proof (37 "W4 app PR A", 17 "W4 app PR B").
  - No fold change: no `FOLD_EPOCH` or `FOLD_MINOR` entry moves (`competition/` and `scheduling/` are rank-time, not folded).

## 4.0.0

### Major Changes

- f94a767: Cricket, for the S2-4 phone design (onryde/seazn.club.capture `docs/specs/2026-11-07-s2-4-cricket-design.md` §7.3, its rulings 71, 75 and 76). Cricket's fold epoch rises to 3 (FOLD_MINOR back to 0), so the server's 426 gate refuses cricket scoring writes from an epoch-2 client until it updates.
  
  - **Exports (ruling 276; phone ruling 71).** `cricketPadRules` gains `noBallDismissalKinds` and `wideDismissalKinds`, frozen copies of the fold's own sets (CK-NB-1, CK-WD-1), and `@onryde/seazn-engine/sports/cricket` exports `orderFromLineup`, the batting and bowling order the fold builds from a team sheet. Additive.
  - **Hand strike swap (CK-SS-1, ruling 277; phone ruling 76).** On the write path a ball that names exactly the fold's pair reversed (the same two batters, ends swapped) is accepted, with no event of its own. A third batter, or a one-end change outside the unfaced-incoming rule, is still refused. No fold moves: replay already adopted the ledger's pair.
  - **Mid-over bowler change (CK-BC-1, CK-BO-3, ruling 278; phone ruling 75; MCC Law 17.8).** A new event, `cricket.bowler.change` `{ bowler, reason?: "incapacitated" | "suspended" | "other" }`, hands the over in progress to another bowler, who completes it from the same end: later balls of the over name and are credited to them, so each bowler's figures get the balls they bowled. The incoming bowler may not have bowled the previous over or any part of this one; no bowler of a split over may bowl the next (Law 17.7). Each is charged a whole over toward `maxOversPerBowler` for the part, and neither is credited a maiden for it (the scorecard's `OverLog` gains an optional `bowlers` list for a split over). The change is refused with no over in progress, at summary fidelity and in a super over (CK-SO-3), sits at fidelity band 3, is offered by `padSpec` in the Innings drawer (`pad.cricket.action.bowlerChange`) and is dropped by `coarsen`. `FineInnings` gains four optional fields (`overSpells`, `prevOverBowlers`, `partOvers`, `partOverBalls`), absent until a change happens. New exports: `CricketBowlerChange`, `eligibleChangeBowlers`, `oversUsed` and the `OverSpell` type; `eligibleBowlers` now honours a split previous over and part overs. A ball that names another bowler mid-over with no change event is still refused on write and credited to the over's bowler on replay, so no stored ledger is re-credited.
  - Golden: one appended branch stream, cricket `t20#90016` (`cricket.mid_over_bowler_change`), is the epoch-3 witness; no recorded stream moved. `cricket.schema.json` gains the event.

### Patch Changes

- c42a4b7: Rules: the W4 knockout family's signed rules (owner rulings 263–274, 2026-11-04), recorded ahead of the code on the owner's "approve and record all rules in engine" (ruling 274). The design of record is onryde/seazn.club `docs/superpowers/specs/2026-11-04-format-matrix-w4-knockout-design.md`, and the rulebook is `rulebook-W4-knockout.md` beside it.
  
  - 70 new rows in `rules/cross-sport.md`, in nine new areas: X-SD (draw and bracket generation), X-LE (late entry after Start), X-LL (vacated seat and lucky loser), X-PL (plate), X-QM (qualifying → main), X-TP (third place), X-CH (champion, joint winners, vacant title), X-FR (final ranks and history) and X-SP (stepladder and page playoff). Each row cites its W4 rulebook id (RB4-…). X-SD-4 is a recorded deviation (ruling 268: seeds stay on the fold, where BWF and ITF place seed bands by lot).
  - No row claims proof yet. Each new row has `proved by` `—` and an `AWAITING_PROOF` entry naming the W4 PR whose test proves it: 14 the W4 engine PR, 39 W4 app PR A, 17 W4 app PR B. Its citation says the same ("not yet implemented", or "proof owed" where an existing path already enforces it).
  - Two existing rows are amended in text and citation only, and keep their ids and statuses. In X-DW-3 and CK-KO-1, the hand-off "is W4" now points at the rows ruling 267 made (X-CH-3, X-CH-4, X-CH-6, X-TP-7).
  - Club separation (RB4-D7, RB4-D8, RB4-E8) is deferred by ruling 272 and has no row.
  - Text and checker data only: no code, export or fold table moves.

## 3.0.2

### Patch Changes

- a39bb86: Rules: X-SW-16 (`rules/cross-sport.md`) follows Format onto the Division rules card (onryde/seazn.club 58ad2c093c moved it off Settings). The row's proof and implementation paths named files that commit deleted or emptied of Swiss round code.
  
  - Enforced at: `apps/web/src/components/v2/rules/division-format.tsx` replaces `apps/web/src/components/v2/division-settings.tsx`, which no longer holds any Swiss round-count code.
  - Proved by: `apps/web/src/components/v2/rules/__tests__/division-format.test.tsx` replaces the deleted `apps/web/src/components/v2/__tests__/division-settings-derived-rounds.test.tsx`.
  - Text only: the rule's text, citation and status are unchanged, and no code, export or fold table moves.

## 3.0.1

### Patch Changes

- 18e54aa: Rules: BG-SW-1 (`rules/boardgame.md`) now states the chess Swiss colours rule onryde/seazn.club enforces since #1122 (owner 2026-11-03, UI5 item 4, with UI5 fix round 1's controller rulings Q2 and I1). The row described a colours switch that the app has removed.
  
  - A chess Swiss always balances colours. A create or a stage edit that turns them off is refused 422 `SWISS_CHESS_ALWAYS_ON`, before and after play starts. Turning them on is refused `SWISS_CHESS_LOCKED` once a board starts.
  - A stage stored off before the rule is not migrated, but it pairs in colour until its round 1 is paired, and a Format re-Apply stores it with colours on. Another sport's off is kept.
  - The round-1 colour lot clauses are unchanged. The status stays `signed 252 2026-10-31`, because the owner's 2026-11-03 decision has no ruling number. It is cited in the citation column.
  - Text only: no code, export or fold table moves.

## 3.0.0

### Major Changes

- 5f878e2: Scheduling: the solver ladder gains a seventh rung, `day_rank`, the earliest-day tie-break (owner ruling 2026-11-04, W3 X-SW-29), mirroring the placement service's new last rung.
  
  - BREAKING: `TIER_NAMES` gains `day_rank` (last) and `TIER_COUNT` is 7. `buildSchedule` trusts a placement proof only when the reply names this exact ladder, so against a placement service that still proves six rungs no proof is trusted: no `already_optimal`, and the D6 comparator (`isStrictlyBetter`) decides between the solver's board and greedy's. Ship it together with the placement service that proves `day_rank` (onryde/seazn.club.placement, `TIER_ORDER`); either side alone degrades every solve the same way. Released as a major so a caret range on 2.x cannot pick it up ahead of that service.
  - BREAKING: `BoardMetrics` gains `dayRankSum`: the sum, over every match with a grid day, of that day's dense index in time order (0 = the grid's first day; a match on no grid day counts 0; 0 with no `DayView`). A `BoardMetrics` object literal needs the new field.
  - `ladderTied` compares `dayRankSum` too, so a proved board that beats the seed only by playing earlier (greedy's board a day late, the solver's on the start day) ships instead of being kept as `already_optimal`. `isStrictlyBetter` still does not rank any day metric.
  - No fold change: no `FOLD_EPOCH` or `FOLD_MINOR` entry moves.

## 2.0.0

### Major Changes

- 5bba509: W3 Swiss (format matrix): pairing refusal and legality, FIDE C.07 art. 16 tie-breaks, bye = win points, Swiss default chains, round-order scheduling.
  
  - BREAKING: `pairRound` returns `SwissPairResult`: a `SwissRound` (`ok: true`) or a `SwissRefusal` (`ok: false`, `code: "SWISS_NO_LEGAL_PAIRING"`, a `reason`). Callers narrow on `ok`; a refused round seats nothing, not even the bye.
  - BREAKING: `pairRound`'s default search budget rises from 200,000 to 1,000,000 nodes (`SWISS_SEARCH_BUDGET`), and a new fourth argument sets it per call. A round the old budget gave up on (`search_limit`) may now be paired, and a call may run up to five times longer.
  - `pairRound` cost: the call is synchronous and bounded by its budget, which the search, the reason probe and the look-ahead share. A round that spends it all (a `search_limit` refusal, or a look-ahead ending `"unknown"`) is the worst case: 1.9 to 2.8 s for chess at n = 42 at the default budget on a development laptop, with the look-ahead on as the app sets it there (up to 3.5 s under load). The final review measured about 2 to 2.5 s, and the look-ahead at about twice the cost of a round without it. A server caller holding a lock, such as the division lock, can pass a smaller budget; running out stays a `search_limit` refusal or `nextRound: "unknown"`, never a wrong pairing.
  - BREAKING: `buildSwissTable` is now `buildSwissLedger`, which assembles the ledger by round (`SwissLedgerFixture`s, `opts.rounds`, `opts.drawPoints`, `opts.absent`).
  - BREAKING: `SwissGame` changes shape: `round` is required, `unplayed` is a category (`UnplayedRound`: "bye", "forfeit_win", "forfeit_loss", "absent" or "absent_last") instead of a boolean, and an unplayed card carries its 16.4 `cap`. `SwissRow` gains `adjusted` (16.3).
  - BREAKING: a Swiss ledger `TableStage` (`swiss: true`) must name `swissDraw` (`swissDrawFactsOf`), `rounds` whenever a bye or an absence stands, and a `roundNo` on every counted fixture; a missing one is CONFIG_INVALID.
  - BREAKING: a Swiss ledger `TableStage` must also name `swissAbsentRounds`, an empty map when nobody entered late or withdrew, and each counted fixture on it with a `result` must name `TableFixture.unplayed`: `null` for a game played, else `unplayedSidesOf`'s answer (which is `null` for a played result). Leaving either out is CONFIG_INVALID; it used to read as nobody absent and the game played, which ranks a plausible wrong Buchholz, Cut-1 and head-to-head.
  - BREAKING: `TableStage` is now a type alias over a union (the Swiss ledger arm and the rest), not an interface, so `interface X extends TableStage` no longer compiles; use an intersection type instead.
  - BREAKING: `RankContext.pointsUnit` ("whole" or "half") is new, and `rankStandings` refuses a Swiss ledger (`swiss`) passed without it (CONFIG_INVALID). `completeTableStage` passes the stage's `rules.points.unit` itself.
  - BREAKING: Buchholz, Buchholz Cut-1 and Sonneborn-Berger change value on Swiss stages. On any stage with a bye, a forfeit or a missed round, an unplayed round now scores against FIDE C.07 (2026) art. 16's dummy (the entrant's own score, capped at D × R or, for a forfeit, at the scheduled opponent's adjusted score), replacing the C.07 (2023) virtual opponent (the score before the round plus a draw for each round left); this can change the order. On every Swiss stage the displayed columns are now in the table's own points: Buchholz is ÷ 2 only on a half-point table (it was always ÷ 2), and SB ÷ 4 on a half-point table but ÷ 2 on a whole-point one (it was always ÷ 4), so on a whole-point table the Buchholz, Cut-1 and SB columns read twice what 1.x showed.
  - BREAKING: `TiebreakerKey` gains `opp_diff` (Swiss only); exhaustive maps over it need the new key.
  - BREAKING: `ConflictDetailKind` gains `round_order_end`, `rounds_per_day`, `no_slot_round_barrier` and `no_slot_rounds_per_day`; exhaustive maps over it (a `Record<ConflictDetailKind, …>`) need the new keys.
  - BREAKING: `SwissConstraints.byeScore` and boardgame's `byeScore` cfg key are removed (X-SW-6): a bye always pays the win. boardgame FOLD_EPOCH 4 → 5. A stored cfg that still holds the key parses (zod strips it).
  - BREAKING: a bye pays win points. A pairing-allocated bye pays the stage's win, never the forfeit row, its award score or a bonus (X-SW-5). It used to be paid as a forfeit, so on a stage whose rule sets a forfeit row, an award score or a forfeit bonus, a bye's points change.
  - Absences: a late entrant's missed round, or a round after a withdrawal, is a zero-point unplayed round (`swissAbsentRounds`, X-SW-8).
  - Pairing: bye retry with no second bye, whole-group floats, a complete fallback search, soft home/away alternation outside chess, a one-round look-ahead (`lookAhead`, `nextRound`) and the final-round topscorer colour exception (`finalRoundMaxScore`).
  - Tie-breaks: forfeits count as unplayed rounds on the Swiss ledger and out of head-to-head (`TableFixture.unplayed`, `unplayedSidesOf`), Buchholz Cut-1 reads voluntary unplayed rounds first, and the Swiss default chain of ten sports is replaced (X-SW-9; boardgame's already matched and gains only its row, BG-TB-4).
  - Scheduling: a Swiss round starts only after the previous round ends (`roundBarrier: "end"`, X-SW-31), a round gap, a rounds-per-day cap, unpaired round slots, `existing[].dayIndex` (the placement service's `PinnedRow.day_index`), and played rows read through `roundSequenceRows` are pins.
  - Rules: X-SW-1..11 and the sport tie-break rows; close-out rows X-SW-12..30, X-SW-31, BG-SW-1, X-RB-1.

## 1.1.0

### Minor Changes

- b615c84: Sport modules declare their natural breaks: a new optional `SportModule.naturalBreaks` member (`{ kinds, opensAt(ev, before, after) }`) names the pauses a sport's own events open, each `minor` or `major`, so a client can air content in one without keeping a table of sports. `opensAt` is pure, answers only declared kinds, never a minor beside a major (the major is the break), and nothing for the event that ends the match. Exported from `@onryde/seazn-engine/sport` with `declareNaturalBreaks` and `breakSizeOf` (which refuses an undeclared kind with `CONFIG_INVALID`).
  
  Declared by eight of the eleven builtins: cricket (`over_end`, `innings_break`), football (`half_time`, `period_end`, `shootout_break`, `after_goal`), hockey (`quarter_end`, `half_time`, `shootout_break`, `after_goal`), ice hockey (`period_end`, `shootout_break`, `after_goal`), tennis (`changeover`, `set_end`), badminton (`interval`, `game_end`), table tennis (`timeout`, `game_end`) and volleyball (`timeout`, `set_end`). The break before a shoot-out (football's kicks from the penalty mark, FIH's shoot-out, the IIHF's game-winning shots) is one kind, `shootout_break`, in all three. Boardgame, carrom and generic declare none. No fold, state or schema change.

### Patch Changes

- ce56475: Give the Stryker leg core-2 its own runner heap cap of 4096 MB (every other leg keeps 2560) and record its measured run: 888 mutants, 187.8 minutes, timeout 282. Mutation config and sizing data only, no engine source change.
- 14a0bfd: Stryker mutant-count drift is a warning on pull request and push CI and a failure on mutation.yml's weekly run and `group=all` dispatches, which now also run cold (no incremental restore). CI policy only, no engine source change.
- 92795aa: Re-measure the Stryker legs whose mutant counts moved past the sizing drift; timeouts and fan-out quotes re-derived. Sizing data only, no engine source change.

## 1.0.0

### Major Changes

- 0260d0b: First stable release from onryde/seazn.club.engine; no behaviour change from onryde/seazn.club@5a67fbf37d (engine-split-base)
