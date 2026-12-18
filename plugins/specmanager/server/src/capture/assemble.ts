// `--assemble` (R5, R7): no capture. The cell PNGs are already in the run
// folder, taken by hand or with `simctl`/`adb`; the helper compares them and,
// when Chrome is found, adds the mockup tiles and the sheets.

import fs from "node:fs";
import path from "node:path";

import { listCells, type CaptureList } from "./list.js";
import { REPORT_FILE, type CaptureReport } from "./report.js";
import type { CellResult } from "./run.js";

/** Why a listed cell has no PNG under `--assemble`. */
export const NO_PNG = "no PNG in the run folder";

/** The run folder's earlier `capture-report.json`, or null when absent or unreadable. */
export function earlierReport(dir: string): CaptureReport | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, REPORT_FILE), "utf8")) as CaptureReport;
  } catch {
    return null;
  }
}

/**
 * Every listed cell from the PNGs in `dir`: present, or failed with `NO_PNG`.
 * A cell the earlier report captured keeps its text, words and `unstable`.
 */
export function assembleCells(list: CaptureList, dir: string, earlier: CaptureReport | null): CellResult[] {
  const byHand = new Set(list.states.filter((s) => s.byHand).map((s) => s.id));
  return listCells(list).map((c) => {
    const present = fs.existsSync(path.join(dir, c.file));
    const before = earlier?.cells?.find((e) => e.file === c.file && (e.outcome === "captured" || e.outcome === "unstable"));
    return {
      ...c,
      error: present ? null : NO_PNG,
      unstable: present && before?.outcome === "unstable",
      byHand: byHand.has(c.state),
      text: present ? (before?.text ?? null) : null,
      words: present ? (before?.words ?? null) : null,
      status: null,
    };
  });
}
