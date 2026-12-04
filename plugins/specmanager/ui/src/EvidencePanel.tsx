import { useEffect, useState } from "react";
import { fetchEvidence, fetchPolish, fetchUiChecks } from "./api";
import {
  CellTone,
  CoverageStrip,
  VerdictChip,
  cellKey,
  cellTone,
  cellsByKey,
  fixedSince,
  matrixFor,
  previousRun,
  runCounts,
} from "./evidenceParts";
import { EmptyEvidence, LegacyNote, LoadingEvidence, UnknownTarget } from "./EvidenceNotices";
import { StateBlocks, stateViews } from "./EvidenceStates";
import PolishList, { BacklogList, backlogFor, roundFor } from "./PolishList";
import { EvidenceRun, FeatureRow, PhaseEvidence, PhaseUiCheck, PolishFile, UiCheck, UiVerdict } from "./types";

interface EvidencePanelProps {
  featureId: string;
  phase: string;
  /** The board row for `featureId`; undefined when no feature has that id. */
  feature: FeatureRow | undefined;
  onClose: () => void;
  /** Leave for the feature's Build panel (the unknown-phase way back). */
  onOpenBuild: () => void;
}

interface Loaded {
  checks: PhaseUiCheck[];
  evidence: PhaseEvidence[];
}

const VERDICT_DOT: Record<UiVerdict, string> = {
  pass: "var(--success)",
  fail: "var(--error)",
  needs_human: "var(--tertiary)",
};

