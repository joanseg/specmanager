import { Fragment, useCallback, useEffect, useState } from "react";
import { fetchBoard, fetchProducts, fetchStudies, openWebSocket } from "./api";
import DocPanel from "./DocPanel";
import BuildPanel from "./BuildPanel";
import EmptyGrowth from "./EmptyGrowth";
import EvidencePanel from "./EvidencePanel";
import GrowthBoard from "./GrowthBoard";
import GrowthDocPanel from "./GrowthDocPanel";
import ModeToggle, { useMode } from "./ModeToggle";
import OriginChip from "./OriginChip";
import PlayPanel from "./PlayPanel";
import ResearchBoard from "./ResearchBoard";
import {
  Board,
  Column,
  DocCard,
  FeatureRow,
  PhaseRollup,
  PendingShip,
  ProductSummary,
  Stage,
  STAGES,
  StudySummary,
  TaskCounts,
  WsEvent,
} from "./types";

const DEFAULT_PHASE = "default";
const FINAL_PHASE = "final";

const STAGE_LABEL: Record<Column, string> = {
  prd: "PRD",
  architecture: "Architecture",
  design: "Design",
  plan: "Plan",
  build: "Build",
  walkthrough: "Walkthroughs",
};

function findDoc(row: FeatureRow, stage: Stage): DocCard | undefined {
  // Interviews live in the prd stage but are reference material, not the
  // stage's primary document — skipping them keeps the PRD column's card the
  // PRD and keeps priorStageApproved from reading the interview's status.
  return row.documents.find((d) => d.stage === stage && d.kind !== "interview");
}

function findInterview(row: FeatureRow): DocCard | undefined {
  return row.documents.find((d) => d.kind === "interview");
}

function priorStageApproved(row: FeatureRow, stage: Stage): boolean {
  if (stage === "prd") return true;
  if (stage === "design") return findDoc(row, "prd")?.status === "approved";
  if (stage === "architecture") return findDoc(row, "prd")?.status === "approved";
  if (stage === "plan") {
    // Compound gate (mirrors core/dependencies.ts): architecture approved AND
    // (no design doc OR design approved). Design is optional.
    if (findDoc(row, "architecture")?.status !== "approved") return false;
    const design = findDoc(row, "design");
    if (design && design.status !== "approved") return false;
    return true;
  }
  return true;
}

function DocCellView({ doc, onOpen }: { doc: DocCard; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      className={`card card--button${doc.stale ? " card--stale" : ""}`}
      onClick={() => onOpen(doc.id)}
      title={doc.id}
    >
      <span className="card__title">{doc.title}</span>
      <span className="card__badges">
        <span className={`badge badge--${doc.status}`}>{doc.status}</span>
        {doc.stale && <span className="badge badge--stale">⚠ stale</span>}
        <span className="badge badge--meta">v{doc.version}</span>
      </span>
    </button>
  );
}

function LockedCell({ stage }: { stage: Stage }) {
  return (
    <div className="card card--locked">
      <span className="card__locked-label">{STAGE_LABEL[stage]} locked</span>
      <span className="card__locked-sub">prior stage not approved</span>
    </div>
  );
}

function EmptyCell({ stage, ready }: { stage: Stage; ready: boolean }) {
  const slash = `/specmanager-${stage}`;
  const onCopy = (e: React.MouseEvent): void => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(slash);
  };
  return (
    <div className={`card card--empty${ready ? " card--ready" : ""}`}>
      <span className="card__empty-label">{ready ? "Generate" : STAGE_LABEL[stage]}</span>
      {ready ? (
        <button type="button" className="card__empty-cmd" onClick={onCopy} title="copy to clipboard">
          {slash}
        </button>
      ) : (
        <span className="card__empty-sub">—</span>
      )}
    </div>
  );
}

