// The Evidence drawer's state blocks (design screens 2-3): each state's mockup
// beside its theme × width captures, with how the reviewer reached it.

import { useState } from "react";
import { evidenceImageUrl } from "./api";
import { CellTone, Matrix, cellKey, cellTone } from "./evidenceParts";
import { EvidenceRun, UiCheck, UiCheckCell, UiEvidenceCell, UiIssue } from "./types";

/** Tile height for captures and mockups; widths follow each image's true aspect. */
export const TILE_PX = 236;

/** Worst-first order of a state's cells: blocking, then conflicts, then not captured, then clean. */
const TONE_RANK: CellTone[] = ["h", "m", "x", "u", "ok"];

export interface StateView {
  id: string;
  label: string;
  mockupScreen: number | null;
  /** Every cell of the matrix for this state, in theme-then-width order; `ev` is the manifest's cell. */
  cells: { cell: UiCheckCell; ev: UiEvidenceCell | undefined }[];
  rank: number;
}

/** The run's states, worst first (matrix order within a rank). */
export function stateViews(check: UiCheck | null, matrix: Matrix, byKey: Map<string, UiEvidenceCell>): StateView[] {
  const views = matrix.states.map((id) => {
    const meta = check?.matrix?.states.find((s) => s.id === id);
    const cells = matrix.themes.flatMap((theme) =>
      matrix.widths.map((width) => {
        const cell = { state: id, theme, width };
        return { cell, ev: byKey.get(cellKey(cell)) };
      })
    );
    const firstEv = cells.find((c) => c.ev)?.ev;
    const rank = Math.min(...cells.map((c) => TONE_RANK.indexOf(cellTone(c.ev))));
    return { id, label: meta?.label ?? id, mockupScreen: meta?.mockupScreen ?? firstEv?.mockupScreen ?? null, cells, rank };
  });
  return views
    .map((v, i) => ({ v, i }))
    .sort((a, b) => a.v.rank - b.v.rank || a.i - b.i)
    .map(({ v }) => v);
}

const allUncaptured = (s: StateView): boolean => s.cells.every((c) => cellTone(c.ev) === "u");

/** Open by default: anything blocking, in conflict, or not captured at all. Partly captured clean states fold. */
const opensByDefault = (s: StateView): boolean => s.rank < TONE_RANK.indexOf("u") || allUncaptured(s);

/** Rough aspect of a viewport `width` wide: sizes a gap, and a tile until its PNG loads. */
function guessAspect(width: string): string {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return "9 / 19.5";
  return `${w} / ${w >= 1000 ? Math.round(w * 0.625) : 844}`;
}

export interface NumberedIssue {
  issue: UiIssue;
  cells: UiCheckCell[];
  /** Run-wide number for a blocking mismatch; null for low and taste notes. */
  n: number | null;
}

const SEV_RANK = { high: 0, medium: 1, low: 2 } as const;

/** A state's mismatch and taste issues once each, worst first, with the cells each affects. */
function stateIssues(view: StateView): { issue: UiIssue; cells: UiCheckCell[] }[] {
  const byText = new Map<string, { issue: UiIssue; cells: UiCheckCell[] }>();
  for (const { cell, ev } of view.cells) {
    for (const issue of ev?.issues ?? []) {
      if (issue.kind === "spec-conflict") continue;
      const k = `${issue.severity}|${issue.kind}|${issue.text}`;
      const entry = byText.get(k) ?? { issue, cells: [] };
      entry.cells.push(cell);
      byText.set(k, entry);
    }
  }
  const rank = (i: UiIssue): number => (i.kind === "taste" ? 3 : SEV_RANK[i.severity]);
  return Array.from(byText.values()).sort((a, b) => rank(a.issue) - rank(b.issue));
}

/** Issues per state, numbered across the run in display order (blocking mismatches only). */
export function numberIssues(views: StateView[]): Map<string, NumberedIssue[]> {
  let n = 0;
  return new Map(
    views.map((v) => [
      v.id,
      stateIssues(v).map((e) => ({
        ...e,
        n: e.issue.kind === "mismatch" && e.issue.severity !== "low" ? ++n : null,
      })),
    ])
  );
}

/** Every state block of one run. */
export function StateBlocks({
  featureId,
  phase,
  run,
  views,
}: {
  featureId: string;
  phase: string;
  run: EvidenceRun;
  views: StateView[];
}) {
  const issues = numberIssues(views);
  // A run with nothing to open still shows its first state's tiles.
  const openFirst = !views.some(opensByDefault);
  return (
    <div className="ev-states">
      {views.map((s, i) => (
        <StateBlock
          key={`${run.run}/${s.id}`}
          featureId={featureId}
          phase={phase}
          run={run}
          view={s}
          issues={issues.get(s.id) ?? []}
          startOpen={opensByDefault(s) || (openFirst && i === 0)}
        />
      ))}
    </div>
  );
}

