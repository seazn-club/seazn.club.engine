---
"@seazn-club/seazn-engine": major
---

Ice hockey: a goal ends the penalty the rule book says it ends (IH-SU-1; owner ruling 335, 2026-12-23). Ice hockey's fold epoch rises to 4 (FOLD_MINOR stays 0). **A capture app must update to score ice hockey:** the server's 426 gate refuses every ice hockey scoring write from an epoch-3 client, not only the penalties. Edition used: IIHF Official Rule Book 2024/25, Rules 16.2 and 19 and Appendix IV Table 14; the 2026/27 edition was not reachable on 2026-12-23.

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