// Design is optional. When no brief exists but the PRD is approved, show a
// distinct "optional" affordance so users know they can skip it — visually
// different from a locked or a required-generate cell.
function OptionalDesignCell({ ready }: { ready: boolean }) {
  const slash = "/specmanager-design";
  const onCopy = (e: React.MouseEvent): void => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(slash);
  };
  if (!ready) {
    return (
      <div className="card card--empty card--optional">
        <span className="card__empty-label">Design</span>
        <span className="card__empty-sub">optional · PRD not approved</span>
      </div>
    );
  }
  return (
    <div className="card card--empty card--optional card--optional-ready">
      <span className="card__empty-label">Design</span>
      <span className="card__optional-tag">optional</span>
      <button type="button" className="card__empty-cmd" onClick={onCopy} title="copy to clipboard">
        {slash}
      </button>
    </div>
  );
}

function BuildCell({
  tasks,
  row,
  onOpen,
}: {
  tasks: TaskCounts;
  row: FeatureRow;
  onOpen: (featureId: string, title: string) => void;
}) {
  if (tasks.total === 0) {
    const planApproved = findDoc(row, "plan")?.status === "approved";
    return (
      <button
        type="button"
        className={`card card--empty${planApproved ? " card--ready" : ""}`}
        onClick={() => onOpen(row.id, row.title)}
      >
        <span className="card__empty-label">Build</span>
        <span className="card__empty-sub">
          {planApproved ? "no tasks yet · click to add" : "plan not approved"}
        </span>
      </button>
    );
  }
  const donePct = Math.round((tasks.done / Math.max(1, tasks.total)) * 100);
  const inProgressPct = Math.round((tasks.in_progress / Math.max(1, tasks.total)) * 100);
  // Find the next non-done phase to suggest /specmanager-build.
  const nextPhase = row.phases?.find(
    (p) => p.status !== "done" && p.status !== "empty"
  );
  const slash = nextPhase
    ? `/specmanager-build ${row.id} next`
    : null;
  const onCopy = (e: React.MouseEvent): void => {
    e.stopPropagation();
    if (slash) void navigator.clipboard?.writeText(slash);
  };
  const multiPhase =
    (row.phases?.length ?? 0) > 1 ||
    (row.phases?.[0]?.name && row.phases[0].name !== DEFAULT_PHASE);
  return (
    <button
      type="button"
      className="card card--build card--button"
      onClick={() => onOpen(row.id, row.title)}
    >
      <span className="card__title">Build</span>
      <div className="bar">
        <div className="bar__seg bar__seg--done" style={{ width: `${donePct}%` }} />
        <div className="bar__seg bar__seg--prog" style={{ width: `${inProgressPct}%` }} />
      </div>
      <span className="card__build-counts">
        <span>{tasks.done}/{tasks.total} done</span>
        {multiPhase && row.phases && (
          <span>
            · phases {row.phases.filter((p) => p.status === "done").length}/
            {row.phases.length}
          </span>
        )}
        {tasks.in_progress > 0 && <span>· {tasks.in_progress} in progress</span>}
        {tasks.blocked > 0 && <span className="card__build-blocked">· 🚫 {tasks.blocked} blocked</span>}
      </span>
      {slash && (
        <span
          className="card__build-exec"
          onClick={onCopy}
          title="copy /specmanager-build next slash command"
        >
          ▶ {slash}
        </span>
      )}
    </button>
  );
}

function PhaseWalkthroughCard({
  phase,
  row,
  onOpen,
}: {
  phase: PhaseRollup;
  row: FeatureRow;
  onOpen: (id: string) => void;
}) {
  const doc = phase.walkthroughId
    ? row.documents.find((d) => d.id === phase.walkthroughId)
    : undefined;
  if (doc) {
    return (
      <button
        type="button"
        className={`card card--button card--sub${doc.stale ? " card--stale" : ""}`}
        onClick={() => onOpen(doc.id)}
        title={doc.id}
      >
        <span className="card__sub-label">Phase {phase.name}</span>
        <span className="card__badges">
          <span className={`badge badge--${doc.status}`}>{doc.status}</span>
          {doc.stale && <span className="badge badge--stale">⚠ stale</span>}
        </span>
      </button>
    );
  }
  const ready = phase.status === "done";
  const slash = `/specmanager-walkthrough ${row.id} ${phase.name}`;
  const onCopy = (e: React.MouseEvent): void => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(slash);
  };
  return (
    <div className={`card card--sub card--empty${ready ? " card--ready" : " card--locked"}`}>
      <span className="card__sub-label">Phase {phase.name}</span>
      {ready ? (
        <button type="button" className="card__empty-cmd" onClick={onCopy} title="copy to clipboard">
          {slash}
        </button>
      ) : (
        <span className="card__locked-sub">
          {phase.doneCount}/{phase.taskCount} tasks done
        </span>
      )}
    </div>
  );
}

