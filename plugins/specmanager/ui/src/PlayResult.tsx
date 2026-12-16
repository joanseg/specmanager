/** Result bands of a posted play's panel (mockups 10 and 11). */
import { channelLabel, shortDate } from "./growthLabels";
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

const num = (n: number): string => n.toLocaleString("en-US");

/** Where the figures came from, in words: a typed number is the owner's. */
function sourceText(source: string): string {
  return source === "owner (typed)" ? "typed by you" : source;
}

/** Whole days from publishing to measuring, as the period the number covers. */
function periodText(from: string, to: string): string {
  const days = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** This play against the channel's usual result: two bars on one scale, the wider at 100%. */
function Compare({ value, usual, label, channel }: { value: number; usual: number; label: string; channel: string }) {
  const top = Math.max(value, usual, 1);
  const name = `${channelLabel(channel)} usual`;
  const rows: [string, number, boolean][] = [
    ["This play", value, true],
    [name, usual, false],
  ];
  return (
    <div className="cmp" role="img" aria-label={`This play ${num(value)} ${label} against the ${name} of ${num(usual)}`}>
      {rows.map(([lbl, v, mine]) => (
        <div key={lbl} className="cmp__row" aria-hidden="true">
          <span className="cmp__lbl">{lbl}</span>
          <span className="cmp__track">
            <i className={`cmp__bar${mine ? " cmp__bar--this" : ""}`} style={{ width: `${(v / top) * 100}%` }} />
          </span>
          <span className="cmp__val">{num(v)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Measured (mockup 11): the first metric at 34px with the owner's worked mark, the period, the
 * source and any further metrics; the link and both dates; bars against `usual` unless it is null.
 */
export function MeasuredBand({ play }: { play: PlayFull }) {
  const { result, publication } = play;
  if (!result) return null;
  const [[label, value] = ["", 0], ...rest] = Object.entries(result.metrics);
  return (
    <div className="res">
      <div className="res__main">
        <div className="res__big">
          <b>{num(value)}</b> <small>{label}</small>
          <span className={`verdict ${result.worked ? "verdict--pass" : "verdict--not"}`}>
            {result.worked ? "worked" : "didn't work"}
          </span>
        </div>
        <div className="res__meta">
          {publication && <span>{periodText(publication.at, result.at)}</span>}
          <span>{sourceText(result.source)}</span>
          {rest.map(([k, v]) => (
            <span key={k}>
              {num(v)} {k}
            </span>
          ))}
        </div>
        {result.note && <p className="res__note">{result.note}</p>}
        {publication && <PublicationLink publication={publication} />}
        <div className="res__meta">
          {publication && <span>Published {shortDate(publication.at)}</span>}
          <span>Measured {shortDate(result.at)}</span>
        </div>
      </div>
      {play.usual !== null && <Compare value={value} usual={play.usual} label={label} channel={play.channel} />}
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
