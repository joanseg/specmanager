// Compare a run's cells with the previous run (R9, R10): one status per cell,
// and the states whose sheet the reviewer must view.
import fs from "node:fs";
import path from "node:path";
import { cellStatus } from "../core/evidence-compare.js";
/** Statuses the reviewer must look at; only `unchanged` may be carried. */
export const LOOK_STATUSES = ["new", "changed", "recheck", "failed"];
/** The previous run's cell for `file`, matched by its screenshot name. */
function previousCell(prev, file) {
    return prev?.cells.find((c) => c.screenshot === file);
}
/**
 * Set each cell's `status`. A failed cell is `failed`; a cell with no PNG in
 * `dir` (a by-hand state not assembled yet) has none; an `unstable` one with a
 * previous cell is `changed`. With no previous manifest every captured cell is `new`.
 */
export function compareCells(cells, dir, prevDir, prev) {
    for (const c of cells) {
        if (c.error !== null)
            c.status = "failed";
        else if (!fs.existsSync(path.join(dir, c.file)))
            c.status = null;
        else {
            const prevCell = previousCell(prev, c.file);
            const status = cellStatus(c.file, dir, prev ? prevDir : null, prevCell);
            c.status = c.unstable && status !== "new" ? "changed" : status;
        }
    }
}
/** State ids, in list order, with a cell the reviewer must look at. */
export function statesToView(cells) {
    const out = [];
    for (const c of cells) {
        if (c.status !== null && LOOK_STATUSES.includes(c.status) && !out.includes(c.state))
            out.push(c.state);
    }
    return out;
}
