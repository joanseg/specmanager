import { useEffect, useState } from "react";
import { ChannelState, ChannelSummary, ProductSummary } from "./types";
import { CHANNEL_STATES, channelLabel, daysSince, presetRank, shortDate } from "./growthLabels";
import Portfolio from "./Portfolio";

/** The one open detail: a channel tile, or a product's "+N" list. */
type OpenDetail = { productId: string; key: string } | null;
const MORE = "+more";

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

function tileClass(channel: ChannelSummary, open: boolean): string {
  return `tile${channel.state === "missing" ? " tile--missing" : ""}${channel.recommended ? " tile--rec" : ""}${
    open ? " tile--open" : ""
  }`;
}

function Tile({ channel, open, onToggle }: { channel: ChannelSummary; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={tileClass(channel, open)}
      title={tileTitle(channel)}
      aria-expanded={open}
      onClick={onToggle}
    >
      <div className="tile__top">
        <Pips state={channel.state} />
        {channel.recommended && <Diamond />}
      </div>
      <div className="tile__label">{channelLabel(channel.id, channel.label)}</div>
      <TileNumber channel={channel} />
    </button>
  );
}

const STATE_BADGE: Record<ChannelState, string> = {
  missing: "badge",
  present: "badge",
  connected: "badge badge--pub",
  active: "badge badge--approved",
};

/** "pesso.xyz/blog" — a link's text without the scheme or a trailing slash. */
function bareUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** Where the tile's number came from, in words. */
function sourceLine(channel: ChannelSummary): string | null {
  if (channel.metric) {
    const m = channel.metric;
    return `${m.value.toLocaleString("en-US")} ${m.label}. Read through ${m.source} on ${shortDate(m.asOf)}.`;
  }
  if (!channel.lastPostAt) return null;
  const from =
    channel.lastPostSource === "public"
      ? ", read from the public page"
      : channel.lastPostSource === "connector"
      ? ", read through the connector"
      : "";
  return `Last post ${shortDate(channel.lastPostAt)}${from}.`;
}

/** Detail row under a product (mockup 6): state, source and date, the reason, the link. */
function ChannelDetail({ product, channel }: { product: ProductSummary; channel: ChannelSummary }) {
  const reason = product.recommendations.find((r) => r.channel === channel.id)?.reason;
  const source = sourceLine(channel);
  return (
    <div className="sc-detail">
      <div className="sc-detail__head">
        <b>{channelLabel(channel.id, channel.label)}</b>
        <span className={STATE_BADGE[channel.state]}>{channel.state}</span>
        {channel.recommended && <span className="badge">recommended</span>}
      </div>
      {source && <p>{source}</p>}
      {reason && <p>Why this channel: {reason}</p>}
      {channel.url && (
        <a href={channel.url} target="_blank" rel="noopener noreferrer">
          {bareUrl(channel.url)}
        </a>
      )}
    </div>
  );
}

/** Detail row for "+N" (mockup 7): the unlinked channels as names, preset order, custom last. */
function MissingDetail({ folded }: { folded: ChannelSummary[] }) {
  const sorted = [...folded].sort((a, b) => presetRank(a.id) - presetRank(b.id));
  return (
    <div className="sc-detail">
      <div className="sc-detail__head">
        <b>{folded.length} channels with no link yet</b>
      </div>
      <div className="sc-detail__chips">
        {sorted.map((c) => (
          <span key={c.id}>{channelLabel(c.id, c.label)}</span>
        ))}
      </div>
    </div>
  );
}

/** Tiles show channels with a link or a recommendation; the rest fold into "+N". */
export function splitChannels(product: ProductSummary): { shown: ChannelSummary[]; folded: ChannelSummary[] } {
  const shown = product.channels.filter((c) => c.url || c.recommended);
  const folded = product.channels.filter((c) => !c.url && !c.recommended);
  return { shown, folded };
}

/** The row label, also the filter: pressing it narrows the board, pressing it again returns to All. */
function ProductLabel({ product, on, onPress }: { product: ProductSummary; on: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      className={`sc-prod${on ? " sc-prod--on" : ""}`}
      title={on ? product.title : `Show only ${product.title}`}
      aria-pressed={on}
      onClick={onPress}
    >
      <span className="badge badge--kind">{product.code}</span> <b>{product.title}</b>
    </button>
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

function ProductRow({
  product,
  focus,
  openKey,
  onToggle,
  onFilter,
}: {
  product: ProductSummary;
  focus: "all" | "on" | "off";
  openKey: string | null;
  onToggle: (key: string) => void;
  onFilter: (slug: string | null) => void;
}) {
  const { shown, folded } = splitChannels(product);
  const openChannel = shown.find((c) => c.id === openKey);
  const label = (
    <ProductLabel product={product} on={focus === "on"} onPress={() => onFilter(focus === "on" ? null : product.slug)} />
  );
  if (focus === "off") {
    return <div className="sc__row sc__row--off">{label}</div>;
  }
  return (
    <>
    <div className="sc__row">
      {label}
      <div className="sc__tiles">
        {product.auditedAt === null ? (
          <UnauditedTile product={product} />
        ) : (
          <>
            {shown.map((c) => (
              <Tile key={c.id} channel={c} open={openKey === c.id} onToggle={() => onToggle(c.id)} />
            ))}
            {folded.length > 0 && (
              <button
                type="button"
                className={`tile-more${openKey === MORE ? " tile-more--open" : ""}`}
                title={`${folded.length} channels with no link yet`}
                aria-expanded={openKey === MORE}
                onClick={() => onToggle(MORE)}
              >
                +{folded.length}
              </button>
            )}
          </>
        )}
      </div>
    </div>
    {openChannel && <ChannelDetail product={product} channel={openChannel} />}
    {openKey === MORE && folded.length > 0 && <MissingDetail folded={folded} />}
    </>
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

/** Scorecard strip (mockup 2): the legend line, then one row of channel tiles per product, or the Portfolio table. */
export default function ScorecardStrip({
  products,
  filter,
  onFilter,
}: {
  products: ProductSummary[];
  /** Slug of the one product shown, or null for All. */
  filter: string | null;
  onFilter: (slug: string | null) => void;
}) {
  const [open, setOpen] = useState<OpenDetail>(null);
  const [portfolio, setPortfolio] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const toggle = (productId: string, key: string): void =>
    setOpen((cur) => (cur?.productId === productId && cur.key === key ? null : { productId, key }));

  const many = products.length > 1;
  const rows = products.map((p) => (
    <ProductRow
      key={p.id}
      product={p}
      focus={filter === null ? "all" : filter === p.slug ? "on" : "off"}
      openKey={open?.productId === p.id ? open.key : null}
      onFilter={onFilter}
      onToggle={(key) => toggle(p.id, key)}
    />
  ));

  return (
    <section className="sc" aria-label="Scorecard">
      <div className="sc__top">
        {many && (
          <button
            type="button"
            className={`sc-all${portfolio ? " sc-all--on" : ""}`}
            aria-pressed={portfolio}
            title="One row per product, one column per channel"
            onClick={() => setPortfolio((on) => !on)}
          >
            Portfolio
          </button>
        )}
        {many && (
          <button
            type="button"
            className={`sc-all${filter === null ? " sc-all--on" : ""}`}
            aria-pressed={filter === null}
            onClick={() => onFilter(null)}
          >
            All
          </button>
        )}
        <Legend />
      </div>
      {many && portfolio ? <Portfolio products={products} /> : rows}
    </section>
  );
}
