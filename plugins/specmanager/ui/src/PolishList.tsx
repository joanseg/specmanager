import { useState } from "react";
import { evidenceImageUrl } from "./api";
import { Tile } from "./EvidenceStates";
import { PolishFile, PolishRound, PolishSuggestion, UiEvidenceCell, UiEvidenceManifest } from "./types";

/** The round recorded for this phase and run, if any; the section renders only for it. */
export function roundFor(polish: PolishFile | null, phase: string, run: string): PolishRound | null {
  return polish?.rounds.find((r) => r.phase === phase && r.run === run) ?? null;
}

interface PolishListProps {
  featureId: string;
  round: PolishRound;
  /** The round's run manifest: maps each screenshot to its cell label and mockup. */
  manifest: UiEvidenceManifest;
}

/** Polish suggestions for one passing run: ranked rows with one-line reasons and their captures (design screen 1). */
export default function PolishList({ featureId, round, manifest }: PolishListProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [foldOpen, setFoldOpen] = useState(false);
  const rows = [...round.suggestions].sort((a, b) => a.rank - b.rank);
  const url = (file: string): string => evidenceImageUrl(featureId, round.phase, round.run, file);
  const picked = round.picked === null ? null : new Set(round.picked);
  const lead = picked ? rows.filter((s) => picked.has(s.id)) : rows;
  const rest = picked ? rows.filter((s) => !picked.has(s.id)) : [];

  const row = (s: PolishSuggestion, isPicked: boolean) => (
    <SuggestionRow
      key={s.id}
      suggestion={s}
      picked={isPicked}
      open={openId === s.id}
      onToggle={() => setOpenId(openId === s.id ? null : s.id)}
      url={url}
      manifest={manifest}
    />
  );

  return (
    <section className="pol" aria-labelledby="pol-title">
      <div className="pol__head">
        <h3 className="pol__title" id="pol-title">Polish suggestions</h3>
        <StatusPill round={round} />
      </div>
      <SubLine round={round} featureId={featureId} />
      <ol className="pol__list">
        {lead.map((s) => row(s, picked !== null))}
        {rest.length > 0 && (
          <li className="pol__item">
            <button type="button" className="sug sug--fold" aria-expanded={foldOpen} onClick={() => setFoldOpen(!foldOpen)}>
              <span className="sug__rank" aria-hidden="true">{foldOpen ? "▾" : "▸"}</span>
              <span className="sug__reason">{rest.length} not picked</span>
            </button>
          </li>
        )}
        {foldOpen && rest.map((s) => row(s, false))}
      </ol>
    </section>
  );
}

/** Waiting, "n picked" or "None picked" (design screens 1, 3 and 4). */
function StatusPill({ round }: { round: PolishRound }) {
  if (round.picked === null) return <span className="pol__pill pol__pill--wait">Waiting for your pick</span>;
  if (round.picked.length === 0) return <span className="pol__pill pol__pill--quiet">None picked</span>;
  return <span className="pol__pill pol__pill--picked">{round.picked.length} picked</span>;
}

/** The pick prompt, the polish phase link, or "Planning the polish phase." while it has none yet. */
function SubLine({ round, featureId }: { round: PolishRound; featureId: string }) {
  if (round.picked === null) return <p className="pol__sub">Pick in the build chat. The verdict stays pass.</p>;
  if (round.picked.length === 0) return null;
  if (round.polishPhase === null) return <p className="pol__sub">Planning the polish phase.</p>;
  const href = `#/evidence/${encodeURIComponent(featureId)}/${encodeURIComponent(round.polishPhase)}`;
  return (
    <p className="pol__sub">
      Picked items became phase {round.polishPhase}. <a className="pol__link" href={href}>Open its evidence</a>
    </p>
  );
}

/** One ranked row: the whole row is a toggle; open, its thumbnails give way to the full-size detail (design screen 2).
 * A picked row carries the 3px --primary rule, a --primary rank and a filled check (design screen 3). */
function SuggestionRow({
  suggestion,
  picked,
  open,
  onToggle,
  url,
  manifest,
}: {
  suggestion: PolishSuggestion;
  picked: boolean;
  open: boolean;
  onToggle: () => void;
  url: (file: string) => string;
  manifest: UiEvidenceManifest;
}) {
  return (
    <li className={`pol__item${open ? " pol__item--open" : ""}`}>
      <button type="button" className={`sug${picked ? " sug--picked" : ""}`} aria-expanded={open} onClick={onToggle}>
        <span className="sug__rank">{suggestion.rank}</span>
        {picked && <span className="sug__tick" role="img" aria-label="Picked">✓</span>}
        <span className="sug__reason">{suggestion.reason}</span>
        {!open && (
          <span className="sug__thumbs">
            {suggestion.screenshots.map((file) => (
              <img key={file} className="sug__thumb" src={url(file)} alt="" loading="lazy" />
            ))}
          </span>
        )}
        <span className="sug__caret" aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      {open && <SuggestionDetail suggestion={suggestion} manifest={manifest} url={url} />}
    </li>
  );
}

/** A screenshot's manifest cell, labelled "state · theme · width"; null when the manifest doesn't list the file. */
function cellFor(manifest: UiEvidenceManifest, file: string): UiEvidenceCell | null {
  return manifest.cells.find((c) => c.screenshot === file) ?? null;
}

/** The first screenshot's mockup image, when the manifest maps its cell to one. */
function mockupFor(
  manifest: UiEvidenceManifest,
  cells: (UiEvidenceCell | null)[]
): { screen: number; image: string } | null {
  for (const cell of cells) {
    const m = manifest.mockups.find((x) => x.screen === cell?.mockupScreen);
    if (m?.image) return { screen: m.screen, image: m.image };
  }
  return null;
}

/** The open row: 236px captures with cell labels, then "Open mockup <n>" (if mapped) and "Open full size". */
function SuggestionDetail({
  suggestion,
  manifest,
  url,
}: {
  suggestion: PolishSuggestion;
  manifest: UiEvidenceManifest;
  url: (file: string) => string;
}) {
  const files = suggestion.screenshots;
  const cells = files.map((f) => cellFor(manifest, f));
  const mockup = mockupFor(manifest, cells);
  const label = (cell: UiEvidenceCell | null, file: string): string =>
    cell ? `${cell.state} · ${cell.theme} · ${cell.width}` : file;
  return (
    <>
      <div className="pol__detail" data-sm-disclosed>
        {files.map((file, i) => (
          <div key={file} className="ev-cap">
            <div className="ev-cap__lbl"><span>{label(cells[i] ?? null, file)}</span></div>
            <Tile src={url(file)} file={file} tone="ok" alt={label(cells[i] ?? null, file)} width={cells[i]?.width ?? ""} />
          </div>
        ))}
      </div>
      {files.length > 0 && (
        <div className="pol__links" data-sm-disclosed>
          {mockup && (
            <a href={url(mockup.image)} target="_blank" rel="noreferrer">Open mockup {mockup.screen}</a>
          )}
          <a href={url(files[0]!)} target="_blank" rel="noreferrer">Open full size</a>
        </div>
      )}
    </>
  );
}
