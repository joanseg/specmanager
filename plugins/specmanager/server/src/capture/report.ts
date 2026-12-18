// What the helper tells the reviewer (R6, R10): a table on stdout and
// `capture-report.json` in the run folder. Both are scrubbed of every env value.

import fs from "node:fs";
import path from "node:path";

import type { CaptureStatus } from "./compare.js";
import type { MockupResult } from "./mockups.js";
import type { SheetResult } from "./render-sheets.js";
import type { CellResult } from "./run.js";
import { scrub } from "./secrets.js";

/** The report's file name inside the run folder. */
export const REPORT_FILE = "capture-report.json";

/** A cell's one-word outcome. */
export type CellOutcome = "captured" | "unstable" | "failed" | "by-hand";

export function cellOutcome(c: CellResult): CellOutcome {
  if (c.error !== null) return "failed";
  if (c.byHand) return "by-hand";
  return c.unstable ? "unstable" : "captured";
}

/** What the cells were compared with (R9). */
export interface ReportPrevious {
  /** The `--previous` folder, or null when none was given. */
  dir: string | null;
  /** False when there was no folder or it holds no manifest: every cell is then `new`. */
  manifest: boolean;
  /** Chrome's version in the previous run's report, when known. */
  chrome: string | null;
}

/** Everything one run did, as written to `capture-report.json`. */
export interface CaptureReport {
  chrome: string;
  elapsedMs: number;
  previous: ReportPrevious;
  /** The files the reviewer must view (R10): sheets, or cell PNGs when no sheet was built. */
  view: string[];
  cells: {
    state: string;
    theme: string;
    width: string;
    file: string;
    outcome: CellOutcome;
    error: string | null;
    words: number | null;
    text: string | null;
    status: CaptureStatus | null;
  }[];
  mockups: MockupResult[];
  sheets: SheetResult[];
}

/** The report for a run. */
export function buildReport(
  cells: CellResult[],
  mockups: MockupResult[],
  chrome: string,
  elapsedMs: number,
  previous: ReportPrevious = { dir: null, manifest: false, chrome: null },
  view: string[] = [],
  sheets: SheetResult[] = []
): CaptureReport {
  return {
    chrome,
    elapsedMs,
    previous,
    view,
    cells: cells.map((c) => ({
      state: c.state,
      theme: c.theme,
      width: c.width,
      file: c.file,
      outcome: cellOutcome(c),
      error: c.error,
      words: c.words,
      text: c.text,
      status: c.status,
    })),
    mockups,
    sheets,
  };
}

/** The comparison line: each status's count, or why every cell is new. */
function compareLine(report: CaptureReport): string {
  const { previous, cells } = report;
  if (previous.dir === null) return "No previous run: every cell is new";
  if (!previous.manifest) return `${previous.dir} has no manifest.json: every cell is new`;
  const statuses: CaptureStatus[] = ["new", "changed", "recheck", "unchanged", "failed"];
  const counts = statuses.map((s) => `${cells.filter((c) => c.status === s).length} ${s}`);
  return `Compared with ${previous.dir}: ${counts.join(", ")}`;
}

/**
 * One line per cell and mockup tile, then the totals with Chrome's version and
 * the elapsed time, the comparison, and the files to view.
 */
export function reportTable(report: CaptureReport): string[] {
  const { cells, mockups, sheets } = report;
  const width = Math.max(0, ...[...cells, ...mockups, ...sheets].map((c) => c.file.length));
  const status = (c: CaptureReport["cells"][number]): string => {
    if (c.outcome === "failed") return `failed: ${c.error}`;
    if (c.outcome === "by-hand") return `by hand${c.status === null ? "" : ` · ${c.status}`}`;
    const words = c.words === null ? "" : ` · ${c.words} words`;
    return `${c.outcome}${words}${c.status === null ? "" : ` · ${c.status}`}`;
  };
  const lines = cells.map((c) => `${c.file.padEnd(width)}  ${status(c)}`);
  lines.push(...mockups.map((m) => `${m.file.padEnd(width)}  ${m.error === null ? "captured" : `failed: ${m.error}`}`));
  const sheetStatus = (x: SheetResult): string =>
    x.error === null ? `sheet ${x.width}×${x.height}${x.scale < 1 ? ` · scale ${x.scale}` : ""}` : `failed: ${x.error}`;
  lines.push(...sheets.map((x) => `${x.file.padEnd(width)}  ${sheetStatus(x)}`));
  const count = (o: CellOutcome): number => cells.filter((c) => c.outcome === o).length;
  const captured = count("captured") + count("unstable");
  const hand = count("by-hand") ? `, ${count("by-hand")} by hand` : "";
  const mockFailed = mockups.filter((m) => m.error !== null).length;
  const tiles = mockups.length ? `, ${mockups.length - mockFailed} mockups (${mockFailed} failed)` : "";
  lines.push(
    `${captured} captured (${count("unstable")} unstable), ${count("failed")} failed${hand}${tiles} · ${report.chrome} · ${(report.elapsedMs / 1000).toFixed(1)} s`
  );
  lines.push(compareLine(report));
  const before = report.previous.chrome;
  if (before !== null && before !== report.chrome) {
    lines.push(`Chrome changed since the previous run: ${before} → ${report.chrome}; expect every cell changed`);
  }
  lines.push(report.view.length ? `View: ${report.view.join(", ")}` : "View: none");
  return lines;
}

/** `value` with every string in it scrubbed of `secrets`. */
export function scrubDeep<T>(value: T, secrets: string[]): T {
  if (typeof value === "string") return scrub(value, secrets) as T;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, secrets)) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubDeep(v, secrets)])) as T;
  }
  return value;
}

/** Write `capture-report.json` into `dir`, scrubbed. */
export function writeReport(dir: string, report: CaptureReport, secrets: string[]): void {
  fs.writeFileSync(path.join(dir, REPORT_FILE), `${JSON.stringify(scrubDeep(report, secrets), null, 2)}\n`);
}