function StateBlock({
  featureId,
  phase,
  run,
  view,
  issues,
  startOpen,
}: {
  featureId: string;
  phase: string;
  run: EvidenceRun;
  view: StateView;
  issues: NumberedIssue[];
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const m = run.manifest;
  const mockup = m.mockups.find((x) => x.screen === view.mockupScreen);
  const url = (file: string): string => evidenceImageUrl(featureId, phase, run.run, file);
  const reasons = gapReasons(view);
  const conflicts = Array.from(
    new Set(view.cells.flatMap((c) => (c.ev?.issues ?? []).filter((i) => i.kind === "spec-conflict").map((i) => i.text)))
  );

  const head = (
    <>
      <button type="button" className="ev-state__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="ev-state__caret">{open ? "▾" : "▸"}</span>
        <span className="ev-state__name">{view.label}</span>
      </button>
      {view.mockupScreen !== null && (
        <span className="ev-state__mock">
          {open ? `against mockup ${view.mockupScreen}${mockup ? `, ${mockup.title}` : ""}` : `mockup ${view.mockupScreen}`}
        </span>
      )}
      <ReachChip view={view} />
    </>
  );

  if (!open) {
    return (
      <div className="ev-state ev-state--folded">
        {head}
        <FoldedSummary view={view} />
      </div>
    );
  }

  return (
    <div className="ev-state">
      <div className="ev-state__head">{head}</div>
      <div className="ev-state__row">
        {view.mockupScreen !== null && (
          <div className="ev-col-mock">
            <div className="ev-cap__lbl"><span>mockup {view.mockupScreen}</span></div>
            {mockup?.image ? (
              <Tile
                src={url(mockup.image)}
                file={mockup.image}
                tone="mock"
                alt={`Mockup ${view.mockupScreen}, ${mockup.title}`}
                width="390"
              />
            ) : (
              <div className="ev-gap"><b>No mockup image</b>The reviewer saved no picture of this screen.</div>
            )}
            <p className="ev-col-mock__note">
              Mockup {view.mockupScreen}
              {mockup ? `, ${mockup.title}` : ""}.{mockup?.image ? " Tap to see it full size." : ""}
            </p>
          </div>
        )}
        <div className="ev-col-caps">
          {view.cells.map(({ cell, ev }, i) => (
            <div key={cellKey(cell)} className="ev-cap">
              <div className="ev-cap__lbl">
                <span>{cell.theme} · {cell.width}</span>
                <CellNote ev={ev} />
              </div>
              {ev?.screenshot ? (
                <Tile
                  src={url(ev.screenshot)}
                  file={ev.screenshot}
                  tone={cellTone(ev)}
                  alt={`${view.label}, ${cell.theme}, ${cell.width}`}
                  width={cell.width}
                />
              ) : (
                <div className="ev-gap" style={{ aspectRatio: guessAspect(cell.width) }}>
                  <b>Not captured</b>
                  {reasons[i]}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <IssueList issues={issues} view={view} />
      {conflicts.map((text) => (
        <ConflictCard key={text} text={text} />
      ))}
    </div>
  );
}

/** Each uncaptured cell's reason; a reason already shown in this state reads "Same reason." */
function gapReasons(view: StateView): string[] {
  const seen = new Set<string>();
  return view.cells.map(({ ev }) => {
    const reason = ev ? ev.uncaptured ?? "" : MISSING;
    if (seen.has(reason)) return "Same reason.";
    seen.add(reason);
    return reason;
  });
}

const MISSING = "Missing from the reviewer's report";

/**
 * Split a spec-conflict text "Architecture, R4: quote / Mockup 3: quote" into
 * labelled sides; text without that shape is one unlabelled side.
 */
export function conflictSides(text: string): { label: string | null; quote: string }[] {
  const at = text.indexOf(" / ");
  const halves = at < 0 ? [text] : [text.slice(0, at), text.slice(at + 3)];
  return halves.map((h) => {
    const colon = h.indexOf(": ");
    return colon < 0 ? { label: null, quote: h.trim() } : { label: h.slice(0, colon).trim(), quote: h.slice(colon + 2).trim() };
  });
}

/** Both sides of a spec conflict quoted, and where the ruling happens. */
function ConflictCard({ text }: { text: string }) {
  return (
    <div className="ev-conflict">
      <h4>The spec and the mockup disagree</h4>
      <div className="ev-conflict__sides">
        {conflictSides(text).map((side, i) => (
          <div key={i} className="ev-conflict__side">
            {side.label && <b>{side.label}</b>}
            <q>{side.quote}</q>
          </div>
        ))}
      </div>
      <p>A builder can't fix this alone. Rule which one wins in the build chat.</p>
    </div>
  );
}

const cellName = (c: UiCheckCell): string => `${c.theme} ${c.width}`;

/** Severity, run-wide number ("·" for low and taste), text, then the affected cells in mono. */
function IssueList({ issues, view }: { issues: NumberedIssue[]; view: StateView }) {
  if (issues.length === 0) return null;
  return (
    <ul className="ev-issues">
      {issues.map(({ issue, cells, n }) => {
        const tone = issue.kind === "taste" || issue.severity === "low" ? "low" : issue.severity;
        return (
          <li key={`${issue.severity}|${issue.kind}|${issue.text}`} className={`ev-iss ev-iss--${tone}`}>
            <span className={`ev-iss__sev${tone === "high" ? " t-err" : tone === "medium" ? " t-warn" : ""}`}>{tone}</span>
            <span className="ev-iss__n">{n ?? "·"}</span>
            <span className="ev-iss__text">
              {n !== null && <span className="ev-iss__pre">{n} · </span>}
              {issue.text}
              <span className="ev-iss__cells">
                {cells.length === view.cells.length ? "all" : cells.map(cellName).join(" · ")}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** A lazy 236px-tall image at its true aspect; clicking opens it full size in a new tab. */
export function Tile({
  src,
  file,
  tone,
  alt,
  width,
}: {
  src: string;
  file: string;
  tone: CellTone | "mock";
  alt: string;
  width: string;
}) {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return (
      <div className="ev-missing" style={{ aspectRatio: guessAspect(width) }}>
        <b>Image not on disk</b>
        <code>{file}</code>
      </div>
    );
  }
  return (
    <a className="ev-tile-link" href={src} target="_blank" rel="noreferrer" title="Open full size">
      <img
        className={`ev-tile ev-tile--${tone}`}
        src={src}
        alt={alt}
        loading="lazy"
        style={{ aspectRatio: `auto ${guessAspect(width)}` }}
        onError={() => setMissing(true)}
      />
    </a>
  );
}

/** "real"/"simulated" plus the manifest's detail verbatim; "not reached" when nothing was captured. */
function ReachChip({ view }: { view: StateView }) {
  const reached = view.cells.find((c) => c.ev?.reached)?.ev?.reached;
  if (!reached) {
    return allUncaptured(view) ? <span className="ev-reach"><b>not reached</b></span> : null;
  }
  return (
    <span className={`ev-reach ev-reach--${reached.how}`}>
      <b>{reached.how}</b> {reached.detail}
    </span>
  );
}

/** Right side of a capture label: "clean", "1 high", "2 medium", "conflict". */
function CellNote({ ev }: { ev: UiEvidenceCell | undefined }) {
  const tone = cellTone(ev);
  if (tone === "u") return null;
  if (tone === "ok") return <span className="t-ok">clean</span>;
  if (tone === "x") return <span className="t-x">conflict</span>;
  const sev = tone === "h" ? "high" : "medium";
  const n = ev!.issues.filter((i) => i.kind === "mismatch" && i.severity === sev).length;
  return <span className={tone === "h" ? "t-err" : "t-warn"}>{n} {sev}</span>;
}

/** One line for a folded state: clean count, not-captured count with its reason, low notes. */
function FoldedSummary({ view }: { view: StateView }) {
  const clean = view.cells.filter((c) => cellTone(c.ev) === "ok").length;
  const missing = view.cells.filter((c) => cellTone(c.ev) === "u");
  const lows = new Set(
    view.cells.flatMap((c) => (c.ev?.issues ?? []).filter((i) => i.kind === "taste" || i.severity === "low").map((i) => i.text))
  ).size;
  const flagged = view.cells.length - clean - missing.length;
  const allClean = clean === view.cells.length;
  const parts = allClean ? [`${clean} ${clean === 1 ? "cell" : "cells"} clean`] : [`${clean} clean`];
  if (flagged > 0) parts.push(`${flagged} flagged`);
  if (missing.length > 0) {
    parts.push(`${missing.length} not captured (${missing[0]!.ev?.uncaptured ?? MISSING})`);
  }
  if (lows > 0) parts.push(`${lows} low`);
  return <span className={`ev-state__sum${allClean ? " t-ok" : ""}`}>{parts.join(" · ")}</span>;
}
