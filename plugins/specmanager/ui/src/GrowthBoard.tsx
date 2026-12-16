import { useEffect, useState } from "react";
import { growthSlugFromHash } from "./ModeToggle";
import ScorecardStrip from "./ScorecardStrip";
import { ProductSummary } from "./types";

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

/** Growth mode: the scorecard strip (with the product filter) above the play columns. */
export default function GrowthBoard({ products }: { products: ProductSummary[] }) {
  const [filter, setFilter] = useProductFilter(products);
  return <ScorecardStrip products={products} filter={filter} onFilter={setFilter} />;
}
