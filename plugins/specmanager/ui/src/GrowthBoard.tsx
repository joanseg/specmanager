import { useEffect, useState } from "react";
import { growthSlugFromHash } from "./ModeToggle";
import PendingStrip from "./PendingStrip";
import PlayCard, { MarkTitles } from "./PlayCard";
import ScorecardStrip from "./ScorecardStrip";
import { PendingShip, PLAY_STATUSES, PlayStatus, PlaySummary, ProductSummary } from "./types";

export const COLUMN_LABEL: Record<PlayStatus, string> = {
  idea: "Ideas",
  drafted: "Drafted",
  approved: "Approved",
  published: "Published",
  measured: "Measured",
};

/** Product filter held in the hash: `#growth` for all, `#growth/<slug>` for one; unknown slugs fall back to All. */
function useProductFilter(products: ProductSummary[]): [string | null, (slug: string | null) => void] {
  const [slug, setSlug] = useState<string | null>(growthSlugFromHash);

  useEffect(() => {
    const onHash = (): void => {
      if (window.location.hash.startsWith("#growth")) setSlug(growthSlugFromHash());
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const choose = (next: string | null): void => {
    setSlug(next);
    window.history.replaceState(null, "", next ? `#growth/${encodeURIComponent(next)}` : "#growth");
  };

  const known = slug === null || products.some((p) => p.slug === slug);
  useEffect(() => {
    if (!known) choose(null);
  }, [known]);

  return [known ? slug : null, choose];
}

/** A play with the product it belongs to, for the shared columns. */
export interface BoardPlay {
  play: PlaySummary;
  product: ProductSummary;
}

/** Plays of the shown products by status, products mixed, newest first (the server lists oldest first). */
function playsByStatus(products: ProductSummary[]): Record<PlayStatus, BoardPlay[]> {
  const cols = { idea: [], drafted: [], approved: [], published: [], measured: [] } as Record<PlayStatus, BoardPlay[]>;
  for (const product of products) {
    for (const play of product.plays) cols[play.status].push({ play, product });
  }
  for (const s of PLAY_STATUSES) cols[s].reverse();
  return cols;
}

function copy(text: string) {
  return (): void => void navigator.clipboard?.writeText(text);
}

/** Empty column: a dashed outline; only Ideas carries text, the loop command to copy. */
function EmptyColumn({ status, loopCmd }: { status: PlayStatus; loopCmd: string }) {
  if (status !== "idea") return <div className="card card--empty card--empty-col" />;
  return (
    <div className="card card--empty">
      <span className="card__empty-label">No plays yet</span>
      <button type="button" className="card__empty-cmd" onClick={copy(loopCmd)} title="copy to clipboard">
        {loopCmd}
      </button>
    </div>
  );
}

/** Five play columns (mockups 2–5): dotted heads, dashed empty columns, no counts. */
function PlayColumns({
  shown,
  loopCmd,
  titles,
  onOpenPlay,
}: {
  shown: ProductSummary[];
  loopCmd: string;
  titles: MarkTitles;
  onOpenPlay: (id: string) => void;
}) {
  const cols = playsByStatus(shown);
  return (
    <section className="grid grid--growth" aria-label="Plays">
      {PLAY_STATUSES.map((s) => (
        <div key={s} className="grid__header">
          <i className={`dot dot--${s}`} aria-hidden="true" />
          {COLUMN_LABEL[s]}
        </div>
      ))}
      {PLAY_STATUSES.map((s) => (
        <div key={s} className={`col col--${s}`}>
          {cols[s].length === 0 ? (
            <EmptyColumn status={s} loopCmd={loopCmd} />
          ) : (
            cols[s].map((item) => (
              <PlayCard key={item.play.id} play={item.play} product={item.product} titles={titles} onOpen={onOpenPlay} />
            ))
          )}
        </div>
      ))}
    </section>
  );
}

/** Growth mode: the scorecard strip (with the product filter), the pending strip, then the play columns. */
export default function GrowthBoard({
  products,
  pendingShips,
  featureTitle,
  onOpenPlay,
  onOpenDoc,
  onShowFeature,
}: {
  products: ProductSummary[];
  /** A feature's title by id (the Builder board's rows), for the shipped-origin mark. */
  featureTitle: (featureId: string) => string;
  /** Shipped features waiting for a product; shown for every filter setting. */
  pendingShips: PendingShip[];
  onOpenPlay: (id: string) => void;
  /** Opens a growth doc from a product's notes list. */
  onOpenDoc: (docId: string) => void;
  /** Jumps to a feature's Builder row. */
  onShowFeature: (featureId: string) => void;
}) {
  const [filter, setFilter] = useProductFilter(products);
  const shown = filter ? products.filter((p) => p.slug === filter) : products;
  const loopSlug = shown.length === 1 ? shown[0]!.slug : "<product>";
  const titles: MarkTitles = {
    feature: featureTitle,
    play: (id) => products.flatMap((p) => p.plays).find((x) => x.id === id)?.title ?? id,
  };
  return (
    <>
      <ScorecardStrip products={products} filter={filter} onFilter={setFilter} onOpenDoc={onOpenDoc} onShowFeature={onShowFeature} />
      <PendingStrip pending={pendingShips} products={products} onShowFeature={onShowFeature} />
      <PlayColumns shown={shown} loopCmd={`/specmanager-growth-loop ${loopSlug}`} titles={titles} onOpenPlay={onOpenPlay} />
    </>
  );
}
