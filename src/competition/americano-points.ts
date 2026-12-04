// W7a (design §5.1; rulebook RB7-S2, RB7-S3, RB7-S5; rows X-AM-9, X-AM-10) — the americano/mexicano points table, read.
// The table itself is each sport module's own `americano` entry (`AmericanoDecl`, core/events.ts), declared by carrom,
// generic, badminton, tabletennis and tennis; this file is the one reader the builder, the server and the table share, so
// a sport without an entry is refused in one place (R28: the assumption is a guard). It reads no sport by name.
import { EngineError } from "../core/errors.ts";
import type { AnySportModule } from "../sport/module.ts";

/** Why a sport (or this cfg of it) cannot hold an americano/mexicano stage. */
export type AmericanoRefusal =
  | { reason: "no_points_unit"; sport: string } // RB7-S3: the sport has no entry in the points table
  | { reason: "result_mode_win_loss"; sport: string }; // RB7-S5, generic only: win_loss has no points unit ("choose Score")

/** RB7-S3, S5 — the refusal for an americano/mexicano stage of `module` under its resolved `cfg`, or null when the sport's
 *  entry admits it. A missing cfg (null or undefined) reads as `{}`: it answers instead of throwing, and generic, whose
 *  `resultMode` it then lacks, is refused as `result_mode_win_loss` (its entry admits only `resultMode: "score"`). */
export function americanoRefusal(module: AnySportModule, cfg: unknown): AmericanoRefusal | null {
  const decl = module.americano;
  if (decl === undefined) return { reason: "no_points_unit", sport: module.key };
  if (decl.admits !== undefined && !decl.admits(cfg ?? {})) return { reason: "result_mode_win_loss", sport: module.key };
  return null;
}

/** RB7-S2, S4 — the pair's points from a fixture's folded `state`: the smallest unit each side won, summed across every
 *  game or set played (each player of the pair banks the pair's figure). Throws CONFIG_INVALID
 *  `{ reason: "no_points_unit", sport }` for a sport without an entry. */
export function americanoPairPoints(module: AnySportModule, state: unknown): { home: number; away: number } {
  const decl = module.americano;
  if (decl === undefined) {
    throw new EngineError("CONFIG_INVALID", `${module.key} has no americano points unit`, { reason: "no_points_unit", sport: module.key });
  }
  return decl.pointsWon(state);
}
