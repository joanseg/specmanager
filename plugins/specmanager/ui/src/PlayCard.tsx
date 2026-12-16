import { channelLabel } from "./growthLabels";
import { PlayStatus, PlaySummary, ProductSummary } from "./types";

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
  onOpen,
}: {
  play: PlaySummary;
  product: ProductSummary;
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
