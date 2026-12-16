const INIT_CMD = "/specmanager-growth init";
const COLUMNS = ["Ideas", "Drafted", "Approved", "Published", "Measured"];
/** Ghost card rows per column, as grey bar widths. */
const GHOST_CARDS: string[][][] = [
  [["l", "m"], ["l", "s"]],
  [["l", "m"]],
  [["l", "s"]],
  [["l", "m"]],
  [],
];

function Bar({ size }: { size: string }) {
  return <i className={`g g--${size}`} />;
}

/** Growth empty state: one line, the init command to copy, and a ghost of the strip and columns. */
export default function EmptyGrowth() {
  return (
    <section className="empty-growth">
      <div className="empty-growth__intro">
        <h2>No products yet</h2>
        <p>Growth shows who knows about each product and what to post this week.</p>
        <button
          type="button"
          className="cmd cmd--loop"
          onClick={() => void navigator.clipboard?.writeText(INIT_CMD)}
          title="copy to clipboard"
        >
          {INIT_CMD}
        </button>
        <div className="empty-growth__cap">Reads your repos and live site. No accounts needed.</div>
      </div>
      <div className="empty-growth__preview" aria-hidden="true">
        <div className="empty-growth__tiles">
          <div className="ghost-tile"><Bar size="s" /><Bar size="m" /></div>
          <div className="ghost-tile"><Bar size="s" /><Bar size="m" /></div>
          <div className="ghost-tile ghost-tile--missing"><Bar size="s" /></div>
        </div>
        <div className="empty-growth__cols">
          {COLUMNS.map((c) => (
            <div key={c} className="grid__header">{c}</div>
          ))}
          {GHOST_CARDS.map((cards, i) => (
            <div key={i} className="empty-growth__col">
              {cards.map((bars, j) => (
                <div key={j} className="ghost-card">
                  {bars.map((b, k) => <Bar key={k} size={b} />)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