function FinalWalkthroughCard({
  row,
  onOpen,
}: {
  row: FeatureRow;
  onOpen: (id: string) => void;
}) {
  const phases = row.phases ?? [];
  const finalDoc = row.documents.find(
    (d) => d.stage === "walkthrough" && d.phase === FINAL_PHASE
  );
  if (finalDoc) {
    return (
      <button
        type="button"
        className={`card card--button card--sub card--final${finalDoc.stale ? " card--stale" : ""}`}
        onClick={() => onOpen(finalDoc.id)}
        title={finalDoc.id}
      >
        <span className="card__sub-label">★ Feature roll-up</span>
        <span className="card__badges">
          <span className={`badge badge--${finalDoc.status}`}>{finalDoc.status}</span>
          {finalDoc.stale && <span className="badge badge--stale">⚠ stale</span>}
        </span>
      </button>
    );
  }
  const missing = phases
    .filter((p) => p.walkthroughStatus !== "approved")
    .map((p) => p.name);
  const ready = phases.length > 0 && missing.length === 0;
  const slash = `/specmanager-walkthrough ${row.id} final`;
  const onCopy = (e: React.MouseEvent): void => {
    e.stopPropagation();
    if (ready) void navigator.clipboard?.writeText(slash);
  };
  const tooltip = ready
    ? "all phase walkthroughs approved — ready to draft"
    : missing.length > 0
    ? `awaiting approval: ${missing.map((m) => `phase ${m}`).join(", ")}`
    : "no phases yet";
  return (
    <div
      className={`card card--sub card--final card--empty${ready ? " card--ready" : " card--locked"}`}
      title={tooltip}
    >
      <span className="card__sub-label">★ Feature roll-up</span>
      {ready ? (
        <button type="button" className="card__empty-cmd" onClick={onCopy} title="copy to clipboard">
          {slash}
        </button>
      ) : (
        <span className="card__locked-sub">
          {missing.length > 0 ? `${missing.length} phase(s) pending` : "no phases yet"}
        </span>
      )}
    </div>
  );
}

function WalkthroughCell({
  row,
  onOpenDoc,
}: {
  row: FeatureRow;
  onOpenDoc: (id: string) => void;
}) {
  // No tasks yet → the legacy "locked / generate" affordance.
  const phases = row.phases ?? [];
  if (phases.length === 0) {
    if (!priorStageApproved(row, "walkthrough")) return <LockedCell stage="walkthrough" />;
    return <EmptyCell stage="walkthrough" ready={false} />;
  }
  // The feature roll-up card is only meaningful when there's more than one phase
  // to tie together. A single-phase feature's phase walkthrough IS the whole story,
  // so the roll-up would be redundant. Keyed strictly on phase count (not the
  // `multiPhase` name heuristic above) — and reactive: if a one-phase feature later
  // grows a second phase, the rollup of `row.phases` updates and this card appears.
  const showFinal = phases.length > 1;
  return (
    <div className="card card--walkthroughs">
      {phases.map((p) => (
        <PhaseWalkthroughCard key={p.name} phase={p} row={row} onOpen={onOpenDoc} />
      ))}
      {showFinal && <FinalWalkthroughCard row={row} onOpen={onOpenDoc} />}
    </div>
  );
}

