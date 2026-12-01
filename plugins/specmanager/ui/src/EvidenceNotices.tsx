// The Evidence drawer's quiet states (design screen 4): no runs yet, loading,
// an unknown phase or feature in the deep link, and the legacy-check note.

import { UiCheck } from "./types";

/** "a", "a and b", "a, b and c". */
function listed(xs: string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** No runs yet: what will appear, the matrix size, and the copyable build command. */
export function EmptyEvidence({ featureId, phase, check }: { featureId: string; phase: string; check: UiCheck | null }) {
  const slash = `/specmanager-build ${featureId} ${phase}`;
  if (!check) {
    return (
      <div className="ev-notice">
        <h3>Phase {phase} has no UI check</h3>
        <p>The plan lists no screens for this phase, so the reviewer saves no screenshots for it.</p>
      </div>
    );
  }
  const m = check.matrix;
  return (
    <div className="ev-notice">
      <h3>No evidence for phase {phase} yet</h3>
      <p>
        The reviewer saves a screenshot of every state, theme and width here when it checks this phase. Build the
        phase to start.
      </p>
      <button
        type="button"
        className="ev-cmdline"
        title="copy /specmanager-build slash command"
        onClick={() => void navigator.clipboard?.writeText(slash)}
      >
        {slash}
      </button>
      {m ? (
        <p className="ev-notice__small">
          This phase checks {m.states.length} {m.states.length === 1 ? "state" : "states"} in {listed(m.themes)} at{" "}
          {listed(m.widths)}.
        </p>
      ) : (
        <LegacyNote />
      )}
    </div>
  );
}

/** Skeleton in the drawer's shape while the runs load; no spinner. */
export function LoadingEvidence() {
  return (
    <div className="ev-notice" aria-busy="true">
      <div className="ev-skel" style={{ height: 14, width: "60%" }} />
      <div className="ev-skel" style={{ height: 34, width: "40%" }} />
      <div className="ev-skel-row">
        <div className="ev-skel ev-skel--tile" style={{ aspectRatio: "390 / 844" }} />
        <div className="ev-skel ev-skel--tile" style={{ aspectRatio: "390 / 844" }} />
        <div className="ev-skel ev-skel--tile" style={{ aspectRatio: "320 / 844" }} />
      </div>
      <p className="ev-notice__small">Loading the review runs…</p>
    </div>
  );
}

/** The deep link names a phase or feature that doesn't exist; offer the way back. */
export function UnknownTarget({
  phase,
  phases,
  onBack,
}: {
  phase: string;
  /** The feature's phase names, or null when the feature itself is unknown. */
  phases: string[] | null;
  onBack: () => void;
}) {
  return (
    <div className="ev-notice">
      <h3>{phases ? `No phase "${phase}"` : "No feature with this id"}</h3>
      <p>
        {phases
          ? phases.length > 0
            ? `This feature's phases are ${phases.join(", ")}.`
            : "This feature's plan has no phases yet."
          : "The link names a feature that is not on this board."}
      </p>
      <button type="button" className="btn ev-notice__btn" onClick={onBack}>
        {phases ? "Open the build panel" : "Back to the board"}
      </button>
    </div>
  );
}

/** A one-line UI check has no matrix, so the run is shown without a coverage count. */
export function LegacyNote() {
  return <p className="ev-notice__small ev-legacy">This plan's UI check lists no states, so coverage can't be counted.</p>;
}
