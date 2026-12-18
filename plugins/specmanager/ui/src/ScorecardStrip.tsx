import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { postGapHandoff } from "./api";
import { ChannelState, ChannelSummary, DataSourceSummary, GapSummary, GrowthArea, ProductSummary } from "./types";
import { CHANNEL_STATES, channelLabel, daysSince, DOC_KIND_LABEL, presetRank, shortDate } from "./growthLabels";
import Portfolio from "./Portfolio";

/** The one open detail: a channel tile, or a product's "+N" list. */
type OpenDetail = { productId: string; key: string } | null;
const MORE = "+more";
const NOTES = "+notes";
const GAPS = "+gaps";
/** Sources detail key prefix; the pressed chip's source id follows it. */
const SOURCES = "+sources:";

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

/** The notes chip under a product's label: the count only (full text in title and aria-label); opens the notes list in the detail row. */
function NotesChip({ product, open, onToggle }: { product: ProductSummary; open: boolean; onToggle: () => void }) {
  const n = product.docs.length;
  const text = `${product.title}: ${n} ${n === 1 ? "note" : "notes"}`;
  return (
    <button
      type="button"
      className={`sc-notes${open ? " sc-notes--open" : ""}`}
      title={text}
      aria-label={text}
      aria-expanded={open}
      onClick={onToggle}
    >
      {n}
    </button>
  );
}

