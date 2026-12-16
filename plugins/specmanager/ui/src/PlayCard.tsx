import { channelLabel } from "./growthLabels";
import { PlayStatus, PlaySummary, ProductSummary } from "./types";

/** Titles the card marks name: a shipped feature's, by feature id. */
export interface MarkTitles {
  feature: (featureId: string) => string;
}

function ArrowUp() {
  return (
    <svg className="ic" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 10V3M3 6l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Marks right of the card's top line (mockup 3), each with a native title. */
function PlayMarks({ play, titles }: { play: PlaySummary; titles: MarkTitles }) {
  const origin = play.origin;
  const marks = [];
  if (origin?.kind === "ship") {
    const text = `From shipped feature: ${titles.feature(origin.featureId)}`;
    marks.push(
      <span key="ship" className="play__mark" title={text} aria-label={text} role="img">
        <ArrowUp />
      </span>
    );
  }
  if (marks.length === 0) return null;
  return <span className="play__marks">{marks}</span>;
}

export const STATUS_BADGE: Record<PlayStatus, string> = {
  idea: "badge",
  drafted: "badge badge--draft",
  approved: "badge badge--approved",
  published: "badge badge--pub",
  measured: "badge",
};

/**
 * One play on the board (mockup 3): product code, channel, a two-line title, and on an approved
 * play the line saying it waits to be published from Claude. The hook stays in the panel; no drag.
 */
export default function PlayCard({
  play,
  product,
  titles,
  onOpen,
}: {
  play: PlaySummary;
  product: ProductSummary;
  titles: MarkTitles;
  onOpen: (id: string) => void;
}) {
  const approved = play.status === "approved";
  return (
    <button
      type="button"
      className={`card card--button play${approved ? " play--approved" : ""}`}
      onClick={() => onOpen(play.id)}
      title={play.id}
    >
      <span className="play__top">
        <span className="badge badge--kind" title={product.title}>{product.code}</span>
        <span className="play__ch">{channelLabel(play.channel)}</span>
        <PlayMarks play={play} titles={titles} />
        <span className={`play__status ${STATUS_BADGE[play.status]}`}>{play.status}</span>
      </span>
      <span className="card__title">{play.title}</span>
      {approved && (
        <span className="play__line">
          <i className="ring" aria-hidden="true" />
          publish from Claude
        </span>
      )}
    </button>
  );
}
