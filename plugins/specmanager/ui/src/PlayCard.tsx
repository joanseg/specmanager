import { channelLabel, shortDate } from "./growthLabels";
import { PlayStatus, PlaySummary, ProductSummary } from "./types";

/** Titles the card marks name: a shipped feature's, by feature id; a fan-out parent's, by play id. */
export interface MarkTitles {
  feature: (featureId: string) => string;
  play: (playId: string) => string;
}

function ArrowUp() {
  return (
    <svg className="ic" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 10V3M3 6l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Fan-out parent: one play branching into children (not drawn in the design). */
function Branch() {
  return (
    <svg className="ic" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 2v8M3 6h2.5a3 3 0 003-3V2M8.5 2L7 3.5M8.5 2L10 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Measure due: a clock beside the date. */
function Clock() {
  return (
    <svg className="ic" viewBox="0 0 12 12" aria-hidden="true">
      <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M6 3.6V6l1.7 1" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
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
  if (origin?.kind === "fanout") {
    const text = `Fan-out of: ${titles.play(origin.parentId)}`;
    marks.push(
      <span key="fanout" className="play__mark" title={text} aria-label={text} role="img">
        <Branch />
      </span>
    );
  }
  if (play.scheduledFor) {
    const text = `Scheduled for ${shortDate(play.scheduledFor)}; nothing posts on the date by itself`;
    marks.push(
      <span key="scheduled" className="play__mark" title={text}>
        {shortDate(play.scheduledFor)}
      </span>
    );
  }
  if (play.status === "published" && play.measureDueAt) {
    const date = shortDate(play.measureDueAt);
    const text = play.due ? `Measure was due ${date}; measure it from Claude` : `Measure due ${date}`;
    marks.push(
      <span key="due" className={`play__mark${play.due ? " play__mark--due" : ""}`} title={text} aria-label={text} role="img">
        <Clock />
        <span aria-hidden="true">{date}</span>
      </span>
    );
  }
  if (play.status === "measured" && play.worked !== null) {
    const text = play.worked ? "Worked, as you marked it in Claude" : "Didn't work, as you marked it in Claude";
    marks.push(
      <span key="worked" className={play.worked ? "badge badge--approved" : "badge"} title={text}>
        {play.worked ? "worked" : "didn't work"}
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
  measured: "badge badge--pub",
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
        {/* Shown below 640px only; a measured card's worked badge already says where it stands. */}
        {!(play.status === "measured" && play.worked !== null) && (
          <span className={`play__status ${STATUS_BADGE[play.status]}`}>{play.status}</span>
        )}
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
