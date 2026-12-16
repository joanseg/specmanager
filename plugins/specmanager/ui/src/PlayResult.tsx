/** Result bands of a posted play's panel (mockups 10 and 11). */
import { shortDate } from "./growthLabels";
import { PlayFull, PlaySummary } from "./types";

/** "pesso.xyz/send-money-home" — a link's text without the scheme or a trailing slash. */
export function bareUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

function CopyCmd({ text }: { text: string }) {
  return (
    <button
      type="button"
      className="link res__cmd"
      title="copy to clipboard"
      onClick={() => void navigator.clipboard?.writeText(text)}
    >
      {text}
    </button>
  );
}

/** How the post went out: through a connector, or by the owner. */
function viaText(p: NonNullable<PlayFull["publication"]>): string {
  return p.via === "connector" ? `via ${p.connector ?? "connector"}` : "posted by you";
}

export function PublicationLink({ publication }: { publication: NonNullable<PlayFull["publication"]> }) {
  return (
    <a className="res__link" href={publication.url} target="_blank" rel="noopener noreferrer">
      {bareUrl(publication.url)}
    </a>
  );
}

/**
 * Published, not measured (mockup 10): the link, the date and how it went out, then when
 * measuring is due with the measure command to copy; ring and date turn --tertiary once due.
 */
export function PublishedBand({ play, summary, slug }: { play: PlayFull; summary: PlaySummary | undefined; slug: string }) {
  const pub = play.publication;
  if (!pub) return null;
  const due = summary?.due ?? false;
  const dueAt = summary?.measureDueAt;
  return (
    <div className="res">
      <div className="res__main">
        <PublicationLink publication={pub} />
        <div className="res__meta">
          <span>Published {shortDate(pub.at)}</span>
          <span>{viaText(pub)}</span>
        </div>
        {dueAt && (
          <div className={`res__due${due ? " res__due--due" : ""}`}>
            <i className="ring" aria-hidden="true" />
            <span>Measure due {shortDate(dueAt)}</span>
            <CopyCmd text={`/specmanager-growth ${slug} measure`} />
          </div>
        )}
      </div>
    </div>
  );
}

/** The row above a posted play's text: it is the record of what went out. */
export function PostedHint() {
  return (
    <div className="ro-hint">
      <i className="dot" aria-hidden="true" />
      Posted text, read-only
    </div>
  );
}