/** Notes list (not drawn): the product's notes, digests and voice, newest first, then the next step to copy. */
function NotesDetail({ product, onOpenDoc }: { product: ProductSummary; onOpenDoc: (docId: string) => void }) {
  const docs = [...product.docs].reverse();
  const next = product.nextStep && `/specmanager-growth ${product.slug} ${product.nextStep}`;
  return (
    <div className="sc-detail">
      <div className="sc-detail__head">
        <b>{product.title} notes</b>
      </div>
      {docs.length === 0 ? (
        <p>No notes yet. The research step writes the first one.</p>
      ) : (
        <ul className="notes">
          {docs.map((d) => (
            <li key={d.id}>
              <button type="button" className="notes__item" title={d.id} onClick={() => onOpenDoc(d.id)}>
                <span className="notes__kind">{DOC_KIND_LABEL[d.kind] ?? d.kind}</span>
                <span className="notes__title">{d.title}</span>
                <span className="notes__date">{shortDate(d.updatedAt)} · v{d.version}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {next && (
        <p className="notes__next">
          Next step{" "}
          <button
            type="button"
            className="link notes__cmd"
            title="copy to clipboard"
            onClick={() => void navigator.clipboard?.writeText(next)}
          >
            {next}
          </button>
        </p>
      )}
    </div>
  );
}

/** The gaps chip beside the notes chip: the count only, dashed (full text in title and aria-label); opens the tracking gaps list in the detail row. */
function GapsChip({ product, open, onToggle }: { product: ProductSummary; open: boolean; onToggle: () => void }) {
  const n = product.gaps.length;
  const text = `${product.title}: ${n} tracking ${n === 1 ? "gap" : "gaps"}`;
  return (
    <button
      type="button"
      className={`sc-notes sc-notes--gaps${open ? " sc-notes--open" : ""}`}
      title={text}
      aria-label={text}
      aria-expanded={open}
      onClick={onToggle}
    >
      {n}
    </button>
  );
}

const AREA_LABEL: Record<GrowthArea, string> = {
  analytics: "Analytics",
  seo: "SEO",
  channels: "Channels",
  connected: "Connected",
  positioning: "Positioning",
};

/** What a hand-off left on its gap: the result line, kept for this session. */
type GapOutcome = { ok: true; slug: string; featureId: string } | { ok: false; text: string };

function GapRow({
  gap,
  outcome,
  onHandOff,
  onShowFeature,
}: {
  gap: GapSummary;
  outcome: GapOutcome | undefined;
  onHandOff: () => Promise<void>;
  onShowFeature: (featureId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const handedOff = outcome?.ok ? outcome : gap.featureId && gap.slug ? { slug: gap.slug, featureId: gap.featureId } : null;
  const press = async (): Promise<void> => {
    setBusy(true);
    await onHandOff();
    setBusy(false);
  };
  return (
    <li className="gaps__row">
      <span className="notes__kind">{AREA_LABEL[gap.area]}</span>
      <span className="gaps__body">
        <span className="notes__title">{gap.label}</span>
        <small className="gaps__evidence">{gap.evidence}</small>
      </span>
      {handedOff ? (
        <span className="handoff__result">
          {outcome?.ok ? "Draft feature " : "Handed off to "}
          <button
            type="button"
            className="link"
            title="Show this feature on the Builder board"
            onClick={() => onShowFeature(handedOff.featureId)}
          >
            {handedOff.slug}
          </button>
          {outcome?.ok && (
            <>
              {" "}· next <span className="mono">/specmanager-prd {handedOff.slug}</span>
            </>
          )}
        </span>
      ) : (
        <button type="button" className="status-pill" disabled={busy} title="Create a draft feature for this gap" onClick={press}>
          Hand off
        </button>
      )}
      {outcome && !outcome.ok && <span className="handoff__result handoff__result--error gaps__error">{outcome.text}</span>}
    </li>
  );
}

/** Tracking gaps list (not drawn): each gap with its evidence, a hand-off button, then the result line. */
function GapsDetail({ product, onShowFeature }: { product: ProductSummary; onShowFeature: (featureId: string) => void }) {
  const [outcomes, setOutcomes] = useState<Record<string, GapOutcome>>({});
  const handOff = (gapId: string) => async (): Promise<void> => {
    try {
      const res = await postGapHandoff(product.id, [gapId]);
      const made = res.created[0];
      const kept = res.skipped[0];
      const outcome: GapOutcome = made
        ? { ok: true, slug: made.slug, featureId: made.id }
        : { ok: false, text: `Already handed off (${kept?.featureId ?? gapId})` };
      setOutcomes((o) => ({ ...o, [gapId]: outcome }));
    } catch (err) {
      setOutcomes((o) => ({ ...o, [gapId]: { ok: false, text: `Not handed off: ${(err as Error).message}` } }));
    }
  };
  return (
    <div className="sc-detail">
      <div className="sc-detail__head">
        <b>{product.title} tracking gaps</b>
      </div>
      <ul className="notes">
        {product.gaps.map((g) => (
          <GapRow key={g.id} gap={g} outcome={outcomes[g.id]} onHandOff={handOff(g.id)} onShowFeature={onShowFeature} />
        ))}
      </ul>
    </div>
  );
}

/** What a no-access source cannot see: the app for app surfaces, else the site. */
function seenThing(product: ProductSummary, source: DataSourceSummary): string {
  return source.surface === "app" || source.surface === "mobile-app" ? "the app" : bareUrl(product.site);
}

/** A source chip's native tooltip and accessible name (mockup 15). */
export function sourceTitle(product: ProductSummary, source: DataSourceSummary): string {
  if (source.state === "connected") return `${source.label}: connected through ${source.tool}`;
  if (source.state === "connected-no-access") return `${source.label}: connected, no access to ${seenThing(product, source)}`;
  return `${source.label}: not connected — ${source.where}`;
}

const CHIP_CLASS: Partial<Record<DataSourceSummary["state"], string>> = {
  connected: "src-chip",
  "connected-no-access": "src-chip src-chip--noaccess",
  missing: "src-chip src-chip--missing",
};

const RING_CLASS: Partial<Record<DataSourceSummary["state"], string>> = {
  connected: "ring ring--full",
  "connected-no-access": "ring ring--slash",
  missing: "ring",
};

/** "7 not needed · 2 unknown", each part only when its count is above zero. */
export function sourcesTail(sources: DataSourceSummary[]): string {
  const notNeeded = sources.filter((s) => s.state === "not-needed").length;
  const unknown = sources.filter((s) => s.state === "unknown").length;
  return [notNeeded > 0 && `${notNeeded} not needed`, unknown > 0 && `${unknown} unknown`].filter(Boolean).join(" · ");
}

/** A missing source's "where": a setup command (copied on press) when it starts with "/", else plain text. */
function SourceWhere({ where }: { where: string }) {
  if (!where.startsWith("/")) return <span className="srcs__where">{where}</span>;
  const cmd = where.split(" or ")[0] ?? where;
  return (
    <button
      type="button"
      className="link srcs__where srcs__where--cmd"
      title="copy to clipboard"
      onClick={() => void navigator.clipboard?.writeText(cmd)}
    >
      {where}
    </button>
  );
}

/** One detail row: the label, a state badge, then the tool, what it cannot see, or where to connect. */
function SourceLine({ product, source }: { product: ProductSummary; source: DataSourceSummary }) {
  const badge =
    source.state === "connected" ? (
      <span className="badge badge--pub">connected</span>
    ) : source.state === "connected-no-access" ? (
      <span className="badge badge--miss">
        <i className="ring ring--slash" aria-hidden="true" />
        no access
      </span>
    ) : source.state === "unknown" ? (
      <span className="badge badge--unk">
        <i className="ring ring--dotted" aria-hidden="true" />
        unknown
      </span>
    ) : (
      <span className="srcs__state">missing</span>
    );
  const where =
    source.state === "connected" ? (
      <span className="srcs__where">through {source.tool}</span>
    ) : source.state === "connected-no-access" ? (
      <span className="srcs__where">
        {source.tool} cannot see {seenThing(product, source)}
      </span>
    ) : source.state === "unknown" ? (
      <span className="srcs__where">{source.surface.replace(/-/g, " ")} not seen; re-run init if it exists</span>
    ) : (
      <SourceWhere where={source.where} />
    );
  return (
    <li title={source.evidence || undefined}>
      <span className="srcs__name">{source.label}</span>
      <span>{badge}</span>
      {where}
    </li>
  );
}

/** Sources detail (mockup 16): due sources in table order, then unknown ones; not-needed ones as a count. */
function SourcesDetail({ product }: { product: ProductSummary }) {
  const due = product.dataSources.filter((s) => CHIP_CLASS[s.state]);
  const unknown = product.dataSources.filter((s) => s.state === "unknown");
  const connected = due.filter((s) => s.state === "connected").length;
  const notNeeded = product.dataSources.filter((s) => s.state === "not-needed").length;
  return (
    <div className="sc-detail sc-detail--sources">
      <div className="sc-detail__head">
        <b>{product.title} data sources</b>
        <span className="badge">
          {connected} of {due.length} connected
        </span>
      </div>
      <ul className="srcs">
        {[...due, ...unknown].map((s) => (
          <SourceLine key={s.id} product={product} source={s} />
        ))}
      </ul>
      {notNeeded > 0 && <p className="srcs__foot">{notNeeded} not needed.</p>}
    </div>
  );
}

/** A product audited before data sources existed: the plain lead, then a quiet "not checked" chip that copies init (mockup 17, R53). */
function UncheckedSources({ product }: { product: ProductSummary }) {
  const cmd = `/specmanager-growth init ${product.slug}`;
  return (
    <div className="sc-sources">
      <span className="sc-sources__label">Data sources</span>
      <button
        type="button"
        className="src-chip src-chip--unchecked"
        title={cmd}
        aria-label={`Data sources not checked. Copy ${cmd}`}
        onClick={() => void navigator.clipboard?.writeText(cmd)}
      >
        not checked
      </button>
    </div>
  );
}

/** The "+N more" button's key suffix; it never matches a source id. */
const MORE_SOURCES = "+more";

/** Chips that fit on one line of `row`: the largest k whose chips, "+N more" (when k < n) and the count fit (R48). */
function chipsThatFit(row: HTMLElement, ghost: HTMLElement): number {
  const start = ghost.getBoundingClientRect().left;
  const right = (el: Element): number => el.getBoundingClientRect().right - start;
  const chips = [...ghost.querySelectorAll(".src-chip")];
  const more = ghost.querySelector(".src-more");
  const tail = ghost.querySelector(".src-none:not(.src-more)");
  const gap = parseFloat(getComputedStyle(ghost).columnGap) || 0;
  const width = (el: Element | null): number =>
    el ? gap + el.getBoundingClientRect().width + parseFloat(getComputedStyle(el).marginLeft) : 0;
  const room = row.clientWidth;
  for (let k = chips.length; k > 0; k--) {
    const used = right(chips[k - 1]!) + (k < chips.length ? width(more) : 0) + width(tail);
    if (used <= room) return k;
  }
  return 0;
}

/** One line under an audited product's tiles (mockup 14): the due chips that fit, "+N more", then the count. */
function SourceChips({
  product,
  openId,
  onToggle,
}: {
  product: ProductSummary;
  openId: string | null;
  onToggle: (id: string) => void;
}) {
  const chips = product.dataSources.filter((s) => CHIP_CLASS[s.state]);
  const tail = sourcesTail(product.dataSources);
  const rowRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(chips.length);

  useLayoutEffect(() => {
    const row = rowRef.current;
    const ghost = ghostRef.current;
    if (!row || !ghost) return;
    const measure = (): void => setFit(chipsThatFit(row, ghost));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [product.dataSources]);

  const hidden = chips.length - fit;
  return (
    <div className="sc-sources" ref={rowRef}>
      <div className="src-ghost" aria-hidden="true">
        <div className="src-ghost__row" ref={ghostRef}>
          <span className="sc-sources__label">Data sources</span>
          {chips.map((s) => (
            <span key={s.id} className={CHIP_CLASS[s.state]}>
              <i className={RING_CLASS[s.state]} />
              {s.label}
            </span>
          ))}
          <span className="src-none src-more">+{chips.length} more</span>
          {tail && <span className="src-none">{tail}</span>}
        </div>
      </div>
      <span className="sc-sources__label">Data sources</span>
      {chips.slice(0, fit).map((s) => {
        const title = sourceTitle(product, s);
        const open = openId === s.id;
        return (
          <button
            key={s.id}
            type="button"
            className={`${CHIP_CLASS[s.state]}${open ? " src-chip--open" : ""}`}
            title={title}
            aria-label={title}
            aria-expanded={openId !== null}
            onClick={() => onToggle(s.id)}
          >
            <i className={RING_CLASS[s.state]} aria-hidden="true" />
            {s.label}
          </button>
        );
      })}
      {hidden > 0 && (
        <button
          type="button"
          className={`src-none src-more${openId === MORE_SOURCES ? " src-more--open" : ""}`}
          title={chips
            .slice(fit)
            .map((s) => s.label)
            .join(", ")}
          aria-expanded={openId !== null}
          onClick={() => onToggle(MORE_SOURCES)}
        >
          +{hidden} more
        </button>
      )}
      {tail && <span className="src-none">{tail}</span>}
    </div>
  );
}

/** The sources line: the not-checked chip for an old profile, else the chips that fit on one line. */
function SourcesRow({
  product,
  openId,
  onToggle,
}: {
  product: ProductSummary;
  /** The pressed chip's source id (or "+more") while the sources detail is open. */
  openId: string | null;
  onToggle: (id: string) => void;
}) {
  if (product.dataSources.length === 0) return <UncheckedSources product={product} />;
  return <SourceChips product={product} openId={openId} onToggle={onToggle} />;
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
  onOpenDoc,
  onShowFeature,
}: {
  product: ProductSummary;
  focus: "all" | "on" | "off";
  openKey: string | null;
  onToggle: (key: string) => void;
  onFilter: (slug: string | null) => void;
  onOpenDoc: (docId: string) => void;
  onShowFeature: (featureId: string) => void;
}) {
  const { shown, folded } = splitChannels(product);
  const openChannel = shown.find((c) => c.id === openKey);
  const productLabel = (
    <ProductLabel product={product} on={focus === "on"} onPress={() => onFilter(focus === "on" ? null : product.slug)} />
  );
  if (focus === "off") {
    return <div className="sc__row sc__row--off">{productLabel}</div>;
  }
  const label =
    product.auditedAt === null ? (
      productLabel
    ) : (
      <div className="sc-head">
        {productLabel}
        <span className="sc-chips">
          {product.docs.length > 0 && <NotesChip product={product} open={openKey === NOTES} onToggle={() => onToggle(NOTES)} />}
          {product.gaps.length > 0 && <GapsChip product={product} open={openKey === GAPS} onToggle={() => onToggle(GAPS)} />}
        </span>
      </div>
    );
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
    {product.auditedAt !== null && (
      <SourcesRow
        product={product}
        openId={openKey?.startsWith(SOURCES) ? openKey.slice(SOURCES.length) : null}
        onToggle={(id) => onToggle(SOURCES + id)}
      />
    )}
    {openChannel && <ChannelDetail product={product} channel={openChannel} />}
    {openKey === MORE && folded.length > 0 && <MissingDetail folded={folded} />}
    {openKey === NOTES && product.docs.length > 0 && <NotesDetail product={product} onOpenDoc={onOpenDoc} />}
    {openKey?.startsWith(SOURCES) && product.dataSources.length > 0 && <SourcesDetail product={product} />}
    {openKey === GAPS && product.gaps.length > 0 && <GapsDetail product={product} onShowFeature={onShowFeature} />}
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

/** Scorecard strip (mockup 2): the legend line, then one row of channel tiles per product (label, notes and gaps chips, tiles), or the Portfolio table. */
export default function ScorecardStrip({
  products,
  filter,
  onFilter,
  onOpenDoc,
  onShowFeature,
}: {
  products: ProductSummary[];
  /** Slug of the one product shown, or null for All. */
  filter: string | null;
  onFilter: (slug: string | null) => void;
  /** Opens a growth doc (a note, digest or voice) in its panel. */
  onOpenDoc: (docId: string) => void;
  /** Jumps to a feature's Builder row (a handed-off gap). */
  onShowFeature: (featureId: string) => void;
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
      onOpenDoc={onOpenDoc}
      onShowFeature={onShowFeature}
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
