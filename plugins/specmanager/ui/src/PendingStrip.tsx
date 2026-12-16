import { useState } from "react";
import { setFeatureProduct } from "./api";
import { PendingShip, ProductSummary } from "./types";

/** Rows shown before the "+N" row expands the rest. */
const SHOWN = 5;

/** What a pick left on its row: the result line, kept for this session. */
type Outcome = { kind: "added" | "skip" | "error"; text: string };

function outcomeText(product: ProductSummary | null, created: number): Outcome {
  if (!product) return { kind: "skip", text: "No product: kept as internal work, no ideas added" };
  return { kind: "added", text: `Added ${created} ${created === 1 ? "idea" : "ideas"} for ${product.title}` };
}

function PendingRow({
  ship,
  choices,
  outcome,
  onPick,
  onShowFeature,
}: {
  ship: PendingShip;
  choices: ProductSummary[];
  outcome: Outcome | undefined;
  onPick: (product: ProductSummary | null) => Promise<void>;
  onShowFeature: (featureId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const done = outcome && outcome.kind !== "error";
  const pick = (product: ProductSummary | null) => async (): Promise<void> => {
    setBusy(true);
    await onPick(product);
    setBusy(false);
  };
  return (
    <div className="pending__row">
      <button
        type="button"
        className="link pending__feat"
        title="Show this feature on the Builder board"
        onClick={() => onShowFeature(ship.featureId)}
      >
        {ship.title}
      </button>
      {done ? (
        <span className={`handoff__result${outcome.kind === "skip" ? " handoff__result--skip" : ""}`}>{outcome.text}</span>
      ) : (
        <span className="pick">
          {choices.map((p) => (
            <button key={p.id} type="button" className="status-pill" title={p.title} disabled={busy} onClick={pick(p)}>
              {p.code}
            </button>
          ))}
          <button type="button" className="status-pill" title="Internal work: add no ideas" disabled={busy} onClick={pick(null)}>
            none
          </button>
        </span>
      )}
      {outcome?.kind === "error" && <span className="handoff__result handoff__result--error">{outcome.text}</span>}
    </div>
  );
}

/**
 * Shipped features no product matched (mockup 12): one row each, a pill per audited product code
 * plus "none". A pick replaces the row with its result line for this session; an error keeps the row.
 */
export default function PendingStrip({
  pending,
  products,
  onShowFeature,
}: {
  pending: PendingShip[];
  products: ProductSummary[];
  onShowFeature: (featureId: string) => void;
}) {
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [picked, setPicked] = useState<PendingShip[]>([]);
  const [expanded, setExpanded] = useState(false);

  const waiting = pending.filter((s) => !outcomes[s.featureId] || outcomes[s.featureId]!.kind === "error");
  // Resolved rows stay as result lines even after the server drops their entries.
  const rows = [...pending, ...picked.filter((s) => !pending.some((p) => p.featureId === s.featureId))].sort((a, b) =>
    a.at.localeCompare(b.at)
  );
  if (rows.length === 0) return null;

  const choices = products.filter((p) => p.auditedAt !== null);
  const shown = expanded ? rows : rows.slice(0, SHOWN);
  const more = rows.length - shown.length;

  const pick = async (ship: PendingShip, product: ProductSummary | null): Promise<void> => {
    try {
      const res = await setFeatureProduct(ship.featureId, product?.id ?? null);
      setPicked((cur) => [...cur.filter((s) => s.featureId !== ship.featureId), ship]);
      setOutcomes((cur) => ({ ...cur, [ship.featureId]: outcomeText(product, res.created.length) }));
    } catch (e) {
      const message = e instanceof TypeError ? "Could not reach the board server" : (e as Error).message;
      setOutcomes((cur) => ({ ...cur, [ship.featureId]: { kind: "error", text: `${message}. Try again.` } }));
    }
  };

  return (
    <section className="pending" aria-label="Shipped features waiting for a product">
      <div className="pending__head">
        <i className="ring" aria-hidden="true" />
        <b>
          {waiting.length === 0
            ? "No shipped features waiting"
            : `${waiting.length} shipped ${waiting.length === 1 ? "feature needs" : "features need"} a product`}
        </b>
        <span>Pick one to add three ideas</span>
      </div>
      {shown.map((ship) => (
        <PendingRow
          key={ship.featureId}
          ship={ship}
          choices={choices}
          outcome={outcomes[ship.featureId]}
          onPick={(product) => pick(ship, product)}
          onShowFeature={onShowFeature}
        />
      ))}
      {more > 0 && (
        <button type="button" className="pending__more" aria-expanded={false} onClick={() => setExpanded(true)}>
          +{more} more
        </button>
      )}
    </section>
  );
}
