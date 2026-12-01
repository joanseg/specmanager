// Shared evidence pieces: the matrix a run is held to, cell tones, unique issues,
// "fixed since", and the coverage strip and verdict chip used by BuildPanel and EvidencePanel.

import { EvidenceRun, UiCheck, UiCheckCell, UiEvidenceCell, UiEvidenceManifest, UiIssue, UiVerdict } from "./types";

export const MAX_STRIP_STATES = 8;

/** h = high mismatch · m = medium mismatch · x = spec conflict · u = not captured · ok = clean. */
export type CellTone = "ok" | "h" | "m" | "x" | "u";

export interface Matrix {
  states: string[];
  themes: string[];
  widths: string[];
  /** Cells the run is held to: the UI check's, or the manifest's own for a legacy check. */
  cells: UiCheckCell[];
}

export const cellKey = (c: UiCheckCell): string => `${c.state}\u0000${c.theme}\u0000${c.width}`;

const unique = (xs: string[]): string[] => Array.from(new Set(xs));

/** The UI check's matrix, or — for a legacy one-line check — the axes the manifest captured. */
export function matrixFor(check: UiCheck | null, m: UiEvidenceManifest): Matrix {
  if (check?.matrix) {
    return {
      states: check.matrix.states.map((s) => s.id),
      themes: check.matrix.themes,
      widths: check.matrix.widths,
      cells: check.cells,
    };
  }
  return {
    states: unique(m.cells.map((c) => c.state)),
    themes: unique(m.cells.map((c) => c.theme)),
    widths: unique(m.cells.map((c) => c.width)),
    cells: m.cells.map(({ state, theme, width }) => ({ state, theme, width })),
  };
}

export function cellsByKey(m: UiEvidenceManifest): Map<string, UiEvidenceCell> {
  return new Map(m.cells.map((c) => [cellKey(c), c]));
}

export const isBlocking = (i: UiIssue): boolean => i.kind === "mismatch" && i.severity !== "low";

/** A cell's colour: its worst issue. Low and taste never colour a square. */
export function cellTone(cell: UiEvidenceCell | undefined): CellTone {
  if (!cell || cell.screenshot === null) return "u";
  if (cell.issues.some((i) => i.kind === "mismatch" && i.severity === "high")) return "h";
  if (cell.issues.some((i) => i.kind === "mismatch" && i.severity === "medium")) return "m";
  if (cell.issues.some((i) => i.kind === "spec-conflict")) return "x";
  return "ok";
}

export interface IssueEntry {
  issue: UiIssue;
  cells: UiCheckCell[];
}

/** Issues once each (an issue repeated across cells is one issue), with the cells it affects. */
export function uniqueIssues(m: UiEvidenceManifest): IssueEntry[] {
  const byKey = new Map<string, IssueEntry>();
  for (const c of m.cells) {
    for (const issue of c.issues) {
      const k = `${issue.severity}|${issue.kind}|${issue.text}`;
      const entry = byKey.get(k) ?? { issue, cells: [] };
      entry.cells.push({ state: c.state, theme: c.theme, width: c.width });
      byKey.set(k, entry);
    }
  }
  return Array.from(byKey.values());
}

export interface RunCounts {
  total: number;
  captured: number;
  high: number;
  medium: number;
  low: number;
  taste: number;
  conflicts: number;
}

export function runCounts(check: UiCheck | null, m: UiEvidenceManifest): RunCounts {
  const matrix = matrixFor(check, m);
  const byKey = cellsByKey(m);
  const captured = matrix.cells.filter((c) => (byKey.get(cellKey(c))?.screenshot ?? null) !== null).length;
  const issues = uniqueIssues(m).map((e) => e.issue);
  const count = (f: (i: UiIssue) => boolean): number => issues.filter(f).length;
  return {
    total: matrix.cells.length,
    captured,
    high: count((i) => i.kind === "mismatch" && i.severity === "high"),
    medium: count((i) => i.kind === "mismatch" && i.severity === "medium"),
    low: count((i) => i.kind === "mismatch" && i.severity === "low"),
    taste: count((i) => i.kind === "taste"),
    conflicts: count((i) => i.kind === "spec-conflict"),
  };
}

/**
 * Blocking issues of `prev` whose cells are clean in `cur`: each affected cell is
 * captured with no blocking issue. A renamed state counts as a new state.
 */
export function fixedSince(prev: UiEvidenceManifest, cur: UiEvidenceManifest): { high: number; medium: number } {
  const now = cellsByKey(cur);
  const clean = (c: UiCheckCell): boolean => {
    const cell = now.get(cellKey(c));
    return !!cell && cell.screenshot !== null && !cell.issues.some(isBlocking);
  };
  const fixed = uniqueIssues(prev).filter((e) => isBlocking(e.issue) && e.cells.every(clean));
  return {
    high: fixed.filter((e) => e.issue.severity === "high").length,
    medium: fixed.filter((e) => e.issue.severity === "medium").length,
  };
}

/** The run before `run` in `runs` (oldest first), if any. */
export function previousRun(runs: EvidenceRun[], run: string): EvidenceRun | undefined {
  const at = runs.findIndex((r) => r.run === run);
  return at > 0 ? runs[at - 1] : undefined;
}

export const VERDICT_LABEL: Record<UiVerdict, string> = { pass: "pass", fail: "fail", needs_human: "needs you" };

export function VerdictChip({ verdict }: { verdict: UiVerdict }) {
  return <span className={`verdict verdict--${verdict}`}>{VERDICT_LABEL[verdict]}</span>;
}

/**
 * The capture matrix at a glance: one column per state, one square per theme
 * (columns) × width (rows), coloured by the worst issue. Past `maxStates`
 * columns, a "+N". `large` draws bigger squares with state names under each column.
 */
export function CoverageStrip({
  check,
  manifest,
  large = false,
  maxStates = MAX_STRIP_STATES,
}: {
  check: UiCheck | null;
  manifest: UiEvidenceManifest;
  large?: boolean;
  maxStates?: number;
}) {
  const matrix = matrixFor(check, manifest);
  const byKey = cellsByKey(manifest);
  const shown = matrix.states.slice(0, maxStates);
  const more = matrix.states.length - shown.length;
  return (
    <span className={`cov${large ? " cov--lg" : ""}`} aria-label="coverage">
      {shown.map((state) => (
        <span key={state} className="cov__item" title={state}>
          <span className="cov__col" style={{ gridTemplateColumns: `repeat(${matrix.themes.length}, auto)` }}>
            {matrix.widths.flatMap((width) =>
              matrix.themes.map((theme) => (
                <i key={`${theme}/${width}`} className={`cov__cell cov__cell--${cellTone(byKey.get(cellKey({ state, theme, width })))}`} />
              ))
            )}
          </span>
          {large && <span className="cov__lbl">{state}</span>}
        </span>
      ))}
      {more > 0 && <span className="cov__more">+{more}</span>}
    </span>
  );
}