function Cell({
  row,
  column,
  onOpenDoc,
  onOpenBuild,
}: {
  row: FeatureRow;
  column: Column;
  onOpenDoc: (id: string) => void;
  onOpenBuild: (featureId: string, title: string) => void;
}) {
  if (column === "build") return <BuildCell tasks={row.tasks} row={row} onOpen={onOpenBuild} />;
  if (column === "walkthrough") return <WalkthroughCell row={row} onOpenDoc={onOpenDoc} />;
  const stage: Stage = column;
  const doc = findDoc(row, stage);
  // PRD cell with an interview attached (design Option A): stack the normal
  // card (or the generate affordance) above the Interview chip.
  if (stage === "prd") {
    const interview = findInterview(row);
    if (interview) {
      return (
        <div className="cell-stack">
          {doc ? <DocCellView doc={doc} onOpen={onOpenDoc} /> : <EmptyCell stage="prd" ready />}
          <button
            type="button"
            className="chip-interview"
            onClick={() => onOpenDoc(interview.id)}
            title={interview.id}
          >
            <span className="ring" />
            Interview <span className="meta">· v{interview.version}</span>
          </button>
        </div>
      );
    }
  }
  if (doc) return <DocCellView doc={doc} onOpen={onOpenDoc} />;
  // Design is optional — never show a hard "locked" cell; show the optional affordance.
  if (stage === "design") {
    return <OptionalDesignCell ready={findDoc(row, "prd")?.status === "approved"} />;
  }
  if (!priorStageApproved(row, stage)) return <LockedCell stage={stage} />;
  return <EmptyCell stage={stage} ready />;
}

const EVIDENCE_HASH = /^#\/evidence\/([^/]+)\/([^/]+)$/;

/** Parse an evidence deep link `#/evidence/<featureId>/<phase>`, or null. */
function parseEvidenceHash(hash: string): { featureId: string; phase: string } | null {
  const m = hash.match(EVIDENCE_HASH);
  if (!m) return null;
  try {
    return { featureId: decodeURIComponent(m[1]!), phase: decodeURIComponent(m[2]!) };
  } catch {
    return null;
  }
}

