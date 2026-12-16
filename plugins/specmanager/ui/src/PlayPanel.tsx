import { useEffect, useState } from "react";
import MarkdownEditor from "./MarkdownEditor";
import { fetchPlay, postPlayStatus, putPlay } from "./api";
import { CHANNEL_PRESETS, channelLabel } from "./growthLabels";
import { PanelMessage, SaveBanners, SaveState, useEscClose } from "./panelParts";
import { STATUS_BADGE } from "./PlayCard";
import { MeasuredBand, PostedHint, PublishedBand } from "./PlayResult";
import { PlayFull, PlayOrigin, ProductSummary } from "./types";

interface PlayPanelProps {
  playId: string;
  product: ProductSummary | undefined;
  /** A feature's title by id, for the shipped-origin link. */
  featureTitle: (featureId: string) => string;
  /** Opens a feature document (the shipped feature's walkthrough) in its own panel. */
  onOpenDoc: (docId: string) => void;
  /** Opens another play's panel (a fan-out child's parent). */
  onOpenPlay: (playId: string) => void;
  onClose: () => void;
}

/** The product's scorecard channels, then the presets it lacks, then the play's own channel if neither has it. */
function channelOptions(product: ProductSummary | undefined, current: string): { id: string; label: string }[] {
  const seen = new Set<string>();
  const out: { id: string; label: string }[] = [];
  const add = (id: string, label?: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, label: channelLabel(id, label) });
  };
  for (const c of product?.channels ?? []) add(c.id, c.label);
  for (const id of CHANNEL_PRESETS) add(id);
  add(current);
  return out;
}

/** The path from `.claude/` on, as the footer shows it. */
function shortPath(filePath: string): string {
  const i = filePath.indexOf(".claude/");
  return i === -1 ? filePath : filePath.slice(i);
}

/** The path on one line: the start ellipsised in the middle, the file name kept, the full path in `title`. */
/** The footer hint, a tooltip on the footer and screen-reader text, never visible (owner ruling). */
const NEVER_POSTS = "the board never posts";

function FooterPath({ path }: { path: string }) {
  const cut = path.lastIndexOf("/") + 1;
  return (
    <span className="panel__path" title={path}>
      <span className="panel__path-head">{path.slice(0, cut)}</span>
      <span className="panel__path-file">{path.slice(cut)}</span>
    </span>
  );
}

/** An approved play waits on Claude: the publish command to copy, and what an edit does (mockup 9). */
function HoldLine({ slug }: { slug: string }) {
  const cmd = `/specmanager-growth ${slug} publish`;
  return (
    <div className="ro-hint hold">
      <i className="ring" aria-hidden="true" />
      <span>Waiting to be published from Claude</span>
      <button
        type="button"
        className="link hold__cmd"
        title="copy to clipboard"
        onClick={() => void navigator.clipboard?.writeText(cmd)}
      >
        {cmd}
      </button>
      <span className="hold__note">Edits return it to Drafted</span>
    </div>
  );
}

/** A posted play's hook as static text; the channel is in the crumb (mockup 11). */
function StaticHook({ hook }: { hook: string }) {
  return (
    <div className="play-fields">
      <div className="field field--hook field--static">
        <label>Hook</label>
        <div className="input">{hook}</div>
      </div>
    </div>
  );
}

/** Where the play came from, as a link: a shipped feature's walkthrough, or a fan-out child's parent play. */
function OriginLink({
  origin,
  product,
  featureTitle,
  onOpenDoc,
  onOpenPlay,
}: {
  origin: PlayOrigin | undefined;
  product: ProductSummary | undefined;
  featureTitle: (featureId: string) => string;
  onOpenDoc: (docId: string) => void;
  onOpenPlay: (playId: string) => void;
}) {
  if (origin?.kind === "fanout") {
    const parent = product?.plays.find((p) => p.id === origin.parentId)?.title ?? origin.parentId;
    return (
      <button
        type="button"
        className="chip-origin play-origin"
        title={`Fan-out of: ${parent}\nClick to open it`}
        onClick={() => onOpenPlay(origin.parentId)}
      >
        <span className="ring" />
        <span className="chip-origin__text">fan-out of {parent}</span>
      </button>
    );
  }
  if (origin?.kind !== "ship") return null;
  const title = featureTitle(origin.featureId);
  return (
    <button
      type="button"
      className="chip-origin play-origin"
      title={`From shipped feature: ${title}\nClick to open its walkthrough`}
      onClick={() => onOpenDoc(origin.walkthroughId)}
    >
      <span className="ring" />
      <span className="chip-origin__text">from shipped {title}</span>
      <span className="meta">· walkthrough</span>
    </button>
  );
}

/**
 * Card panel for one play (mockups 8–11): channel, hook and text; Save keeps it, Approve marks the saved text ready, Back to draft undoes that.
 * Plain-text channels get a plain text box in the editor's slot, saved exactly as typed:
 * the markdown editor would escape `#tag`, `_` and bare URLs and collapse blank lines.
 */
