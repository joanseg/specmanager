// Compare a run's cell PNGs with the previous run's (R9). Used by the capture
// helper (`--previous`) and by core when it checks a carried cell.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
/** SHA-256 (hex) of a file's bytes; null when the file is absent. */
export function fileSha256(file) {
    let bytes;
    try {
        bytes = fs.readFileSync(file);
    }
    catch (err) {
        if (err.code === "ENOENT")
            return null;
        throw err;
    }
    return createHash("sha256").update(bytes).digest("hex");
}
/** True when an earlier cell's issues mean it must be looked at again. */
function needsRecheck(cell) {
    return cell.issues.some((i) => i.kind === "spec-conflict" || (i.kind === "mismatch" && (i.severity === "high" || i.severity === "medium")));
}
/**
 * Status of cell PNG `name` in `runDir` against the previous run:
 * `new` with no previous run, cell or file; `changed` when the bytes differ;
 * `recheck` when the bytes match but the earlier cell had a high or medium
 * mismatch or a spec-conflict; otherwise `unchanged`.
 */
export function cellStatus(name, runDir, prevDir, prevCell) {
    if (prevDir === null || prevCell === undefined)
        return "new";
    const prev = fileSha256(path.join(prevDir, name));
    if (prev === null)
        return "new";
    if (fileSha256(path.join(runDir, name)) !== prev)
        return "changed";
    return needsRecheck(prevCell) ? "recheck" : "unchanged";
}
/** The run in which a previous cell was last looked at: its `carriedFrom`, else that run. */
export function lastLooked(prevCell, prevRun) {
    const carried = prevCell.carriedFrom;
    return carried ?? prevRun;
}
