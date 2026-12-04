import { useState } from "react";
import { evidenceImageUrl } from "./api";
import { PolishFile, PolishRound, PolishSuggestion } from "./types";

/** The round recorded for this phase and run, if any; the section renders only for it. */
export function roundFor(polish: PolishFile | null, phase: string, run: string): PolishRound | null {
  return polish?.rounds.find((r) => r.phase === phase && r.run === run) ?? null;
}

interface PolishListProps {
  featureId: string;
  round: PolishRound;
}

/** Polish suggestions for one passing run: ranked rows with one-line reasons and their captures (design screen 1). */
export default function PolishList({ featureId, round }: PolishListProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = [...round.suggestions].sort((a, b) => a.rank - b.rank);
  const url = (file: string): string => evidenceImageUrl(featureId, round.phase, round.run, file);

  return (
    <section className="pol" aria-labelledby="pol-title">
      <div className="pol__head">
        <h3 className="pol__title" id="pol-title">Polish suggestions</h3>
        <StatusPill round={round} />
      </div>
      <SubLine round={round} />
      <ol className="pol__list">
        {rows.map((s) => (
          <SuggestionRow
            key={s.id}
            suggestion={s}
            open={openId === s.id}
            onToggle={() => setOpenId(openId === s.id ? null : s.id)}
            url={url}
          />
        ))}
      </ol>
    </section>
  );
}

/** Waiting state only for now; the picked states arrive with task-026. */
function StatusPill({ round }: { round: PolishRound }) {
  if (round.picked !== null) return null;
  return <span className="pol__pill pol__pill--wait">Waiting for your pick</span>;
}

function SubLine({ round }: { round: PolishRound }) {
  if (round.picked !== null) return null;
  return <p className="pol__sub">Pick in the build chat. The verdict stays pass.</p>;
}

/** One ranked row: the whole row is a toggle; the expanded detail arrives with task-025. */
function SuggestionRow({
  suggestion,
  open,
  onToggle,
  url,
}: {
  suggestion: PolishSuggestion;
  open: boolean;
  onToggle: () => void;
  url: (file: string) => string;
}) {
  return (
    <li className={`pol__item${open ? " pol__item--open" : ""}`}>
      <button type="button" className="sug" aria-expanded={open} onClick={onToggle}>
        <span className="sug__rank">{suggestion.rank}</span>
        <span className="sug__reason">{suggestion.reason}</span>
        <span className="sug__thumbs">
          {suggestion.screenshots.map((file) => (
            <img key={file} className="sug__thumb" src={url(file)} alt="" loading="lazy" />
          ))}
        </span>
        <span className="sug__caret" aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
    </li>
  );
}
