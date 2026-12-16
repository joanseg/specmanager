import { ChannelState, ChannelSummary, ProductSummary } from "./types";
import { CHANNEL_STATES, channelLabel, daysSince, shortDate } from "./growthLabels";

/** Three 7×4px pips; count and colour both carry the state. */
export function Pips({ state }: { state: ChannelState }) {
  return (
    <span className={`pips pips--${state}`} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

function Diamond() {
  return <i className="rec" aria-hidden="true" />;
}

/** The tile's one number: the metric, else the last post's age, else a rule. */
function TileNumber({ channel }: { channel: ChannelSummary }) {
  if (channel.metric) {
    return (
      <div className="tile__num">
        <b>{channel.metric.value.toLocaleString("en-US")}</b> <small>{channel.metric.label}</small>
      </div>
    );
  }
  if (channel.lastPostAt) {
    return (
      <div className="tile__num">
        <b>{daysSince(channel.lastPostAt)}d</b> <small>ago</small>
      </div>
    );
  }
  return <div className="tile__num tile__num--none" />;
}

/** Native tooltip: the state in words, then "Recommended." or the last post's date. */
export function tileTitle(channel: ChannelSummary): string {
  const name = channelLabel(channel.id, channel.label);
  const tail = channel.recommended
    ? " Recommended."
    : channel.lastPostAt
    ? ` Last post ${shortDate(channel.lastPostAt)}.`
    : "";
  return `${name}: ${channel.state}.${tail}`;
}

function tileClass(channel: ChannelSummary): string {
  return `tile${channel.state === "missing" ? " tile--missing" : ""}${channel.recommended ? " tile--rec" : ""}`;
}

function Tile({ channel }: { channel: ChannelSummary }) {
  return (
    <div className={tileClass(channel)} title={tileTitle(channel)}>
      <div className="tile__top">
        <Pips state={channel.state} />
        {channel.recommended && <Diamond />}
      </div>
      <div className="tile__label">{channelLabel(channel.id, channel.label)}</div>
      <TileNumber channel={channel} />
    </div>
  );
}

/** Tiles show channels with a link or a recommendation; the rest fold into "+N". */
export function splitChannels(product: ProductSummary): { shown: ChannelSummary[]; folded: ChannelSummary[] } {
  const shown = product.channels.filter((c) => c.url || c.recommended);
  const folded = product.channels.filter((c) => !c.url && !c.recommended);
  return { shown, folded };
}

function ProductLabel({ product }: { product: ProductSummary }) {
  return (
    <div className="sc-prod" title={product.title}>
      <span className="badge badge--kind">{product.code}</span> <b>{product.title}</b>
    </div>
  );
}

function UnauditedTile({ product }: { product: ProductSummary }) {
  const cmd = `/specmanager-growth init ${product.slug}`;
  return (
    <div className="tile tile--missing tile--pending" title={`${product.title}: audit not finished`}>
      <button
        type="button"
        className="card__empty-cmd"
        onClick={() => void navigator.clipboard?.writeText(cmd)}
        title="copy to clipboard"
      >
        {cmd}
      </button>
    </div>
  );
}

function ProductRow({ product }: { product: ProductSummary }) {
  const { shown, folded } = splitChannels(product);
  return (
    <div className="sc__row">
      <ProductLabel product={product} />
      <div className="sc__tiles">
        {product.auditedAt === null ? (
          <UnauditedTile product={product} />
        ) : (
          <>
            {shown.map((c) => (
              <Tile key={c.id} channel={c} />
            ))}
            {folded.length > 0 && (
              <div className="tile-more" title={`${folded.length} channels with no link yet`}>
                +{folded.length}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="sc-legend">
      {CHANNEL_STATES.map((s) => (
        <span key={s} className="lg">
          <Pips state={s} /> {s}
        </span>
      ))}
      <span className="lg">
        <Diamond /> recommended
      </span>
    </div>
  );
}

/** Scorecard strip (mockup 2): the legend line, then one row of channel tiles per product. */
export default function ScorecardStrip({ products }: { products: ProductSummary[] }) {
  return (
    <section className="sc" aria-label="Scorecard">
      <div className="sc__top">
        <Legend />
      </div>
      {products.map((p) => (
        <ProductRow key={p.id} product={p} />
      ))}
    </section>
  );
}
