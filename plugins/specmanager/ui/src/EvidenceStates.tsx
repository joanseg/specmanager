// The Evidence drawer's state blocks (design screens 2-3): each state's mockup
// beside its theme × width captures, with how the reviewer reached it.

import { useState } from "react";
import { evidenceImageUrl } from "./api";
import { CellTone, Matrix, cellKey, cellTone } from "./evidenceParts";
import { EvidenceRun, UiCheck, UiCheckCell, UiEvidenceCell } from "./types";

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

/** Rough height of a viewport `width` wide, used only until the PNG loads. */
function guessAspect(width: string): string {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return "auto 9 / 19.5";
  return `auto ${w} / ${w >= 1000 ? Math.round(w * 0.625) : 844}`;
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
  return (
    <div className="ev-states">
      {views.map((s) => (
        <StateBlock key={`${run.run}/${s.id}`} featureId={featureId} phase={phase} run={run} view={s} />
      ))}
    </div>
  );
}

function StateBlock({
  featureId,
  phase,
  run,
  view,
}: {
  featureId: string;
  phase: string;
  run: EvidenceRun;
  view: StateView;
}) {
  const [open, setOpen] = useState(() => opensByDefault(view));
  const m = run.manifest;
  const mockup = m.mockups.find((x) => x.screen === view.mockupScreen);
  const url = (file: string): string => evidenceImageUrl(featureId, phase, run.run, file);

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
              <img
                className="ev-tile ev-tile--mock"
                src={url(mockup.image)}
                alt={`Mockup ${view.mockupScreen}, ${mockup.title}`}
                loading="lazy"
                style={{ aspectRatio: guessAspect("390") }}
              />
            ) : (
              <div className="ev-gap"><b>No mockup image</b>The reviewer saved no picture of this screen.</div>
            )}
          </div>
        )}
        <div className="ev-col-caps">
          {view.cells.map(({ cell, ev }) => (
            <div key={cellKey(cell)} className="ev-cap">
              <div className="ev-cap__lbl">
                <span>{cell.theme} · {cell.width}</span>
                <CellNote ev={ev} />
              </div>
              {ev?.screenshot ? (
                <img
                  className={`ev-tile ev-tile--${cellTone(ev)}`}
                  src={url(ev.screenshot)}
                  alt={`${view.label}, ${cell.theme}, ${cell.width}`}
                  loading="lazy"
                  style={{ aspectRatio: guessAspect(cell.width) }}
                />
              ) : (
                <div className="ev-gap" style={{ aspectRatio: guessAspect(cell.width) }}>
                  <b>Not captured</b>
                  {ev?.uncaptured ?? "Missing from the reviewer's report"}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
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
    parts.push(`${missing.length} not captured (${missing[0]!.ev?.uncaptured ?? "missing from the reviewer's report"})`);
  }
  if (lows > 0) parts.push(`${lows} low`);
  return <span className={`ev-state__sum${allClean ? " t-ok" : ""}`}>{parts.join(" · ")}</span>;
}
