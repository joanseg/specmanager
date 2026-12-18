// Compare a run's cell PNGs with the previous run's (R9). Used by the capture
// helper (`--previous`) and by core when it checks a carried cell.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { UiEvidenceCell } from "./types.js";

/** SHA-256 (hex) of a file's bytes; null when the file is absent. */
export function fileSha256(file: string): string | null {
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  return createHash("sha256").update(bytes).digest("hex");
}

export type CellStatus = "new" | "changed" | "unchanged" | "recheck";

/** True when an earlier cell's issues mean it must be looked at again. */
function needsRecheck(cell: UiEvidenceCell): boolean {
  return cell.issues.some(
    (i) => i.kind === "spec-conflict" || (i.kind === "mismatch" && (i.severity === "high" || i.severity === "medium"))
  );
}

/**
 * Status of cell PNG `name` in `runDir` against the previous run:
 * `new` with no previous run, cell or file; `changed` when the bytes differ;
 * `recheck` when the bytes match but the earlier cell had a high or medium
 * mismatch or a spec-conflict; otherwise `unchanged`.
 */
export function cellStatus(name: string, runDir: string, prevDir: string | null, prevCell?: UiEvidenceCell): CellStatus {
  if (prevDir === null || prevCell === undefined) return "new";
  const prev = fileSha256(path.join(prevDir, name));
  if (prev === null) return "new";
  if (fileSha256(path.join(runDir, name)) !== prev) return "changed";
  return needsRecheck(prevCell) ? "recheck" : "unchanged";
}

/** The run in which a previous cell was last looked at: its `carriedFrom`, else that run. */
export function lastLooked(prevCell: UiEvidenceCell, prevRun: string): string {
  const carried = (prevCell as UiEvidenceCell & { carriedFrom?: string }).carriedFrom;
  return carried ?? prevRun;
}
