import { useEffect, useRef, useState } from "react";
import { ChannelSummary, ProductSummary } from "./types";
import { channelLabel, daysSince, presetRank } from "./growthLabels";
import { Pips, tileTitle } from "./ScorecardStrip";

/** Every channel some product uses (state not `missing`), preset order first, custom channels last. */
function portfolioChannels(products: ProductSummary[]): { id: string; label?: string }[] {
  const seen = new Map<string, string | undefined>();
  for (const p of products) {
    for (const c of p.channels) if (c.state !== "missing" && !seen.has(c.id)) seen.set(c.id, c.label);
  }
  return [...seen]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => presetRank(a.id) - presetRank(b.id));
}

/** The cell's number: the metric, else the last post's age, else nothing. */
function cellNumber(channel: ChannelSummary): string {
  if (channel.metric) return channel.metric.value.toLocaleString("en-US");
  if (channel.lastPostAt) return `${daysSince(channel.lastPostAt)}d`;
  return "";
}

function Cell({ channel }: { channel: ChannelSummary | undefined }) {
  if (!channel) return <td className="pf__cell pf__cell--none" />;
  return (
    <td className="pf__cell" title={tileTitle(channel)}>
      <span className="pf__state">
        <Pips state={channel.state} />
        {channel.recommended && <i className="rec" aria-hidden="true" />}
      </span>
      <span className="pf__num">{cellNumber(channel)}</span>
      <span className="sr-only">{channel.state}</span>
    </td>
  );
}

/** True while the scroller has more to its right; follows scrolls and resizes. */
function useMoreRight(ref: React.RefObject<HTMLDivElement | null>): [boolean, () => void] {
  const [more, setMore] = useState(false);
  const check = (): void => {
    const el = ref.current;
    if (el) setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [more, check];
}

/** Portfolio (R30, not drawn): one row per product, one column per channel, state and number; a right-edge fade while more lies right. */
export default function Portfolio({ products }: { products: ProductSummary[] }) {
  const channels = portfolioChannels(products);
  const scroller = useRef<HTMLDivElement | null>(null);
  const [more, onScroll] = useMoreRight(scroller);
  return (
    <div className={`pf-wrap${more ? " pf-wrap--more" : ""}`}>
    <div className="pf" role="region" aria-label="Portfolio" tabIndex={0} ref={scroller} onScroll={onScroll}>
      <table className="pf__table">
        <thead>
          <tr>
            <th scope="col" className="pf__corner">Product</th>
            {channels.map((c) => (
              <th key={c.id} scope="col">{channelLabel(c.id, c.label)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <th scope="row" className="pf__prod" title={p.title}>
                <span className="badge badge--kind">{p.code}</span> <b>{p.title}</b>
              </th>
              {p.auditedAt === null ? (
                <td className="pf__cell pf__cell--pending" colSpan={channels.length}>
                  audit not finished · /specmanager-growth init {p.slug}
                </td>
              ) : (
                channels.map((c) => <Cell key={c.id} channel={p.channels.find((x) => x.id === c.id)} />)
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </div>
  );
}
