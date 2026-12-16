import { useEffect, useState } from "react";
import MarkdownEditor from "./MarkdownEditor";
import { fetchGrowthDoc, putGrowthDoc } from "./api";
import { PanelMessage, SaveBanners, SaveState, useEscClose } from "./panelParts";
import { DOC_KIND_LABEL } from "./growthLabels";
import { GrowthDocFull, ProductSummary } from "./types";

/** The path from `.claude/` on, as the footer shows it. */
function shortPath(filePath: string): string {
  const i = filePath.indexOf(".claude/");
  return i === -1 ? filePath : filePath.slice(i);
}

/** A product's note, digest or voice file (not drawn): read, edit and Save with `baseVersion`; no lifecycle. */
export default function GrowthDocPanel({
  docId,
  product,
  onClose,
}: {
  docId: string;
  product: ProductSummary | undefined;
  onClose: () => void;
}) {
  const [doc, setDoc] = useState<GrowthDocFull | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });

  const show = (d: GrowthDocFull): void => {
    setDoc(d);
    setBody(d.body);
  };

  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    setError(null);
    setSave({ kind: "idle" });
    fetchGrowthDoc(docId)
      .then((d) => !cancelled && show(d))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [docId]);

  useEscClose(onClose);

  if (error || !doc) return <PanelMessage error={error} onClose={onClose} />;

  const dirty = body !== doc.body;

  const reload = async (): Promise<void> => {
    show(await fetchGrowthDoc(doc.id));
    setSave({ kind: "idle" });
  };

  const onSave = async (): Promise<void> => {
    setSave({ kind: "saving" });
    const res = await putGrowthDoc(doc.id, body, doc.version);
    if (res.ok) {
      show(res.doc);
      setSave({ kind: "saved", at: Date.now() });
    } else if (res.status === 409) {
      const current = await fetchGrowthDoc(doc.id);
      setSave({ kind: "conflict", serverVersion: current.version });
    } else {
      setSave({ kind: "error", message: res.error });
    }
  };

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="panel" onClick={(e) => e.stopPropagation()}>
        <header className="panel__header">
          <div className="panel__header-main">
            <nav className="panel__crumb">
              {product?.title ?? doc.productId} <span className="panel__crumb-sep">›</span>{" "}
              {DOC_KIND_LABEL[doc.kind] ?? doc.kind}
            </nav>
            <div className="panel__title-row">
              <h2 className="panel__title">{doc.title}</h2>
              <span className="panel__meta">
                <span className="panel__version">v{doc.version}</span>
              </span>
            </div>
            <div className="panel__badges">
              <span className="badge">{doc.kind}</span>
              {product && <span className="badge badge--kind" title={product.title}>{product.code}</span>}
              <span className="badge badge--meta">{doc.generatedBy}</span>
            </div>
          </div>
          <div className="panel__header-actions">
            <button className="btn" disabled={!dirty || save.kind === "saving"} onClick={onSave}>
              {save.kind === "saving" ? "Saving…" : dirty ? "Save" : "Saved"}
            </button>
            <button className="panel__close" onClick={onClose} aria-label="Close">×</button>
          </div>
        </header>

        <SaveBanners
          save={save}
          version={doc.version}
          onReload={reload}
          onDismiss={() => setSave({ kind: "idle" })}
        />

        <div className="panel__body panel__body--cols-1">
          <div className="panel__editor">
            <MarkdownEditor key={doc.id} value={body} readOnly={false} onChange={setBody} />
          </div>
        </div>

        <footer className="panel__footer">
          <span>{shortPath(doc.filePath)}</span>
          <span className="panel__hint">notes have no approval</span>
        </footer>
      </aside>
    </div>
  );
}
