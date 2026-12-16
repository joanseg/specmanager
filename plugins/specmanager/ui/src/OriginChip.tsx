import { FeatureOrigin, GrowthOrigin, ProductSummary, StudyOrigin, StudySummary } from "./types";

/**
 * Research provenance pill on a Builder row label (design screen 6).
 * Keyed by the stable `S<n>` item id rather than `#rank`, since ranks can change on re-synthesis.
 * Switches to the "strategy updated · vA→vB" variant when the strategy has moved past the handoff version.
 */
function StudyOriginChip({
  origin,
  study,
  onOpen,
}: {
  origin: StudyOrigin;
  study?: StudySummary;
  onOpen: (strategyId: string) => void;
}) {
  const studyTitle = study?.title ?? origin.studyId;
  const current = study?.docs.find((d) => d.id === origin.strategyId)?.version;
  const updated = current !== undefined && current > origin.strategyVersion;
  const tooltip = [
    `From ${studyTitle}, build list item ${origin.itemId} (${origin.item})`,
    `Handed off from ${origin.strategyId} v${origin.strategyVersion}.`,
    updated
      ? `The strategy is now v${current}. The PRD is not marked stale; review the strategy and update the PRD by hand if it matters.`
      : "Its PRD reads the strategy and research docs.",
    "Click to open the strategy",
  ].join("\n");
  return (
    <button
      type="button"
      className={`chip-origin${updated ? " chip-origin--updated" : ""}`}
      onClick={() => onOpen(origin.strategyId)}
      title={tooltip}
    >
      <span className="ring" />
      <span className="chip-origin__text">{updated ? "strategy updated" : `from ${studyTitle}`}</span>
      <span className="meta">· {updated ? `v${origin.strategyVersion}→v${current}` : origin.itemId}</span>
    </button>
  );
}

/** The product slug inside a product id (`product-<slug>`). */
function productSlugOf(productId: string): string {
  return productId.replace(/^product-/, "");
}

/**
 * Growth provenance pill (not drawn): "from <product> tracking gap"; the check id is in its title,
 * since the 12rem row label has no room for it. Opens the product in Growth mode.
 */
function GrowthOriginChip({
  origin,
  product,
  onOpenProduct,
}: {
  origin: GrowthOrigin;
  product?: ProductSummary;
  onOpenProduct: (slug: string) => void;
}) {
  const slug = product?.slug ?? productSlugOf(origin.productId);
  const title = product?.title ?? slug;
  const tooltip = [
    `From ${title} tracking gap ${origin.gapId} (${origin.item})`,
    `Handed off from the profile at v${origin.profileVersion}.`,
    `Click to open ${title} in Growth`,
  ].join("\n");
  return (
    <button type="button" className="chip-origin chip-origin--growth" onClick={() => onOpenProduct(slug)} title={tooltip}>
      <span className="ring" />
      <span className="chip-origin__text">from {title} tracking gap</span>
    </button>
  );
}

/** A Builder row's provenance pill: a study handoff or a growth tracking gap. */
export default function OriginChip({
  origin,
  studies,
  products,
  onOpen,
  onOpenProduct,
}: {
  origin: FeatureOrigin;
  studies: StudySummary[] | null;
  products: ProductSummary[] | null;
  onOpen: (strategyId: string) => void;
  onOpenProduct: (slug: string) => void;
}) {
  if ("studyId" in origin) {
    return <StudyOriginChip origin={origin} study={studies?.find((s) => s.id === origin.studyId)} onOpen={onOpen} />;
  }
  return (
    <GrowthOriginChip
      origin={origin}
      product={products?.find((p) => p.id === origin.productId)}
      onOpenProduct={onOpenProduct}
    />
  );
}