/** The per-phase Evidence drawer, opened by `#/evidence/<featureId>/<phase>` (design screens 2-4). */
export default function EvidencePanel({ featureId, phase, feature, onClose, onOpenBuild }: EvidencePanelProps) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [polish, setPolish] = useState<PolishFile | null>(null);

  useEffect(() => {
    Promise.all([fetchUiChecks(featureId), fetchEvidence(featureId)])
      .then(([checks, evidence]) => setData({ checks, evidence }))
      .catch((e: Error) => setError(e.message));
    // A failed polish fetch hides the section; it never replaces the evidence error.
    fetchPolish(featureId)
      .then(setPolish)
      .catch(() => setPolish(null));
  }, [featureId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const phaseCheck = data?.checks.find((c) => c.phase === phase);
  const check = phaseCheck?.uiCheck ?? null;
  const runs = data?.evidence.find((p) => p.phase === phase)?.runs ?? [];
  const latest = runs[runs.length - 1];
  const current = runs.find((r) => r.run === picked) ?? latest;
  const round = current ? roundFor(polish, phase, current.run) : null;
  const backlog = current ? backlogFor(polish, phase, current.run) : [];

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="panel panel--evidence" onClick={(e) => e.stopPropagation()}>
        <header className="panel__header">
          <div className="panel__header-main">
            <div className="panel__crumb">{feature?.slug ?? featureId} / Build / Phase {phase}</div>
            <h2 className="panel__title">Evidence for phase {phase}</h2>
          </div>
          <div className="panel__header-actions">
            {runs.length > 0 && current && (
              <RunPicker runs={runs} current={current.run} onPick={setPicked} />
            )}
            <button type="button" className="panel__close" onClick={onClose} aria-label="Close">×</button>
          </div>
        </header>

        <div className="evp__body">
          {!feature ? (
            <UnknownTarget phase={phase} phases={null} onBack={onClose} />
          ) : error ? (
            <p className="panel__error">Could not load the evidence: {error}</p>
          ) : data === null ? (
            <LoadingEvidence />
          ) : !phaseCheck ? (
            <UnknownTarget phase={phase} phases={data.checks.map((c) => c.phase)} onBack={onOpenBuild} />
          ) : !current ? (
            <EmptyEvidence featureId={featureId} phase={phase} check={check} />
          ) : (
            <>
              {current.manifest.verdict === "needs_human" && (
                <div className="banner banner--warn ev-banner">{needsYouLine(check, current)}</div>
              )}
              <SummaryBand feature={feature} phase={phase} check={check} runs={runs} run={current} />
              {round && <PolishList featureId={featureId} round={round} manifest={current.manifest} />}
              {backlog.length > 0 && (
                <BacklogList
                  featureId={featureId}
                  phase={phase}
                  run={current.run}
                  items={backlog}
                  manifest={current.manifest}
                />
              )}
              {check && !check.matrix && <LegacyNote />}
              <StateBlocks
                featureId={featureId}
                phase={phase}
                run={current}
                views={stateViews(check, matrixFor(check, current.manifest), cellsByKey(current.manifest))}
              />
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

/** The needs-you banner names the decision: missing cells first, else the spec conflict. */
function needsYouLine(check: UiCheck | null, run: EvidenceRun): string {
  const c = runCounts(check, run.manifest);
  if (c.captured < c.total) {
    return "The reviewer could not check everything. Decide in the build chat: capture the missing cells yourself, or accept them.";
  }
  return "The spec and the mockup disagree. Rule which one wins in the build chat.";
}

/** Segmented control: one segment per run with its verdict dot; the newest is marked latest. */
function RunPicker({
  runs,
  current,
  onPick,
}: {
  runs: EvidenceRun[];
  current: string;
  onPick: (run: string) => void;
}) {
  const latest = runs[runs.length - 1]!.run;
  return (
    <span className="runs" role="group" aria-label="Review runs">
      {runs.map((r) => (
        <button
          key={r.run}
          type="button"
          className={`runs__seg${r.run === current ? " runs__seg--on" : ""}`}
          aria-pressed={r.run === current}
          onClick={() => onPick(r.run)}
        >
          <i className="runs__dot" style={{ background: VERDICT_DOT[r.manifest.verdict] }} />
          {r.run}
          {r.run === latest && " · latest"}
        </button>
      ))}
    </span>
  );
}

function reviewedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}`;
}

const kebab = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const LEGEND: { tone: CellTone; label: string }[] = [
  { tone: "ok", label: "clean" },
  { tone: "h", label: "high" },
  { tone: "m", label: "medium" },
  { tone: "x", label: "spec conflict" },
  { tone: "u", label: "not captured" },
];

/** Verdict, captured count, severity counts, "fixed since", where the run is saved, and the large strip. */
function SummaryBand({
  feature,
  phase,
  check,
  runs,
  run,
}: {
  feature: FeatureRow;
  phase: string;
  check: UiCheck | null;
  runs: EvidenceRun[];
  run: EvidenceRun;
}) {
  const m = run.manifest;
  const c = runCounts(check, m);
  const blocking = c.high + c.medium;
  const prev = previousRun(runs, run.run);
  const fixed = prev ? fixedSince(prev.manifest, m) : null;
  const nonBlocking = c.low + c.taste;

  const matrix = matrixFor(check, m);
  const byKey = cellsByKey(m);
  const tones = new Set(matrix.cells.map((cell) => cellTone(byKey.get(cellKey(cell)))));

  return (
    <section className="ev-summary">
      <div className="ev-summary__main">
        <div className="ev-summary__line">
          <VerdictChip verdict={m.verdict} />
          <span className="ev-meta">
            Reviewed {reviewedAt(m.createdAt)} · {m.tools} · {m.platform}
          </span>
        </div>
        <div className="ev-big">
          {c.captured}
          <small>of {c.total} {c.total === 1 ? "cell" : "cells"} captured</small>
        </div>
        <div className="ev-sevs">
          {blocking > 0 && (
            <>
              <span><b className="t-err">{c.high}</b>high</span>
              <span><b className="t-warn">{c.medium}</b>medium</span>
            </>
          )}
          {c.conflicts > 0 && (
            <span><b className="t-x">{c.conflicts}</b>{c.conflicts === 1 ? "spec conflict" : "spec conflicts"}</span>
          )}
          {c.total - c.captured > 0 && <span><b>{c.total - c.captured}</b>not captured</span>}
          {nonBlocking > 0 && <span><b>{nonBlocking}</b>low, not blocking</span>}
          {blocking === 0 && <span><b>0</b>blocking</span>}
          {prev && fixed && (
            <span><b className="t-ok">{fixed.high + fixed.medium}</b>fixed since {prev.run}</span>
          )}
        </div>
        <div className="ev-meta">
          Saved in{" "}
          <code>
            features/{feature.slug}/walkthroughs/evidence/{kebab(phase)}/{run.run}/
          </code>
        </div>
      </div>
      <div className="ev-summary__side">
        <CoverageStrip check={check} manifest={m} large maxStates={matrix.states.length} />
        <div className="ev-legend">
          {LEGEND.filter((l) => tones.has(l.tone)).map((l) => (
            <span key={l.tone}>
              <i className={`cov__cell cov__cell--${l.tone}`} />
              {l.label}
            </span>
          ))}
        </div>
        <div className="ev-meta ev-summary__axes">
          Columns: {matrix.themes.join(", ")} · rows: {matrix.widths.join(", ")}
        </div>
      </div>
    </section>
  );
}