export default function PlayPanel({ playId, product, featureTitle, onOpenDoc, onOpenPlay, onClose }: PlayPanelProps) {
  const [play, setPlay] = useState<PlayFull | null>(null);
  const [body, setBody] = useState("");
  const [hook, setHook] = useState("");
  const [channel, setChannel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });

  const show = (p: PlayFull): void => {
    setPlay(p);
    setBody(p.body);
    setHook(p.hook);
    setChannel(p.channel);
  };

  useEffect(() => {
    let cancelled = false;
    setPlay(null);
    setError(null);
    setSave({ kind: "idle" });
    fetchPlay(playId)
      .then((p) => !cancelled && show(p))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [playId]);

  useEscClose(onClose);

  if (error || !play) return <PanelMessage error={error} onClose={onClose} />;

  const approved = play.status === "approved";
  const frozen = play.status === "published" || play.status === "measured";
  const dirty = body !== play.body || hook !== play.hook || channel !== play.channel;
  const empty = play.body.trim() === "";
  const placeholder = `Write the post here, or run /specmanager-growth ${product?.slug ?? play.productId} draft.`;

  const reload = async (): Promise<void> => {
    show(await fetchPlay(play.id));
    setSave({ kind: "idle" });
  };

  const onSave = async (): Promise<void> => {
    setSave({ kind: "saving" });
    const res = await putPlay(play.id, { body, hook, channel }, play.version);
    if (res.ok) {
      show(res.play);
      setSave({ kind: "saved", at: Date.now() });
    } else if (res.status === 409) {
      const current = await fetchPlay(play.id);
      setSave({ kind: "conflict", serverVersion: current.version });
    } else {
      setSave({ kind: "error", message: res.error });
    }
  };

  const onStatus = async (status: "approved" | "drafted"): Promise<void> => {
    try {
      show(await postPlayStatus(play.id, status));
      setSave({ kind: "idle" });
    } catch (e) {
      setSave({ kind: "error", message: (e as Error).message });
    }
  };

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="panel panel--play" onClick={(e) => e.stopPropagation()}>
        <header className="panel__header">
          <div className="panel__header-main">
            <nav className="panel__crumb">
              {product?.title ?? play.productId} <span className="panel__crumb-sep">›</span>{" "}
              {channelLabel(play.channel)}
            </nav>
            <div className="panel__title-row">
              <h2 className="panel__title">{play.title}</h2>
              <span className="panel__meta">
                <span className="panel__version">v{play.version}</span>
              </span>
            </div>
            <div className="panel__badges">
              <span className={STATUS_BADGE[play.status]}>{play.status}</span>
            </div>
            <OriginLink
              origin={play.origin}
              product={product}
              featureTitle={featureTitle}
              onOpenDoc={onOpenDoc}
              onOpenPlay={onOpenPlay}
            />
          </div>
          <div className="panel__header-actions">
            {frozen ? (
              <button className="btn btn--readonly" disabled>Read-only</button>
            ) : (
              <button className="btn" disabled={!dirty || save.kind === "saving"} onClick={onSave}>
                {save.kind === "saving" ? "Saving…" : !dirty ? "Saved" : approved ? "Save as draft" : "Save"}
              </button>
            )}
            {(play.status === "idea" || play.status === "drafted") && (
              <button
                className="btn btn--primary"
                disabled={dirty || empty}
                title={dirty ? "save your changes first" : empty ? "write the draft first" : ""}
                onClick={() => void onStatus("approved")}
              >
                Approve
              </button>
            )}
            {approved && (
              <button className="btn" onClick={() => void onStatus("drafted")}>
                Back to draft
              </button>
            )}
            <button className="panel__close" onClick={onClose} aria-label="Close">×</button>
          </div>
        </header>

        {approved && product && <HoldLine slug={product.slug} />}
        {play.status === "published" && product && (
          <PublishedBand play={play} summary={product.plays.find((p) => p.id === play.id)} slug={product.slug} />
        )}
        {play.status === "measured" && <MeasuredBand play={play} />}

        <SaveBanners
          save={save}
          version={play.version}
          onReload={reload}
          onDismiss={() => setSave({ kind: "idle" })}
        />

        {frozen ? (
          <>
            <StaticHook hook={play.hook} />
            <PostedHint />
          </>
        ) : (
          <div className="play-fields">
            <div className="field field--ch">
              <label htmlFor="play-channel">Channel</label>
              <select
                id="play-channel"
                className="input input--select"
                value={channel}
                onChange={(e) => setChannel(e.currentTarget.value)}
              >
                {channelOptions(product, play.channel).map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </div>
            <div className="field field--hook">
              <label htmlFor="play-hook">Hook</label>
              <input
                id="play-hook"
                className="input"
                value={hook}
                onInput={(e) => setHook(e.currentTarget.value)}
              />
            </div>
          </div>
        )}

        <div className="panel__body panel__body--cols-1">
          <div className="panel__editor">
            {play.plainText ? (
              <textarea
                className="plain-text"
                aria-label="Text"
                placeholder={frozen ? undefined : placeholder}
                value={body}
                readOnly={frozen}
                onInput={(e) => setBody(e.currentTarget.value)}
              />
            ) : (
              <MarkdownEditor
                key={play.id}
                value={body}
                readOnly={frozen}
                noReadOnlyHint
                placeholder={frozen ? undefined : placeholder}
                onChange={setBody}
              />
            )}
          </div>
        </div>

        <footer className="panel__footer" title={NEVER_POSTS}>
          <FooterPath path={shortPath(play.filePath)} />
          <span className="sr-only">{NEVER_POSTS}</span>
        </footer>
      </aside>
    </div>
  );
}