/** The events that change what Growth mode shows; only these refetch `/api/products` (`feature.updated` moves the pending strip, `feature.created` a handed-off gap). */
const GROWTH_EVENTS = new Set<WsEvent["type"]>([
  "product.created",
  "growth.updated",
  "play.created",
  "play.updated",
  "feature.created",
  "feature.updated",
]);

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export default function App() {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastEvent, setLastEvent] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<{ id: string; source: "feature" | "research" } | null>(null);
  const [openBuild, setOpenBuild] = useState<{ featureId: string; title: string } | null>(null);
  const [mode, setMode] = useMode();
  const [studies, setStudies] = useState<StudySummary[] | null>(null);
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [pendingShips, setPendingShips] = useState<PendingShip[]>([]);
  const [tick, setTick] = useState(0);
  const [growthTick, setGrowthTick] = useState(0);
  const [focusFeature, setFocusFeature] = useState<string | null>(null);
  const [openPlay, setOpenPlay] = useState<string | null>(null);
  const [openGrowthDoc, setOpenGrowthDoc] = useState<string | null>(null);
  const [openEvidence, setOpenEvidence] = useState(() => parseEvidenceHash(window.location.hash));

  const openFeatureDoc = useCallback((id: string) => setOpenDoc({ id, source: "feature" }), []);
  const openResearchDoc = useCallback((id: string) => setOpenDoc({ id, source: "research" }), []);
  const closeDoc = useCallback(() => setOpenDoc(null), []);
  const closePlay = useCallback(() => setOpenPlay(null), []);
  const closeGrowthDoc = useCallback(() => setOpenGrowthDoc(null), []);
  const openPlayOrigin = useCallback((docId: string) => {
    setOpenPlay(null);
    setOpenDoc({ id: docId, source: "feature" });
  }, []);
  const openBuildFor = useCallback((featureId: string, title: string) => {
    setOpenBuild({ featureId, title });
  }, []);
  const closeBuild = useCallback(() => setOpenBuild(null), []);
  const closeEvidence = useCallback(() => {
    setOpenEvidence(null);
    window.history.replaceState(null, "", "#builder");
  }, []);

  // The evidence deep link opens its drawer on load (initial state) and on every hashchange.
  useEffect(() => {
    const onHash = (): void => {
      const next = parseEvidenceHash(window.location.hash);
      if (!next) return;
      setMode("builder");
      setOpenBuild(null);
      setOpenEvidence(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [setMode]);
  const openProduct = useCallback((slug: string) => {
    window.location.hash = `#growth/${encodeURIComponent(slug)}`;
  }, []);
  const showFeature = useCallback((featureId: string) => {
    setMode("builder");
    setFocusFeature(featureId);
  }, [setMode]);

  const reload = (): void => {
    fetchBoard()
      .then((b) => {
        setBoard(b);
        setError(null);
      })
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    reload();
    let pending = 0;
    let growthPending = 0;
    const close = openWebSocket((event) => {
      setLastEvent(event.type);
      if (GROWTH_EVENTS.has(event.type)) {
        window.clearTimeout(growthPending);
        growthPending = window.setTimeout(() => setGrowthTick((t) => t + 1), 100);
      }
      // Coalesce bursts of events into a single reload.
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        reload();
        setTick((t) => t + 1);
      }, 100);
    });
    return () => {
      window.clearTimeout(pending);
      window.clearTimeout(growthPending);
      close();
    };
  }, []);

  // Builder needs studies and products only for origin chips, so it fetches each only when a feature has that origin.
  const needsStudies = mode === "researcher" || !!board?.features.some((f) => f.origin && "studyId" in f.origin);
  useEffect(() => {
    if (!needsStudies) return;
    fetchStudies()
      .then(setStudies)
      .catch((err: Error) => setError(err.message));
  }, [needsStudies, tick]);

  const growth = mode === "growth";
  const needsProducts = growth || !!board?.features.some((f) => f.origin && "productId" in f.origin);
  useEffect(() => {
    if (!needsProducts) return;
    fetchProducts()
      .then((o) => {
        setProducts(o.products);
        setPendingShips(o.pendingShips);
      })
      .catch((err: Error) => setError(err.message));
  }, [needsProducts, growthTick]);

  useEffect(() => {
    if (mode !== "builder" || !focusFeature) return;
    document.getElementById(`feature-${focusFeature}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => setFocusFeature(null), 2000);
    return () => window.clearTimeout(timer);
  }, [mode, focusFeature]);

  if (error) {
    return (
      <main className="state state--error">
        <h1>SpecManager</h1>
        <p>Could not reach the board API: {error}</p>
      </main>
    );
  }
  if (!board) return <main className="state">Loading…</main>;
  const featureTitle = (id: string): string => board.features.find((f) => f.id === id)?.title ?? id;

  return (
    <main className="board">
      <header className="board__header">
        <div>
          <h1 className="board__title">{board.projectName}</h1>
          <p className="board__subtitle">
            <span>SpecManager</span>
            <span className="board__version">v{board.pluginVersion}</span>
            <span aria-hidden="true">·</span>
            <a
              className="board__update"
              href="https://github.com/joanseg/specmanager/releases"
              target="_blank"
              rel="noopener noreferrer"
            >
              Check for updates ↗
            </a>
          </p>
        </div>
        <ModeToggle mode={mode} onChange={setMode} />
        <div className="board__meta">
          <span className="board__count">
            {mode === "builder"
              ? plural(board.features.length, "feature", "features")
              : mode === "growth"
              ? products
                ? plural(products.length, "product", "products")
                : "…"
              : studies
              ? plural(studies.length, "study", "studies")
              : "…"}
          </span>
          {lastEvent && (
            <span className="board__pulse">· {mode === "growth" ? "Updated" : lastEvent}</span>
          )}
        </div>
      </header>

      {mode === "growth" ? (
        products && (products.length === 0 ? <EmptyGrowth /> : (
            <GrowthBoard
              products={products}
              pendingShips={pendingShips}
              featureTitle={featureTitle}
              onOpenPlay={setOpenPlay}
              onOpenDoc={setOpenGrowthDoc}
              onShowFeature={showFeature}
            />
          ))
      ) : mode === "researcher" ? (
        studies && <ResearchBoard studies={studies} onOpenDoc={openResearchDoc} onShowFeature={showFeature} />
      ) : board.features.length === 0 ? (
        <section className="empty">
          <p>No features yet.</p>
          <pre>/specmanager-prd &lt;title&gt;</pre>
        </section>
      ) : (
        <section
          className="grid"
          style={
            {
              "--grid-cols": `12rem repeat(4, minmax(11rem, 1fr)) 14rem minmax(11rem, 1fr)`,
            } as React.CSSProperties
          }
        >
          <div className="grid__corner">Feature</div>
          {STAGES.map((c) => (
            <Fragment key={c}>
              {/* BUILD sits between PLAN and WALKTHROUGHS (Architecture §6,
                  option A): emit its header just before the walkthrough stage. */}
              {c === "walkthrough" && (
                <div className="grid__header grid__header--build">Build</div>
              )}
              <div className="grid__header">{STAGE_LABEL[c]}</div>
            </Fragment>
          ))}
          {board.features.map((row) => (
            <div key={row.id} className="row" style={{ display: "contents" }}>
              <div
                id={`feature-${row.id}`}
                className={`row__label${focusFeature === row.id ? " row__label--focus" : ""}`}
              >
                <strong>{row.title}</strong>
                <small>{row.slug}</small>
                {row.origin && (
                  <OriginChip
                    origin={row.origin}
                    studies={studies}
                    products={products}
                    onOpen={openResearchDoc}
                    onOpenProduct={openProduct}
                  />
                )}
              </div>
              {STAGES.map((c) => (
                <Fragment key={c}>
                  {/* BUILD lives in its own reserved track between PLAN and
                      WALKTHROUGHS, not iterated as a stage column. */}
                  {c === "walkthrough" && (
                    <div className="row__cell row__cell--build">
                      <Cell row={row} column="build" onOpenDoc={openFeatureDoc} onOpenBuild={openBuildFor} />
                    </div>
                  )}
                  <div className="row__cell">
                    <Cell row={row} column={c} onOpenDoc={openFeatureDoc} onOpenBuild={openBuildFor} />
                  </div>
                </Fragment>
              ))}
            </div>
          ))}
        </section>
      )}

      {openDoc && (
        <DocPanel
          key={openDoc.source}
          docId={openDoc.id}
          source={openDoc.source}
          onClose={closeDoc}
          onJumpTo={openDoc.source === "research" ? openResearchDoc : openFeatureDoc}
        />
      )}
      {mode === "growth" && openPlay && (
        <PlayPanel
          playId={openPlay}
          product={products?.find((p) => p.plays.some((x) => x.id === openPlay))}
          featureTitle={featureTitle}
          onOpenDoc={openPlayOrigin}
          onOpenPlay={setOpenPlay}
          onClose={closePlay}
        />
      )}
      {mode === "growth" && openGrowthDoc && (
        <GrowthDocPanel
          docId={openGrowthDoc}
          product={products?.find((p) => p.docs.some((d) => d.id === openGrowthDoc))}
          onClose={closeGrowthDoc}
        />
      )}
      {openBuild && (
        <BuildPanel
          featureId={openBuild.featureId}
          featureTitle={openBuild.title}
          onClose={closeBuild}
        />
      )}
      {openEvidence && (
        <EvidencePanel
          key={`${openEvidence.featureId}/${openEvidence.phase}`}
          featureId={openEvidence.featureId}
          phase={openEvidence.phase}
          feature={board.features.find((f) => f.id === openEvidence.featureId)}
          onClose={closeEvidence}
          onOpenBuild={() => {
            const f = board.features.find((x) => x.id === openEvidence.featureId);
            closeEvidence();
            if (f) openBuildFor(f.id, f.title);
          }}
        />
      )}
    </main>
  );
}
