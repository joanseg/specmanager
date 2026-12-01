import { useEffect } from "react";
import { FeatureRow } from "./types";

interface EvidencePanelProps {
  featureId: string;
  phase: string;
  /** The board row for `featureId`; undefined when no feature has that id. */
  feature: FeatureRow | undefined;
  onClose: () => void;
}

/** The per-phase Evidence drawer, opened by `#/evidence/<featureId>/<phase>`. */
export default function EvidencePanel({ featureId, phase, feature, onClose }: EvidencePanelProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="panel panel--evidence" onClick={(e) => e.stopPropagation()}>
        <header className="panel__header">
          <div className="panel__header-main">
            <div className="panel__crumb">{feature?.slug ?? featureId} / Build / Phase {phase}</div>
            <h2 className="panel__title">Evidence for phase {phase}</h2>
          </div>
          <div className="panel__header-actions">
            <button type="button" className="panel__close" onClick={onClose} aria-label="Close">×</button>
          </div>
        </header>
      </aside>
    </div>
  );
}
