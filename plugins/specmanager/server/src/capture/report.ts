// What the helper tells the reviewer (R6, R10): a table on stdout and
// `capture-report.json` in the run folder. Both are scrubbed of every env value.

import fs from "node:fs";
import path from "node:path";

import type { MockupResult } from "./mockups.js";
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

/** Everything one run did, as written to `capture-report.json`. */
export interface CaptureReport {
  chrome: string;
  elapsedMs: number;
  cells: {
    state: string;
    theme: string;
    width: string;
    file: string;
    outcome: CellOutcome;
    error: string | null;
    words: number | null;
    text: string | null;
  }[];
  mockups: MockupResult[];
}

/** The report for a run. */
export function buildReport(cells: CellResult[], mockups: MockupResult[], chrome: string, elapsedMs: number): CaptureReport {
  return {
    chrome,
    elapsedMs,
    cells: cells.map((c) => ({
      state: c.state,
      theme: c.theme,
      width: c.width,
      file: c.file,
      outcome: cellOutcome(c),
      error: c.error,
      words: c.words,
      text: c.text,
    })),
    mockups,
  };
}

/** One line per cell and mockup tile, then the totals with Chrome's version and the elapsed time. */
export function reportTable(report: CaptureReport): string[] {
  const { cells, mockups } = report;
  const width = Math.max(0, ...cells.map((c) => c.file.length), ...mockups.map((m) => m.file.length));
  const status = (c: CaptureReport["cells"][number]): string => {
    if (c.outcome === "failed") return `failed: ${c.error}`;
    if (c.outcome === "by-hand") return "by hand";
    return `${c.outcome} · ${c.words} words`;
  };
  const lines = cells.map((c) => `${c.file.padEnd(width)}  ${status(c)}`);
  lines.push(...mockups.map((m) => `${m.file.padEnd(width)}  ${m.error === null ? "captured" : `failed: ${m.error}`}`));
  const count = (o: CellOutcome): number => cells.filter((c) => c.outcome === o).length;
  const captured = count("captured") + count("unstable");
  const hand = count("by-hand") ? `, ${count("by-hand")} by hand` : "";
  const mockFailed = mockups.filter((m) => m.error !== null).length;
  const tiles = mockups.length ? `, ${mockups.length - mockFailed} mockups (${mockFailed} failed)` : "";
  lines.push(
    `${captured} captured (${count("unstable")} unstable), ${count("failed")} failed${hand}${tiles} · ${report.chrome} · ${(report.elapsedMs / 1000).toFixed(1)} s`
  );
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
