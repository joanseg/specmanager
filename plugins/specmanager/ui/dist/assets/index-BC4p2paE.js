import { f as useState, e as useRef, b as useEffect, a as createVNode, F as Fragment, d as useMemo, u as useCallback, c as createRoot, R as React } from "./preact-BS8xTpBQ.js";
import { E as Editor, q as rootCtx, e as defaultValueCtx, o as remarkStringifyOptionsCtx, h as editorViewOptionsCtx, t as serializerCtx, g as editorViewCtx } from "./milkdown-core-DsBn0yRa.js";
import { c as commonmark, a as createCodeBlockCommand, b as toggleLinkCommand, w as wrapInBulletListCommand, e as wrapInHeadingCommand, t as toggleEmphasisCommand, d as toggleStrongCommand } from "./milkdown-preset-commonmark-CpU54TZM.js";
import { g as gfm, i as insertTableCommand } from "./milkdown-preset-gfm-CDmNGmtb.js";
import { a as listenerCtx, l as listener } from "./milkdown-plugin-listener-Y8gP64VA.js";
import { i as $prose, r as replaceAll, l as callCommand } from "./milkdown-utils-Dn8fge8U.js";
import { P as Plugin } from "./prosemirror-state-DvBpuTqc.js";
import { D as Decoration, a as DecorationSet } from "./prosemirror-view-DUWIvuYX.js";
import "./milkdown-ctx-B6ZmVA8d.js";
import "./milkdown-exception-EEjztD1-.js";
import "./milkdown-prose-BA0s8Ct0.js";
import "./prosemirror-inputrules-DwANvdfL.js";
import "./prosemirror-transform-BUwnoLrz.js";
import "./prosemirror-model-CNXHVs9h.js";
import "./orderedmap-DFuvvHIC.js";
import "./prosemirror-tables-D3QqrMgz.js";
import "./prosemirror-keymap-bzw026ae.js";
import "./w3c-keyname-UlJ7zh8K.js";
import "./milkdown-transformer-BqQ-j1sm.js";
import "./unified-CC3fFDkr.js";
import "./bail-CqJVcVEc.js";
import "./extend-Db_RHqWv.js";
import "./is-plain-obj-Bdy7oolY.js";
import "./trough-DPWmlyi3.js";
import "./vfile-D_rwXw5K.js";
import "./vfile-message-BJ-LBCb0.js";
import "./unist-util-stringify-position-DD2_lbmV.js";
import "./remark-parse-BPG5bXNI.js";
import "./mdast-util-from-markdown-DeR2nhYn.js";
import "./micromark-util-decode-numeric-character-reference-C1IxutxG.js";
import "./micromark-util-decode-string-CbClsyLO.js";
import "./decode-named-character-reference-CMFiwAr6.js";
import "./micromark-util-normalize-identifier-CuJVDrso.js";
import "./micromark-CHyl6VQY.js";
import "./micromark-util-combine-extensions-DQmaEzeT.js";
import "./micromark-util-chunked-Ch9w3CAF.js";
import "./micromark-factory-space-DyAHBL3a.js";
import "./micromark-util-character-Cbf2nU-f.js";
import "./micromark-core-commonmark-0Rt2v0aZ.js";
import "./micromark-util-classify-character-DY4nayRd.js";
import "./micromark-util-resolve-all-DOI1xbmr.js";
import "./micromark-util-subtokenize-JCn1G9Ut.js";
import "./micromark-factory-destination-CPtcqZ07.js";
import "./micromark-factory-label-DR0D0zr8.js";
import "./micromark-factory-title-BHMIE1oL.js";
import "./micromark-factory-whitespace-DS92thik.js";
import "./micromark-util-html-tag-name-Cj_XU7mS.js";
import "./mdast-util-to-string-cbiyYImb.js";
import "./remark-stringify-BPnE7XFK.js";
import "./mdast-util-to-markdown-hSJ6DG3N.js";
import "./zwitch-BEZf1ZPW.js";
import "./longest-streak-aEh9OmVY.js";
import "./unist-util-visit-D1LqXPOY.js";
import "./unist-util-visit-parents-BnA2pxhL.js";
import "./unist-util-is-BKssR1rV.js";
import "./mdast-util-phrasing-CkjekomM.js";
import "./prosemirror-commands-D6u-7607.js";
import "./prosemirror-schema-list-akAeVyxO.js";
import "./remark-inline-links-CVIvxnZD.js";
import "./mdast-util-definitions-C_4tEepR.js";
import "./prosemirror-safari-ime-span-BSv6h3JI.js";
import "./remark-gfm-BWQYWZFJ.js";
import "./micromark-extension-gfm-B7LKWBhb.js";
import "./micromark-extension-gfm-autolink-literal-CorV23_O.js";
import "./micromark-extension-gfm-footnote-CM218xcf.js";
import "./micromark-extension-gfm-strikethrough-CuNtvj8o.js";
import "./micromark-extension-gfm-table-BRWmSx-P.js";
import "./micromark-extension-gfm-task-list-item-Cq7WxnQ8.js";
import "./mdast-util-gfm-DJ2kXwGF.js";
import "./mdast-util-gfm-autolink-literal-BNMH3eqX.js";
import "./ccount-zIlfN-Ki.js";
import "./devlop-BS6z0SoE.js";
import "./mdast-util-find-and-replace-D7hUM53S.js";
import "./escape-string-regexp-BYOcZivT.js";
import "./mdast-util-gfm-footnote-CoB8gpdB.js";
import "./mdast-util-gfm-strikethrough-CdiXKM9K.js";
import "./mdast-util-gfm-table-TH_RNemS.js";
import "./markdown-table-DILHAzfb.js";
import "./mdast-util-gfm-task-list-item-DlvDfMSL.js";
import "./lodash-es-DWsF7gLD.js";
(function polyfill() {
  const relList = document.createElement("link").relList;
  if (relList && relList.supports && relList.supports("modulepreload")) {
    return;
  }
  for (const link of document.querySelectorAll('link[rel="modulepreload"]')) {
    processPreload(link);
  }
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type !== "childList") {
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (node.tagName === "LINK" && node.rel === "modulepreload")
          processPreload(node);
      }
    }
  }).observe(document, { childList: true, subtree: true });
  function getFetchOpts(link) {
    const fetchOpts = {};
    if (link.integrity)
      fetchOpts.integrity = link.integrity;
    if (link.referrerPolicy)
      fetchOpts.referrerPolicy = link.referrerPolicy;
    if (link.crossOrigin === "use-credentials")
      fetchOpts.credentials = "include";
    else if (link.crossOrigin === "anonymous")
      fetchOpts.credentials = "omit";
    else
      fetchOpts.credentials = "same-origin";
    return fetchOpts;
  }
  function processPreload(link) {
    if (link.ep)
      return;
    link.ep = true;
    const fetchOpts = getFetchOpts(link);
    fetch(link.href, fetchOpts);
  }
})();
async function fetchBoard() {
  const res = await fetch("/api/board");
  if (!res.ok)
    throw new Error(`/api/board → ${res.status}`);
  return await res.json();
}
async function fetchDoc(id) {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}`);
  if (!res.ok)
    throw new Error(`/api/documents/${id} → ${res.status}`);
  return await res.json();
}
async function putDoc(id, body, baseVersion, title) {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, baseVersion, title })
  });
  if (res.ok)
    return { ok: true, doc: await res.json() };
  const data = await res.json().catch(() => ({}));
  return { ok: false, status: res.status, error: data.error ?? `HTTP ${res.status}` };
}
async function postDocStatus(id, status) {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}/status`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status })
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `HTTP ${res.status}`);
  }
  return await res.json();
}
async function fetchTasks(featureId) {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/tasks`);
  if (!res.ok)
    throw new Error(`/api/features/${featureId}/tasks → ${res.status}`);
  return await res.json();
}
async function createTaskApi(featureId, title) {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title })
  });
  if (!res.ok)
    throw new Error(`create task → ${res.status}`);
  return await res.json();
}
async function patchTask(featureId, taskId, patch) {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/tasks/${encodeURIComponent(taskId)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch)
  });
  if (!res.ok)
    throw new Error(`patch task → ${res.status}`);
  return await res.json();
}
async function fetchEvidence(featureId) {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/evidence`);
  if (!res.ok)
    throw new Error(`/api/features/${featureId}/evidence → ${res.status}`);
  return await res.json();
}
async function fetchUiChecks(featureId) {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/ui-checks`);
  if (!res.ok)
    throw new Error(`/api/features/${featureId}/ui-checks → ${res.status}`);
  return await res.json();
}
async function fetchPolish(featureId) {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/polish`);
  if (!res.ok)
    throw new Error(`/api/features/${featureId}/polish → ${res.status}`);
  return await res.json();
}
function evidenceImageUrl(featureId, phase, run, file) {
  const e = encodeURIComponent;
  return `/api/features/${e(featureId)}/evidence/${e(phase)}/${e(run)}/${e(file)}`;
}
async function fetchGate(featureId, stage) {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/gate?stage=${stage}`);
  if (!res.ok)
    throw new Error(`gate check → ${res.status}`);
  return await res.json();
}
async function errorOf(res) {
  const data = await res.json().catch(() => ({}));
  return data.error ?? `HTTP ${res.status}`;
}
async function fetchStudies(studyId) {
  const qs = studyId ? `?studyId=${encodeURIComponent(studyId)}` : "";
  const res = await fetch(`/api/studies${qs}`);
  if (!res.ok)
    throw new Error(`/api/studies → ${res.status}`);
  return await res.json();
}
async function createStudyApi(title, idea) {
  const res = await fetch("/api/studies", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title, idea })
  });
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
async function fetchResearchDoc(id) {
  const res = await fetch(`/api/research/${encodeURIComponent(id)}`);
  if (!res.ok)
    throw new Error(`/api/research/${id} → ${res.status}`);
  return await res.json();
}
async function putResearchDoc(id, body, baseVersion, title) {
  const res = await fetch(`/api/research/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, baseVersion, title })
  });
  if (res.ok)
    return { ok: true, doc: await res.json() };
  return { ok: false, status: res.status, error: await errorOf(res) };
}
async function postHandoff(studyId, itemIds) {
  const res = await fetch(`/api/studies/${encodeURIComponent(studyId)}/handoff`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ itemIds })
  });
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
function openWebSocket(onEvent) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.addEventListener("message", (msg) => {
    try {
      onEvent(JSON.parse(msg.data));
    } catch {
    }
  });
  return () => ws.close();
}
const NARROW_PX = 340;
const SECONDARY = [
  { action: "bulletList", title: "Bullet list", glyph: "☰" },
  { action: "link", title: "Link", glyph: "🔗" },
  { action: "table", title: "Table", glyph: "▦" },
  { action: "codeBlock", title: "Code block", glyph: createVNode("span", { className: "mono", children: "</>" }) }
];
function MarkdownToolbar({ onAction, disabled, active }) {
  const [headingOpen, setHeadingOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const headingRef = useRef(null);
  const overflowRef = useRef(null);
  const barRef = useRef(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el)
      return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry)
        setNarrow(entry.contentRect.width < NARROW_PX);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!headingOpen && !overflowOpen)
      return;
    const onDown = (e) => {
      var _a, _b;
      const t = e.target;
      if (!((_a = headingRef.current) == null ? void 0 : _a.contains(t)))
        setHeadingOpen(false);
      if (!((_b = overflowRef.current) == null ? void 0 : _b.contains(t)))
        setOverflowOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [headingOpen, overflowOpen]);
  const isActive = (a) => (active == null ? void 0 : active.has(a)) ?? false;
  const btn = (action, title, label) => createVNode("button", {
    type: "button",
    className: `tb-btn${isActive(action) ? " tb-btn--active" : ""}`,
    title,
    "aria-label": title,
    "aria-pressed": isActive(action),
    disabled,
    onMouseDown: (e) => e.preventDefault(),
    onClick: () => onAction(action),
    children: label
  });
  const pickHeading = (level) => {
    setHeadingOpen(false);
    onAction("heading", level);
  };
  return createVNode("div", { className: "md-toolbar", role: "toolbar", "aria-label": "Formatting", ref: barRef, children: [
    btn("bold", "Bold (⌘B)", createVNode("b", { children: "B" })),
    btn("italic", "Italic (⌘I)", createVNode("i", { children: "I" })),
    createVNode("div", { className: "tb-pop-wrap", ref: headingRef, children: [
      createVNode("button", {
        type: "button",
        className: `tb-btn${isActive("heading") ? " tb-btn--active" : ""}`,
        title: "Heading",
        "aria-label": "Heading",
        "aria-haspopup": "menu",
        "aria-expanded": headingOpen,
        disabled,
        onMouseDown: (e) => e.preventDefault(),
        onClick: () => setHeadingOpen((o) => !o),
        children: [
          createVNode("span", { children: "H" }),
          createVNode("span", { className: "caret", children: "▾" })
        ]
      }),
      headingOpen && createVNode("div", { className: "tb-menu", role: "menu", "aria-label": "Heading level", children: [1, 2, 3].map((level) => createVNode("button", {
        type: "button",
        role: "menuitem",
        className: "tb-menu__item",
        onMouseDown: (e) => e.preventDefault(),
        onClick: () => pickHeading(level),
        children: [
          "Heading ",
          level
        ]
      }, level)) })
    ] }),
    createVNode("span", { className: "tb-sep" }),
    narrow ? createVNode("div", { className: "tb-pop-wrap", ref: overflowRef, children: [
      createVNode("button", {
        type: "button",
        className: "tb-btn",
        title: "More formatting",
        "aria-label": "More formatting",
        "aria-haspopup": "menu",
        "aria-expanded": overflowOpen,
        disabled,
        onMouseDown: (e) => e.preventDefault(),
        onClick: () => setOverflowOpen((o) => !o),
        children: "⋯"
      }),
      overflowOpen && createVNode("div", { className: "tb-menu", role: "menu", "aria-label": "More formatting", children: SECONDARY.map(({ action, title, glyph }) => createVNode("button", {
        type: "button",
        role: "menuitem",
        className: `tb-menu__item${isActive(action) ? " tb-menu__item--active" : ""}`,
        "aria-pressed": isActive(action),
        onMouseDown: (e) => e.preventDefault(),
        onClick: () => {
          setOverflowOpen(false);
          onAction(action);
        },
        children: [
          createVNode("span", { className: "tb-menu__glyph", children: glyph }),
          " ",
          title
        ]
      }, action)) })
    ] }) : SECONDARY.map(({ action, title, glyph }) => createVNode("span", { children: btn(action, title, glyph) }, action))
  ] });
}
function activeActions(state) {
  const active = /* @__PURE__ */ new Set();
  const { schema, selection } = state;
  const { $from, from, to, empty } = selection;
  const markOn = (name) => {
    const type = schema.marks[name];
    if (!type)
      return false;
    if (empty)
      return !!type.isInSet(state.storedMarks ?? $from.marks());
    return state.doc.rangeHasMark(from, to, type);
  };
  if (markOn("strong"))
    active.add("bold");
  if (markOn("emphasis"))
    active.add("italic");
  if (markOn("link"))
    active.add("link");
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name;
    if (name === "heading")
      active.add("heading");
    if (name === "bullet_list")
      active.add("bulletList");
    if (name === "code_block")
      active.add("codeBlock");
    if (name === "table")
      active.add("table");
  }
  return active;
}
const missingCells = $prose(() => new Plugin({
  props: {
    decorations: (state) => {
      const decos = [];
      state.doc.descendants((node, pos) => {
        if (node.type.name === "table_cell" && node.textContent.trim() === "missing") {
          decos.push(Decoration.node(pos, pos + node.nodeSize, { class: "miss" }));
        }
      });
      return DecorationSet.create(state.doc, decos);
    }
  }
}));
function runAction(editor, action, payload) {
  editor.action((ctx) => {
    switch (action) {
      case "bold":
        callCommand(toggleStrongCommand.key)(ctx);
        break;
      case "italic":
        callCommand(toggleEmphasisCommand.key)(ctx);
        break;
      case "heading":
        callCommand(wrapInHeadingCommand.key, payload ?? 1)(ctx);
        break;
      case "bulletList":
        callCommand(wrapInBulletListCommand.key)(ctx);
        break;
      case "link": {
        const href = payload ?? "";
        callCommand(toggleLinkCommand.key, { href })(ctx);
        break;
      }
      case "table":
        callCommand(insertTableCommand.key, { row: 3, col: 3 })(ctx);
        break;
      case "codeBlock":
        callCommand(createCodeBlockCommand.key)(ctx);
        break;
    }
  });
}
function MarkdownEditor({ value, readOnly, markMissing, onChange }) {
  const hostRef = useRef(null);
  const editorRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const settingExternal = useRef(false);
  const lastMarkdown = useRef(value);
  const [active, setActive] = useState(/* @__PURE__ */ new Set());
  const setActiveRef = useRef(setActive);
  setActiveRef.current = setActive;
  useEffect(() => {
    if (!hostRef.current)
      return;
    const host = hostRef.current;
    let editor = null;
    let destroyed = false;
    const maker = Editor.make().config((ctx) => {
      ctx.set(rootCtx, host);
      ctx.set(defaultValueCtx, value);
      ctx.set(remarkStringifyOptionsCtx, {
        bullet: "-",
        fences: true,
        listItemIndent: "one",
        rule: "-",
        ruleSpaces: false,
        emphasis: "_",
        strong: "*",
        incrementListMarker: false
      });
      ctx.update(editorViewOptionsCtx, (prev) => ({
        ...prev,
        editable: () => !readOnlyRef.current,
        attributes: { class: "prose markdown" }
      }));
      ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => {
        if (settingExternal.current)
          return;
        lastMarkdown.current = markdown;
        onChangeRef.current(markdown);
      });
    }).use(commonmark).use(gfm).use(listener).use($prose(() => new Plugin({
      view: () => ({
        update: (view) => setActiveRef.current(activeActions(view.state))
      })
    })));
    if (markMissing)
      maker.use(missingCells);
    maker.create().then((made) => {
      if (destroyed) {
        made.destroy();
        return;
      }
      editor = made;
      editorRef.current = made;
    });
    return () => {
      destroyed = true;
      editor == null ? void 0 : editor.destroy();
      editorRef.current = null;
    };
  }, []);
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor)
      return;
    if (value === lastMarkdown.current)
      return;
    editor.action((ctx) => {
      const serializer = ctx.get(serializerCtx);
      const view = ctx.get(editorViewCtx);
      if (serializer(view.state.doc) === value)
        return;
      settingExternal.current = true;
      try {
        replaceAll(value)(ctx);
        lastMarkdown.current = value;
      } finally {
        settingExternal.current = false;
      }
    });
  }, [value]);
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor)
      return;
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      view.dispatch(view.state.tr);
    });
  }, [readOnly]);
  const onAction = (action, payload) => {
    const editor = editorRef.current;
    if (!editor || readOnly)
      return;
    if (action === "link" && payload === void 0) {
      const href = window.prompt("Link URL");
      if (href === null)
        return;
      runAction(editor, action, href);
      return;
    }
    runAction(editor, action, payload);
  };
  return createVNode("div", { className: "md-editor", children: [
    readOnly ? createVNode("div", { className: "ro-hint", children: [
      createVNode("span", { className: "dot" }),
      " Approved — read-only. Choose ",
      createVNode("b", { children: "Edit" }),
      " to reopen as a draft and format."
    ] }) : createVNode(MarkdownToolbar, {
      onAction,
      disabled: readOnly,
      active
    }),
    createVNode("div", { ref: hostRef, className: `md-surface${readOnly ? " md-surface--ro" : ""}` })
  ] });
}
const PREVIEW_STYLE = `<style>
  html, body { margin: 0; }
  html { scrollbar-width: thin; scrollbar-color: #464554 transparent; }
  ::-webkit-scrollbar { width: 10px; height: 10px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #464554; border-radius: 999px; border: 2px solid #0e0e10; }
  ::-webkit-scrollbar-thumb:hover { background: #908fa0; }
</style>`;
function HtmlPreview({ title, body }) {
  return createVNode("iframe", {
    className: "panel__preview panel__preview--iframe",
    title,
    sandbox: "allow-same-origin",
    srcDoc: PREVIEW_STYLE + body
  });
}
function SaveBanners({ save, version, onReload, onDismiss }) {
  if (save.kind === "conflict") {
    return createVNode("div", { className: "banner banner--warn", children: [
      "File changed on disk (now v",
      save.serverVersion,
      "). Your edits weren't saved.",
      createVNode("button", { className: "link", onClick: onReload, children: "Reload from disk" }),
      " to merge by hand."
    ] });
  }
  if (save.kind === "error") {
    return createVNode("div", { className: "banner banner--error", children: [
      save.message,
      createVNode("button", { className: "link", onClick: onDismiss, children: "dismiss" })
    ] });
  }
  if (save.kind === "saved") {
    return createVNode("div", { className: "banner banner--ok", children: [
      "Saved · now v",
      version
    ] });
  }
  return null;
}
function PanelMessage({ error, onClose }) {
  return createVNode("div", { className: "panel-backdrop", onClick: onClose, children: createVNode("aside", { className: "panel", onClick: (e) => e.stopPropagation(), children: error ? createVNode(Fragment, { children: [
    createVNode("header", { className: "panel__header", children: [
      createVNode("button", { className: "panel__close", onClick: onClose, children: "×" }),
      createVNode("h2", { children: "Could not load document" })
    ] }),
    createVNode("p", { className: "panel__error", children: error })
  ] }) : createVNode("p", { style: { padding: "2rem", color: "var(--text-dim)" }, children: "Loading…" }) }) });
}
function useEscClose(onClose) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape")
        onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}
const STEPS = ["market", "docs", "plan", "marketing", "case", "findings", "strategy", "handoff"];
const LOOP_STEPS = /* @__PURE__ */ new Set(["market", "docs", "plan", "marketing", "case"]);
const LOOP_CMD = '/specmanager-research-loop "<idea>"';
const CLI_CMD = '/specmanager-research "<idea>" new';
function slugify(input) {
  return input.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "feature";
}
function copy$1(text) {
  var _a;
  void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(text));
}
function StartStudyForm() {
  const [title, setTitle] = useState("");
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const slug = slugify(title);
  const ready = title.trim() !== "" && idea.trim() !== "";
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createStudyApi(title.trim(), idea.trim());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return createVNode("form", { className: "empty-research__form", onSubmit: submit, children: [
    createVNode("h3", { children: "Or start one here" }),
    createVNode("div", { className: "field", children: [
      createVNode("label", { htmlFor: "study-title", children: "Study name" }),
      createVNode("input", { id: "study-title", className: "input", value: title, onInput: (e) => setTitle(e.currentTarget.value) }),
      createVNode("div", { className: "hint", children: [
        "slug: ",
        title.trim() ? slug : "…"
      ] })
    ] }),
    createVNode("div", { className: "field", children: [
      createVNode("label", { htmlFor: "study-idea", children: "Idea or market" }),
      createVNode("textarea", {
        id: "study-idea",
        className: "input input--area",
        value: idea,
        onInput: (e) => setIdea(e.currentTarget.value)
      }),
      createVNode("div", { className: "hint", children: "one line · the loop's opening questions turn this into the brief" })
    ] }),
    createVNode("div", { className: "empty-research__actions", children: [
      createVNode("button", { type: "submit", className: "btn btn--primary", disabled: !ready || busy, children: "Start study" }),
      createVNode("span", { children: [
        "then run ",
        createVNode("span", { className: "mono", children: [
          "/specmanager-research-loop ",
          title.trim() ? slug : "<slug>"
        ] })
      ] })
    ] }),
    error && createVNode("div", { className: "empty-research__error", role: "alert", children: error })
  ] });
}
function EmptyResearch() {
  return createVNode("section", { className: "empty-research", children: [
    createVNode("div", { className: "empty-research__intro", children: [
      createVNode("h2", { children: "No studies yet" }),
      createVNode("p", { children: "A study takes one product idea or market from desk research to an ordered build list. Claude drafts each doc in your session. You run the interviews and drop the notes in. Each study is independent, so you can run several at once." }),
      createVNode("ol", { className: "steps", children: STEPS.map((s) => createVNode("li", { className: LOOP_STEPS.has(s) ? "loop" : void 0, children: [
        createVNode("i", {}),
        s
      ] }, s)) }),
      createVNode("div", { className: "steps-bracket", children: createVNode("span", { children: "covered by /specmanager-research-loop · brief first" }) }),
      createVNode("div", { className: "start-block", children: [
        createVNode("div", { className: "start-block__lead", children: "Run everything before the interviews in one go:" }),
        createVNode("button", { type: "button", className: "cmd cmd--loop", onClick: () => copy$1(LOOP_CMD), title: "copy to clipboard", children: LOOP_CMD }),
        createVNode("div", { className: "start-block__caption", children: [
          createVNode("b", { children: "asks first" }),
          " · brief → market → docs → plan → marketing → case · ",
          createVNode("b", { children: "one review" }),
          " · ",
          createVNode("b", { children: "asks again" }),
          " · approves nothing"
        ] }),
        createVNode("div", { className: "start-block__lead", children: "Or one step at a time:" }),
        createVNode("button", { type: "button", className: "cmd cmd--dim", onClick: () => copy$1(CLI_CMD), title: "copy to clipboard", children: CLI_CMD })
      ] })
    ] }),
    createVNode(StartStudyForm, {})
  ] });
}
const COLUMNS = [
  { kind: "market", label: "Market research" },
  { kind: "doc", label: "Docs" },
  { kind: "user-research", label: "User research" },
  { kind: "marketing", label: "Marketing plan" },
  { kind: "case", label: "P&L case" },
  { kind: "strategy", label: "Strategy" }
];
function kindLabel(kind) {
  var _a;
  if (kind === "brief")
    return "Brief";
  return ((_a = COLUMNS.find((c) => c.kind === kind)) == null ? void 0 : _a.label) ?? kind;
}
const DOC_TYPE_LABELS = {
  wireframes: "Wireframes",
  "client-presentation": "Client presentation",
  "partner-presentation": "Partner presentation",
  "investor-deck": "Investor deck",
  "one-pager": "One-pager"
};
function isPresetDocType(docType) {
  return docType === void 0 || docType in DOC_TYPE_LABELS;
}
function docTypeLabel(docType) {
  if (docType === void 0)
    return "Wireframes";
  return DOC_TYPE_LABELS[docType] ?? docType;
}
const STEP_ARGS = {
  doc: "docs",
  "user-research": "plan"
};
function stepArg(step) {
  return STEP_ARGS[step] ?? step;
}
function stepCommand(slug, step) {
  return `/specmanager-research ${slug} ${stepArg(step)}`;
}
function copy(text) {
  return (e) => {
    var _a;
    e.stopPropagation();
    void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(text));
  };
}
function kindStep(kind) {
  return kind === "doc" ? "docs" : kind;
}
function stepOf(study, step) {
  return study.steps.find((s) => s.step === step);
}
function plural$3(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
function railSummary(study) {
  if (study.newNotes.length > 0)
    return plural$3(study.newNotes.length, "new note", "new notes");
  if (study.steps.some((s) => s.state === "flag"))
    return "outdated";
  const done = study.steps.filter((s) => s.state === "done").length;
  return `${done} / ${study.steps.length}`;
}
function BriefChip({ study, onOpen }) {
  const brief = study.docs.find((d) => d.kind === "brief");
  if (brief) {
    return createVNode("button", { type: "button", className: "chip-brief", onClick: () => onOpen == null ? void 0 : onOpen(brief.id), title: `open ${brief.id}`, children: [
      createVNode("span", { className: "page" }),
      "Brief ",
      createVNode("span", { className: "meta", children: [
        "v",
        brief.version
      ] })
    ] });
  }
  const cmd = stepCommand(study.slug, "brief");
  return createVNode("button", { type: "button", className: "chip-brief chip-brief--missing", onClick: copy(cmd), title: `copy ${cmd}`, children: [
    createVNode("span", { className: "page" }),
    "no brief · ",
    createVNode("span", { className: "meta", children: "… brief" })
  ] });
}
function StudyLabel({ study, onOpen }) {
  const next = study.nextStep;
  return createVNode("div", { className: "row__label", children: [
    createVNode("strong", { children: study.title }),
    createVNode("small", { children: study.slug }),
    createVNode("span", { className: "study__idea", title: study.idea, children: study.idea }),
    createVNode(BriefChip, { study, onOpen }),
    createVNode("div", { className: "study-rail", title: study.steps.map((s) => stepArg(s.step)).join(" · "), children: study.steps.map((s) => createVNode("i", {
      className: s.state === "done" || s.state === "next" || s.state === "flag" ? s.state : "",
      title: `${stepArg(s.step)}: ${s.state}${s.reason ? ` (${s.reason})` : ""}`
    }, s.step)) }),
    createVNode("div", { className: "study-rail__caption", children: [
      createVNode("span", { children: next ? createVNode(Fragment, { children: [
        "next ",
        createVNode("b", { children: stepArg(next) })
      ] }) : "complete" }),
      createVNode("span", { children: railSummary(study) })
    ] }),
    next && createVNode("button", {
      type: "button",
      className: "study__next",
      onClick: copy(stepCommand(study.slug, next)),
      title: "copy to clipboard",
      children: [
        "▶ ",
        stepCommand(study.slug, next)
      ]
    })
  ] });
}
function DocCell({ doc, study, onOpen }) {
  var _a;
  const outdated = doc.outdated.length > 0;
  const isUserResearch = doc.kind === "user-research";
  const notes = isUserResearch ? study.newNotes.length : 0;
  const findingsState = (_a = stepOf(study, "findings")) == null ? void 0 : _a.state;
  const noFindings = isUserResearch && notes === 0 && findingsState !== "done" && findingsState !== "flag";
  return createVNode("button", {
    type: "button",
    className: `card card--button${outdated ? " card--stale" : ""}`,
    onClick: () => onOpen == null ? void 0 : onOpen(doc.id),
    title: outdated ? `${doc.id} · behind ${doc.outdated.join(", ")}` : doc.id,
    children: [
      createVNode("span", { className: "card__title", children: doc.title }),
      createVNode("span", { className: "card__badges", children: [
        notes > 0 && createVNode("span", { className: "badge badge--notes", children: [
          "● ",
          plural$3(notes, "new note", "new notes")
        ] }),
        noFindings && createVNode("span", { className: "badge", children: "0 findings" }),
        outdated && createVNode("span", { className: "badge badge--outdated", children: "⚠ outdated" }),
        createVNode("span", { className: "badge badge--meta", children: [
          "v",
          doc.version
        ] })
      ] })
    ]
  });
}
function DocTypeHead({ doc }) {
  const label = docTypeLabel(doc.docType);
  const custom = !isPresetDocType(doc.docType);
  return createVNode("span", { className: "doc-card__head", children: [
    createVNode("span", { className: `doc-card__type${custom ? " doc-card__type--custom" : ""}`, title: label, children: [
      custom && createVNode("i", { children: "custom" }),
      label
    ] }),
    createVNode("span", { className: "badge badge--meta", children: [
      "v",
      doc.version
    ] })
  ] });
}
function DocCard({ doc, onOpen }) {
  const outdated = doc.outdated.length > 0;
  return createVNode("button", {
    type: "button",
    className: `card card--button doc-card${outdated ? " card--stale" : ""}`,
    onClick: () => onOpen == null ? void 0 : onOpen(doc.id),
    title: outdated ? `${doc.id} · behind ${doc.outdated.join(", ")}` : doc.id,
    children: [
      createVNode(DocTypeHead, { doc }),
      createVNode("span", { className: "card__title", children: doc.title }),
      outdated && createVNode("span", { className: "badge badge--outdated", children: "⚠ outdated" })
    ]
  });
}
function DocsCell({ study, onOpen }) {
  var _a;
  const docs = study.docs.filter((d) => d.kind === "doc");
  if (docs.length === 0)
    return createVNode(EmptyCell$1, { study, kind: "doc", label: "Docs" });
  const cmd = stepCommand(study.slug, "docs");
  const open = ((_a = stepOf(study, "docs")) == null ? void 0 : _a.state) !== "locked";
  return createVNode("div", { className: "doc-stack", children: [
    docs.map((d) => createVNode(DocCard, { doc: d, onOpen }, d.id)),
    open && createVNode("button", { type: "button", className: "doc-add", onClick: copy(cmd), title: `copy ${cmd}`, children: [
      createVNode("span", { children: [
        "+ add",
        createVNode("span", { className: "doc-add__more", children: " a doc" })
      ] }),
      createVNode("span", { children: "… docs" })
    ] })
  ] });
}
function LockedCell$1({ label, reason }) {
  return createVNode("div", { className: "card card--locked", children: [
    createVNode("span", { className: "card__locked-label", children: [
      label,
      " locked"
    ] }),
    reason && createVNode("span", { className: "card__locked-sub", children: reason })
  ] });
}
function EmptyCell$1({ study, kind, label }) {
  const step = kindStep(kind);
  const status = stepOf(study, step);
  if ((status == null ? void 0 : status.state) === "locked")
    return createVNode(LockedCell$1, { label, reason: status.reason });
  const cmd = stepCommand(study.slug, step);
  if ((status == null ? void 0 : status.state) === "next") {
    return createVNode("div", { className: "card card--empty card--ready", children: [
      createVNode("span", { className: "card__empty-label", children: [
        "Draft ",
        label.startsWith("P&L") ? label : label.toLowerCase()
      ] }),
      createVNode("button", { type: "button", className: "card__empty-cmd", onClick: copy(cmd), title: "copy to clipboard", children: cmd })
    ] });
  }
  return createVNode("div", { className: "card card--empty", children: [
    createVNode("span", { className: "card__empty-label", children: label }),
    createVNode("button", {
      type: "button",
      className: "card__empty-cmd card__empty-cmd--dim",
      onClick: copy(cmd),
      title: `copy ${cmd}`,
      children: [
        "… ",
        stepArg(step)
      ]
    })
  ] });
}
function openBuilder() {
  window.location.hash = "#builder";
}
function HandoffStrips({ result, study }) {
  const slugOf = (featureId) => {
    var _a;
    return ((_a = study.handoffs.find((h) => h.featureId === featureId)) == null ? void 0 : _a.slug) ?? featureId;
  };
  return createVNode(Fragment, { children: [
    result.created.length > 0 && createVNode("div", { className: "handoff__result", role: "status", children: [
      "Created ",
      plural$3(result.created.length, "Builder feature", "Builder features"),
      ".",
      " ",
      createVNode("button", { type: "button", className: "link handoff__open", onClick: openBuilder, children: "Open in Builder" })
    ] }),
    result.skipped.length > 0 && createVNode("div", { className: "handoff__result handoff__result--skip", role: "status", children: [
      result.skipped.length,
      " already handed off, skipped:",
      " ",
      createVNode("span", { className: "mono", children: result.skipped.map((s) => slugOf(s.featureId)).join(", ") })
    ] })
  ] });
}
function HandoffRow({ item, handoff, checked, onToggle, onShowFeature }) {
  if (handoff) {
    return createVNode("div", { className: "handoff-item handoff-item--handed", title: item.rationale, children: [
      createVNode("span", { className: "handoff-item__rank", children: item.rank }),
      createVNode("span", { className: "handoff-item__done", "aria-label": "handed off" }),
      createVNode("span", { className: "handoff-item__title", children: [
        createVNode("span", { children: item.title }),
        createVNode("a", {
          className: "handoff-item__feat",
          href: "#builder",
          title: handoff.featureId,
          onClick: (e) => {
            if (!onShowFeature)
              return;
            e.preventDefault();
            onShowFeature(handoff.featureId);
          },
          children: [
            "→ ",
            handoff.slug
          ]
        })
      ] })
    ] });
  }
  return createVNode("label", { className: `handoff-item${checked ? " handoff-item--checked" : ""}`, title: `${item.itemId} · ${item.rationale}`, children: [
    createVNode("span", { className: "handoff-item__rank", children: item.rank }),
    createVNode("input", { type: "checkbox", className: "handoff-item__check", checked, onChange: onToggle }),
    createVNode("span", { className: "handoff-item__title", children: item.title })
  ] });
}
function HandoffCell({ study, onShowFeature }) {
  var _a;
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const strategy = study.docs.find((d) => d.kind === "strategy");
  const status = stepOf(study, "handoff");
  if (strategy && study.buildList.length === 0) {
    return createVNode("div", { className: "card card--locked card--no-items", children: [
      createVNode("span", { className: "card__locked-label", children: "No build items" }),
      createVNode("span", { className: "card__locked-sub", children: [
        "strategy has no ordered list under ",
        createVNode("span", { className: "mono", children: "## What to build" })
      ] })
    ] });
  }
  if (!strategy || (status == null ? void 0 : status.state) === "locked")
    return createVNode(LockedCell$1, { label: "Handoff", reason: status == null ? void 0 : status.reason });
  const toggle = (itemId) => setSelected((cur) => cur.includes(itemId) ? cur.filter((id) => id !== itemId) : [...cur, itemId]);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await postHandoff(study.id, selected));
      setSelected([]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const nextSlug = (_a = result == null ? void 0 : result.created[0]) == null ? void 0 : _a.slug;
  const n = selected.length;
  return createVNode("div", { className: "card card--build card--handoff", children: [
    createVNode("div", { className: "handoff__head", children: [
      createVNode("span", { children: "Build list" }),
      createVNode("span", { children: [
        "strategy v",
        strategy.version
      ] })
    ] }),
    result && createVNode(HandoffStrips, { result, study }),
    error && createVNode("div", { className: "handoff__result handoff__result--error", role: "alert", children: error }),
    study.buildList.map((item) => createVNode(HandoffRow, {
      item,
      handoff: study.handoffs.find((h) => h.itemId === item.itemId),
      checked: selected.includes(item.itemId),
      onToggle: () => toggle(item.itemId),
      onShowFeature
    }, item.itemId)),
    createVNode("div", { className: "handoff__actions", children: [
      n === 0 && nextSlug ? createVNode("button", {
        type: "button",
        className: "handoff__next",
        onClick: copy(`/specmanager-prd ${nextSlug}`),
        title: "copy to clipboard",
        children: [
          "next: /specmanager-prd ",
          nextSlug
        ]
      }) : createVNode("small", { children: [
        n,
        " selected"
      ] }),
      createVNode("button", { type: "button", className: "btn btn--sm btn--primary", disabled: n === 0 || busy, onClick: create, children: n === 0 ? "Create" : `Create ${plural$3(n, "feature", "features")}` })
    ] })
  ] });
}
function ResearchBoard({ studies, onOpenDoc, onShowFeature }) {
  if (studies.length === 0)
    return createVNode(EmptyResearch, {});
  return createVNode("section", { className: "grid grid--research", children: [
    createVNode("div", { className: "grid__corner", children: "Study" }),
    COLUMNS.map((c) => createVNode("div", { className: `grid__header${c.kind === "doc" ? " grid__header--docs" : ""}`, children: c.label }, c.kind)),
    createVNode("div", { className: "grid__header grid__header--build", children: "Handoff" }),
    studies.map((study) => createVNode("div", { className: "row", style: { display: "contents" }, children: [
      createVNode(StudyLabel, { study, onOpen: onOpenDoc }),
      COLUMNS.map((c) => {
        if (c.kind === "doc") {
          return createVNode("div", { className: "row__cell row__cell--docs", children: createVNode(DocsCell, { study, onOpen: onOpenDoc }) }, c.kind);
        }
        const doc = study.docs.find((d) => d.kind === c.kind);
        return createVNode("div", { className: "row__cell", children: doc ? createVNode(DocCell, { doc, study, onOpen: onOpenDoc }) : createVNode(EmptyCell$1, { study, kind: c.kind, label: c.label }) }, c.kind);
      }),
      createVNode("div", { className: "row__cell row__cell--build", children: createVNode(HandoffCell, { study, onShowFeature }) })
    ] }, study.id))
  ] });
}
function docLabels(doc) {
  if (doc.kind !== "doc") {
    const label2 = kindLabel(doc.kind);
    return { crumb: label2, meta: label2, docType: null };
  }
  const label = docTypeLabel(doc.docType);
  if (isPresetDocType(doc.docType)) {
    return { crumb: label, meta: label, docType: doc.docType ?? "wireframes" };
  }
  return { crumb: label.charAt(0).toUpperCase() + label.slice(1), meta: "Custom", docType: label };
}
function plural$2(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
function Cmd({ text, className }) {
  return createVNode("button", {
    type: "button",
    className: `link ${className}`,
    title: "copy to clipboard",
    onClick: () => {
      var _a;
      return void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(text));
    },
    children: text
  });
}
function NewNotesBanner({ study }) {
  return createVNode("div", { className: "banner banner--warn banner--notes", children: [
    createVNode("span", { children: [
      createVNode("strong", { children: plural$2(study.newNotes.length, "new note", "new notes") }),
      " ",
      study.newNotes.length === 1 ? "is" : "are",
      " not in Findings yet:"
    ] }),
    createVNode("span", { className: "banner__files", children: study.newNotes.join(" · ") }),
    createVNode(Cmd, { text: stepCommand(study.slug, "findings"), className: "banner__cmd" }),
    createVNode("span", { className: "banner__note", children: "They stay unmasked until findings runs, so don't commit them yet." })
  ] });
}
function OutdatedBlock({ doc, study, onJumpTo }) {
  const isStrategy = doc.kind === "strategy";
  return createVNode("section", { className: "panel__stale", children: [
    createVNode("strong", { children: [
      "This ",
      isStrategy ? "strategy" : "doc",
      " is behind its sources."
    ] }),
    " ",
    isStrategy ? "Re-run synthesis" : "Re-run this step",
    " to fold in what changed:",
    " ",
    createVNode(Cmd, { text: stepCommand(study.slug, kindStep(doc.kind)), className: "stale-cmd" }),
    createVNode("ul", { className: "stale-list", children: doc.dependsOn.map((depId) => {
      var _a;
      const based = doc.basedOn[depId];
      const current = (_a = study.docs.find((d) => d.id === depId)) == null ? void 0 : _a.version;
      const drift = current !== void 0 && current > (based ?? 0);
      return createVNode("li", { className: drift ? "stale-list__item stale-list__item--drift" : "stale-list__item", children: [
        createVNode("button", { className: "link", onClick: () => onJumpTo(depId), children: depId }),
        based !== void 0 && createVNode("span", { children: [
          " · based on v",
          based
        ] }),
        current !== void 0 && createVNode("span", { children: [
          " · now v",
          current
        ] }),
        drift && createVNode("span", { className: "drift-tag", children: " drift" })
      ] }, depId);
    }) })
  ] });
}
function ResearchDocPanel({ docId, onClose, onJumpTo }) {
  var _a, _b;
  const [doc, setDoc] = useState(null);
  const [study, setStudy] = useState(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState(null);
  const [save, setSave] = useState({ kind: "idle" });
  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    setError(null);
    setSave({ kind: "idle" });
    fetchResearchDoc(docId).then(async (d) => {
      const [s] = await fetchStudies(d.studyId);
      if (cancelled)
        return;
      setDoc(d);
      setBody(d.body);
      setStudy(s ?? null);
    }).catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [docId]);
  useEscClose(onClose);
  const dirty = useMemo(() => doc !== null && body !== doc.body, [doc, body]);
  const isHtml = (doc == null ? void 0 : doc.kind) === "doc";
  const reload = async () => {
    const d = await fetchResearchDoc(docId);
    setDoc(d);
    setBody(d.body);
    setSave({ kind: "idle" });
  };
  const onSave = async () => {
    if (!doc || isHtml)
      return;
    setSave({ kind: "saving" });
    const res = await putResearchDoc(doc.id, body, doc.version);
    if (res.ok) {
      setDoc(res.doc);
      setBody(res.doc.body);
      setSave({ kind: "saved", at: Date.now() });
    } else if (res.status === 409) {
      const current = await fetchResearchDoc(doc.id);
      setSave({ kind: "conflict", serverVersion: current.version });
    } else {
      setSave({ kind: "error", message: res.error });
    }
  };
  if (error || !doc)
    return createVNode(PanelMessage, { error, onClose });
  const labels = docLabels(doc);
  const outdated = ((_a = study == null ? void 0 : study.docs.find((d) => d.id === doc.id)) == null ? void 0 : _a.outdated) ?? [];
  const newNotes = doc.kind === "user-research" ? (study == null ? void 0 : study.newNotes) ?? [] : [];
  return createVNode("div", { className: "panel-backdrop", onClick: onClose, children: createVNode("aside", { className: "panel", onClick: (e) => e.stopPropagation(), children: [
    createVNode("header", { className: "panel__header", children: [
      createVNode("div", { className: "panel__header-main", children: [
        createVNode("nav", { className: "panel__crumb", children: [
          (study == null ? void 0 : study.title) ?? doc.studyId,
          " ",
          createVNode("span", { className: "panel__crumb-sep", children: "›" }),
          " ",
          labels.crumb
        ] }),
        createVNode("div", { className: "panel__title-row", children: [
          createVNode("h2", { className: "panel__title", children: doc.title }),
          createVNode("span", { className: "panel__meta", children: [
            labels.meta,
            " · ",
            createVNode("span", { className: "panel__version", children: [
              "v",
              doc.version
            ] })
          ] })
        ] }),
        createVNode("div", { className: "panel__badges", children: [
          createVNode("span", { className: "badge badge--interview", children: "research" }),
          labels.docType && createVNode("span", { className: `badge badge--doctype${labels.meta === "Custom" ? " badge--doctype-custom" : ""}`, children: labels.docType }),
          isHtml && createVNode("span", { className: "badge badge--kind", children: "html" }),
          outdated.length > 0 && createVNode("span", { className: "badge badge--outdated", children: "⚠ outdated" }),
          newNotes.length > 0 && createVNode("span", { className: "badge badge--notes", children: [
            "● ",
            plural$2(newNotes.length, "new note", "new notes")
          ] }),
          createVNode("span", { className: "badge badge--meta", title: doc.id, children: doc.id }),
          createVNode("span", { className: "badge badge--meta", children: doc.generatedBy }),
          doc.kind === "user-research" && createVNode("span", { className: "badge badge--meta", children: [
            plural$2(((_b = doc.findings) == null ? void 0 : _b.length) ?? 0, "note", "notes"),
            " ingested"
          ] }),
          doc.kind === "strategy" && study && study.handedOff.length > 0 && createVNode("span", { className: "badge badge--meta", children: [
            plural$2(study.handedOff.length, "feature", "features"),
            " handed off"
          ] })
        ] })
      ] }),
      createVNode("div", { className: "panel__header-actions", children: [
        isHtml ? createVNode("button", { className: "btn btn--readonly", disabled: true, children: "Read-only" }) : createVNode("button", { className: "btn", disabled: !dirty || save.kind === "saving", onClick: onSave, children: save.kind === "saving" ? "Saving…" : dirty ? "Save" : "Saved" }),
        createVNode("button", { className: "panel__close", onClick: onClose, children: "×" })
      ] })
    ] }),
    study && newNotes.length > 0 && createVNode(NewNotesBanner, { study }),
    study && outdated.length > 0 && createVNode(OutdatedBlock, { doc, study, onJumpTo }),
    createVNode(SaveBanners, {
      save,
      version: doc.version,
      onReload: reload,
      onDismiss: () => setSave({ kind: "idle" })
    }),
    createVNode("div", { className: "panel__body panel__body--cols-1", children: isHtml ? createVNode(HtmlPreview, { title: `${labels.crumb} preview`, body }) : createVNode("div", { className: "panel__editor", children: createVNode(MarkdownEditor, { value: body, readOnly: false, markMissing: true, onChange: setBody }, doc.id) }) }),
    createVNode("footer", { className: "panel__footer", children: [
      createVNode("span", { children: doc.filePath }),
      isHtml && createVNode("span", { className: "panel__hint", children: "sandboxed · scripts off" }),
      doc.kind === "brief" && createVNode("span", { className: "panel__hint", children: "saving marks docs that read the brief as outdated" })
    ] })
  ] }) });
}
function featureTitle(featureId) {
  return featureId.replace(/^feat-/, "").split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
const STAGE_LABEL$1 = {
  prd: "PRD",
  architecture: "Architecture",
  design: "Design",
  plan: "Plan",
  walkthrough: "Walkthrough"
};
function DocPanel({ source = "feature", ...props }) {
  return source === "research" ? createVNode(ResearchDocPanel, { ...props }) : createVNode(FeatureDocPanel, { ...props });
}
function FeatureDocPanel({ docId, onClose, onJumpTo }) {
  const [doc, setDoc] = useState(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState(null);
  const [save, setSave] = useState({ kind: "idle" });
  const [depVersions, setDepVersions] = useState({});
  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    setError(null);
    setSave({ kind: "idle" });
    fetchDoc(docId).then((d) => {
      if (cancelled)
        return;
      setDoc(d);
      setBody(d.body);
    }).catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [docId]);
  useEffect(() => {
    if (!doc || doc.dependsOn.length === 0)
      return;
    let cancelled = false;
    Promise.all(doc.dependsOn.map((id) => fetchDoc(id).then((d) => [id, d.version], () => [id, -1]))).then((pairs) => {
      if (cancelled)
        return;
      setDepVersions(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [doc == null ? void 0 : doc.id, doc == null ? void 0 : doc.dependsOn.join(",")]);
  useEscClose(onClose);
  const dirty = useMemo(() => doc !== null && body !== doc.body, [doc, body]);
  const isInterview = (doc == null ? void 0 : doc.kind) === "interview";
  const readOnly = (doc == null ? void 0 : doc.status) === "approved" && !isInterview;
  const isDesign = (doc == null ? void 0 : doc.stage) === "design";
  const reload = async () => {
    const d = await fetchDoc(docId);
    setDoc(d);
    setBody(d.body);
    setSave({ kind: "idle" });
  };
  const onSave = async () => {
    if (!doc || readOnly)
      return;
    setSave({ kind: "saving" });
    const res = await putDoc(doc.id, body, doc.version);
    if (res.ok) {
      setDoc(res.doc);
      setBody(res.doc.body);
      setSave({ kind: "saved", at: Date.now() });
    } else if (res.status === 409) {
      const current = await fetchDoc(doc.id);
      setSave({ kind: "conflict", serverVersion: current.version });
    } else {
      setSave({ kind: "error", message: res.error });
    }
  };
  const onApprove = async () => {
    if (!doc)
      return;
    try {
      const updated = await postDocStatus(doc.id, "approved");
      setDoc(updated);
      setBody(updated.body);
    } catch (e) {
      setSave({ kind: "error", message: e.message });
    }
  };
  const onReopen = async () => {
    if (!doc)
      return;
    try {
      const updated = await postDocStatus(doc.id, "draft");
      setDoc(updated);
      setBody(updated.body);
    } catch (e) {
      setSave({ kind: "error", message: e.message });
    }
  };
  const onShowGate = async () => {
    if (!doc)
      return;
    const gate = await fetchGate(doc.featureId, doc.stage);
    alert(gate.ok ? "Gate is open." : `Gate closed: ${gate.reason}`);
  };
  if (error || !doc)
    return createVNode(PanelMessage, { error, onClose });
  return createVNode("div", { className: "panel-backdrop", onClick: onClose, children: createVNode("aside", { className: "panel", onClick: (e) => e.stopPropagation(), children: [
    createVNode("header", { className: "panel__header", children: [
      createVNode("div", { className: "panel__header-main", children: [
        createVNode("nav", { className: "panel__crumb", children: [
          featureTitle(doc.featureId),
          " ",
          createVNode("span", { className: "panel__crumb-sep", children: "›" }),
          " ",
          STAGE_LABEL$1[doc.stage]
        ] }),
        createVNode("div", { className: "panel__title-row", children: [
          createVNode("h2", { className: "panel__title", children: doc.title }),
          createVNode("span", { className: "panel__meta", children: [
            STAGE_LABEL$1[doc.stage],
            " · ",
            createVNode("span", { className: "panel__version", children: [
              "v",
              doc.version
            ] })
          ] })
        ] }),
        createVNode("div", { className: "panel__badges", children: [
          isInterview ? createVNode("span", { className: "badge badge--interview", children: "interview" }) : createVNode("span", { className: `badge badge--${doc.status}`, children: doc.status }),
          doc.stale && createVNode("span", { className: "badge badge--stale", children: "⚠ stale" }),
          createVNode("span", { className: "badge badge--meta", title: doc.id, children: doc.id }),
          createVNode("span", { className: "badge badge--meta", children: doc.generatedBy })
        ] })
      ] }),
      createVNode("div", { className: "panel__header-actions", children: [
        createVNode("button", {
          className: "btn",
          disabled: !dirty || save.kind === "saving" || readOnly,
          onClick: onSave,
          children: save.kind === "saving" ? "Saving…" : dirty ? "Save" : "Saved"
        }),
        !isInterview && createVNode(Fragment, { children: [
          doc.status === "draft" ? createVNode("button", {
            className: "btn btn--primary",
            disabled: dirty,
            title: dirty ? "save your changes first" : "",
            onClick: onApprove,
            children: "Approve"
          }) : createVNode("button", {
            className: "btn",
            onClick: onReopen,
            title: "Editing an approved doc reopens it as a draft",
            children: "Edit"
          }),
          createVNode("button", { className: "btn btn--ghost", onClick: onShowGate, children: "Gate?" })
        ] }),
        createVNode("button", { className: "panel__close", onClick: onClose, children: "×" })
      ] })
    ] }),
    doc.stale && doc.dependsOn.length > 0 && createVNode("section", { className: "panel__stale", children: [
      createVNode("strong", { children: "This doc is stale." }),
      " Dependencies have changed since it was based on them.",
      createVNode("ul", { className: "stale-list", children: doc.dependsOn.map((depId) => {
        const based = doc.basedOn[depId];
        const current = depVersions[depId];
        const drift = current !== void 0 && current !== -1 && based !== void 0 && current !== based;
        return createVNode("li", { className: drift ? "stale-list__item stale-list__item--drift" : "stale-list__item", children: [
          createVNode("button", { className: "link", onClick: () => onJumpTo(depId), children: depId }),
          based !== void 0 && createVNode("span", { children: [
            " · based on v",
            based
          ] }),
          current !== void 0 && current !== -1 && createVNode("span", { children: [
            " · now v",
            current
          ] }),
          drift && createVNode("span", { className: "drift-tag", children: " drift" })
        ] }, depId);
      }) })
    ] }),
    createVNode(SaveBanners, {
      save,
      version: doc.version,
      onReload: reload,
      onDismiss: () => setSave({ kind: "idle" })
    }),
    createVNode("div", { className: "panel__body panel__body--cols-1", children: isDesign ? createVNode(HtmlPreview, { title: "design brief preview", body }) : createVNode("div", { className: "panel__editor", children: createVNode(MarkdownEditor, {
      value: body,
      readOnly: !!readOnly,
      onChange: setBody
    }, doc.id) }) }),
    createVNode("footer", { className: "panel__footer", children: createVNode("span", { children: doc.filePath }) })
  ] }) });
}
const MAX_STRIP_STATES = 8;
const cellKey = (c) => `${c.state}\0${c.theme}\0${c.width}`;
const unique = (xs) => Array.from(new Set(xs));
function matrixFor(check, m) {
  if (check == null ? void 0 : check.matrix) {
    return {
      states: check.matrix.states.map((s) => s.id),
      themes: check.matrix.themes,
      widths: check.matrix.widths,
      cells: check.cells
    };
  }
  return {
    states: unique(m.cells.map((c) => c.state)),
    themes: unique(m.cells.map((c) => c.theme)),
    widths: unique(m.cells.map((c) => c.width)),
    cells: m.cells.map(({ state, theme, width }) => ({ state, theme, width }))
  };
}
function cellsByKey(m) {
  return new Map(m.cells.map((c) => [cellKey(c), c]));
}
const isBlocking = (i) => i.kind === "mismatch" && i.severity !== "low";
function cellTone(cell) {
  if (!cell || cell.screenshot === null)
    return "u";
  if (cell.issues.some((i) => i.kind === "mismatch" && i.severity === "high"))
    return "h";
  if (cell.issues.some((i) => i.kind === "mismatch" && i.severity === "medium"))
    return "m";
  if (cell.issues.some((i) => i.kind === "spec-conflict"))
    return "x";
  return "ok";
}
function uniqueIssues(m) {
  const byKey = /* @__PURE__ */ new Map();
  for (const c of m.cells) {
    for (const issue of c.issues) {
      const k = `${issue.severity}|${issue.kind}|${issue.text}`;
      const entry = byKey.get(k) ?? { issue, cells: [] };
      entry.cells.push({ state: c.state, theme: c.theme, width: c.width });
      byKey.set(k, entry);
    }
  }
  return Array.from(byKey.values());
}
function runCounts(check, m) {
  const matrix = matrixFor(check, m);
  const byKey = cellsByKey(m);
  const captured = matrix.cells.filter((c) => {
    var _a;
    return (((_a = byKey.get(cellKey(c))) == null ? void 0 : _a.screenshot) ?? null) !== null;
  }).length;
  const issues = uniqueIssues(m).map((e) => e.issue);
  const count = (f) => issues.filter(f).length;
  return {
    total: matrix.cells.length,
    captured,
    high: count((i) => i.kind === "mismatch" && i.severity === "high"),
    medium: count((i) => i.kind === "mismatch" && i.severity === "medium"),
    low: count((i) => i.kind === "mismatch" && i.severity === "low"),
    taste: count((i) => i.kind === "taste"),
    conflicts: count((i) => i.kind === "spec-conflict")
  };
}
function fixedSince(prev, cur) {
  const now = cellsByKey(cur);
  const clean = (c) => {
    const cell = now.get(cellKey(c));
    return !!cell && cell.screenshot !== null && !cell.issues.some(isBlocking);
  };
  const fixed = uniqueIssues(prev).filter((e) => isBlocking(e.issue) && e.cells.every(clean));
  return {
    high: fixed.filter((e) => e.issue.severity === "high").length,
    medium: fixed.filter((e) => e.issue.severity === "medium").length
  };
}
function previousRun(runs, run) {
  const at = runs.findIndex((r) => r.run === run);
  return at > 0 ? runs[at - 1] : void 0;
}
const VERDICT_LABEL = { pass: "pass", fail: "fail", needs_human: "needs you" };
function VerdictChip({ verdict }) {
  return createVNode("span", { className: `verdict verdict--${verdict}`, children: VERDICT_LABEL[verdict] });
}
function CoverageStrip({ check, manifest, large = false, maxStates = MAX_STRIP_STATES }) {
  const matrix = matrixFor(check, manifest);
  const byKey = cellsByKey(manifest);
  const shown = matrix.states.slice(0, maxStates);
  const more = matrix.states.length - shown.length;
  return createVNode("span", { className: `cov${large ? " cov--lg" : ""}`, "aria-label": "coverage", children: [
    shown.map((state) => createVNode("span", { className: "cov__item", title: state, children: [
      createVNode("span", { className: "cov__col", style: { gridTemplateColumns: `repeat(${matrix.themes.length}, auto)` }, children: matrix.widths.flatMap((width) => matrix.themes.map((theme) => createVNode("i", { className: `cov__cell cov__cell--${cellTone(byKey.get(cellKey({ state, theme, width })))}` }, `${theme}/${width}`))) }),
      large && createVNode("span", { className: "cov__lbl", children: state })
    ] }, state)),
    more > 0 && createVNode("span", { className: "cov__more", children: [
      "+",
      more
    ] })
  ] });
}
const DEFAULT_PHASE$1 = "default";
const STATUS_LABEL = {
  todo: "Todo",
  in_progress: "In progress",
  done: "Done",
  blocked: "Blocked"
};
const STATUS_ORDER = ["todo", "in_progress", "done", "blocked"];
function BuildPanel({ featureId, featureTitle: featureTitle2, onClose }) {
  var _a;
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState(null);
  const [newTitle, setNewTitle] = useState("");
  const [busy, setBusy] = useState(null);
  const [uiChecks, setUiChecks] = useState([]);
  const [evidence, setEvidence] = useState([]);
  const reload = () => {
    fetchTasks(featureId).then((t) => {
      setTasks(t);
      setError(null);
    }).catch((e) => setError(e.message));
  };
  const reloadEvidence = () => {
    fetchUiChecks(featureId).then(setUiChecks).catch(() => setUiChecks([]));
    fetchEvidence(featureId).then(setEvidence).catch(() => setEvidence([]));
  };
  useEffect(() => {
    reload();
    reloadEvidence();
    let pending = 0;
    let pendingEvidence = 0;
    const close = openWebSocket((event) => {
      if (event.type === "task.updated" && event.featureId === featureId) {
        window.clearTimeout(pending);
        pending = window.setTimeout(reload, 80);
      }
      if (event.type === "file.changed" || event.type === "document.updated") {
        window.clearTimeout(pendingEvidence);
        pendingEvidence = window.setTimeout(reloadEvidence, 200);
      }
    });
    const onKey = (e) => {
      if (e.key === "Escape")
        onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(pending);
      window.clearTimeout(pendingEvidence);
      close();
      window.removeEventListener("keydown", onKey);
    };
  }, [featureId]);
  const counts = useMemo(() => {
    const c = { todo: 0, in_progress: 0, done: 0, blocked: 0 };
    for (const t of tasks ?? [])
      c[t.status]++;
    return c;
  }, [tasks]);
  const total = (tasks ?? []).length;
  const donePct = total === 0 ? 0 : Math.round(counts.done / total * 100);
  const progPct = total === 0 ? 0 : Math.round(counts.in_progress / total * 100);
  const phaseGroups = useMemo(() => {
    const order = [];
    const byPhase = /* @__PURE__ */ new Map();
    for (const t of tasks ?? []) {
      const name = t.phase || DEFAULT_PHASE$1;
      if (!byPhase.has(name)) {
        byPhase.set(name, []);
        order.push(name);
      }
      byPhase.get(name).push(t);
    }
    return order.map((name) => {
      const items = byPhase.get(name);
      const c = { todo: 0, in_progress: 0, done: 0, blocked: 0 };
      for (const t of items)
        c[t.status]++;
      return { name, tasks: items, counts: c, total: items.length };
    });
  }, [tasks]);
  const multiPhase = phaseGroups.length > 1 || ((_a = phaseGroups[0]) == null ? void 0 : _a.name) && phaseGroups[0].name !== DEFAULT_PHASE$1;
  const [collapsed, setCollapsed] = useState({});
  const toggle = (name) => setCollapsed((m) => ({ ...m, [name]: !m[name] }));
  const setStatus = async (task, status) => {
    setBusy(task.id);
    try {
      await patchTask(featureId, task.id, { status });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };
  const addArtifact = async (task, kind, value) => {
    const trimmed = value.trim();
    if (!trimmed)
      return;
    setBusy(task.id);
    try {
      const next = Array.from(/* @__PURE__ */ new Set([...task.artifacts[kind], trimmed]));
      await patchTask(featureId, task.id, { artifacts: { [kind]: next } });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };
  const removeArtifact = async (task, kind, value) => {
    setBusy(task.id);
    try {
      const next = task.artifacts[kind].filter((v) => v !== value);
      await patchTask(featureId, task.id, { artifacts: { [kind]: next } });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };
  const setPr = async (task, value) => {
    const trimmed = value.trim();
    setBusy(task.id);
    try {
      await patchTask(featureId, task.id, {
        artifacts: { pr: trimmed === "" ? null : trimmed }
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };
  const createTask = async () => {
    if (!newTitle.trim())
      return;
    setBusy("__new");
    try {
      await createTaskApi(featureId, newTitle.trim());
      setNewTitle("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };
  return createVNode("div", { className: "panel-backdrop", onClick: onClose, children: createVNode("aside", { className: "panel", onClick: (e) => e.stopPropagation(), children: [
    createVNode("header", { className: "panel__header", children: [
      createVNode("button", { className: "panel__close", onClick: onClose, children: "×" }),
      createVNode("div", { className: "panel__title-row", children: [
        createVNode("h2", { className: "panel__title", children: [
          featureTitle2,
          " · Build"
        ] }),
        createVNode("span", { className: "panel__meta", children: [
          counts.done,
          "/",
          total,
          " done",
          counts.in_progress > 0 && ` · ${counts.in_progress} in progress`,
          counts.blocked > 0 && ` · 🚫 ${counts.blocked} blocked`
        ] })
      ] }),
      total > 0 && createVNode("div", { className: "bar", style: { marginTop: "0.6rem" }, children: [
        createVNode("div", { className: "bar__seg bar__seg--done", style: { width: `${donePct}%` } }),
        createVNode("div", { className: "bar__seg bar__seg--prog", style: { width: `${progPct}%` } })
      ] })
    ] }),
    error && createVNode("div", { className: "banner banner--error", children: [
      error,
      createVNode("button", { className: "link", onClick: () => setError(null), children: "dismiss" })
    ] }),
    createVNode("div", { className: "panel__tasks", children: tasks === null ? createVNode("p", { style: { padding: "2rem", color: "var(--text-dim)" }, children: "Loading…" }) : tasks.length === 0 ? createVNode("p", { style: { padding: "1.5rem", color: "var(--text-dim)" }, children: [
      "No tasks yet. The planner subagent (Phase 4) emits these from ",
      createVNode("code", { children: "/specmanager-plan" }),
      ". You can also add ad-hoc tasks below."
    ] }) : multiPhase ? createVNode("div", { className: "phase-groups", children: phaseGroups.map((g) => {
      var _a2, _b;
      const phaseDonePct = g.total === 0 ? 0 : Math.round(g.counts.done / g.total * 100);
      const phaseProgPct = g.total === 0 ? 0 : Math.round(g.counts.in_progress / g.total * 100);
      const allDone = g.total > 0 && g.counts.done === g.total;
      const hasBlocked = g.counts.blocked > 0;
      const isCollapsed = collapsed[g.name] ?? false;
      const slash = `/specmanager-build ${featureId} ${g.name}`;
      const copySlash = (e) => {
        var _a3;
        e.stopPropagation();
        void ((_a3 = navigator.clipboard) == null ? void 0 : _a3.writeText(slash));
      };
      const check = ((_a2 = uiChecks.find((u) => u.phase === g.name)) == null ? void 0 : _a2.uiCheck) ?? null;
      const runs = ((_b = evidence.find((p) => p.phase === g.name)) == null ? void 0 : _b.runs) ?? [];
      return createVNode("section", {
        className: `phase-group${allDone ? " phase-group--done" : ""}${hasBlocked ? " phase-group--blocked" : ""}`,
        children: [
          createVNode("header", { className: "phase-group__head", children: [
            createVNode("button", {
              type: "button",
              className: "phase-group__toggle",
              onClick: () => toggle(g.name),
              "aria-expanded": !isCollapsed,
              children: [
                createVNode("span", { className: "phase-group__caret", children: isCollapsed ? "▸" : "▾" }),
                createVNode("span", { className: "phase-group__name", children: [
                  "Phase ",
                  g.name
                ] }),
                createVNode("span", { className: "phase-group__count", children: [
                  g.counts.done,
                  "/",
                  g.total,
                  " done",
                  g.counts.in_progress > 0 && ` · ${g.counts.in_progress} in progress`,
                  g.counts.blocked > 0 && ` · 🚫 ${g.counts.blocked} blocked`
                ] })
              ]
            }),
            createVNode("div", { className: "phase-group__right", children: [
              createVNode(EvidenceEntry, { featureId, phase: g.name, check, runs }),
              createVNode("button", {
                type: "button",
                className: "phase-group__cmd",
                title: "copy /specmanager-build slash command",
                onClick: copySlash,
                children: slash
              })
            ] })
          ] }),
          createVNode("div", { className: "bar phase-group__bar", children: [
            createVNode("div", { className: "bar__seg bar__seg--done", style: { width: `${phaseDonePct}%` } }),
            createVNode("div", { className: "bar__seg bar__seg--prog", style: { width: `${phaseProgPct}%` } })
          ] }),
          check && runs.length > 0 && createVNode(EvidenceHint, { check, runs }),
          !isCollapsed && createVNode("ul", { className: "task-list task-list--in-phase", children: g.tasks.map((t) => createVNode(TaskRow, {
            task: t,
            busy: busy === t.id,
            onStatus: (s) => setStatus(t, s),
            onAddArtifact: (kind, v) => addArtifact(t, kind, v),
            onRemoveArtifact: (kind, v) => removeArtifact(t, kind, v),
            onSetPr: (v) => setPr(t, v)
          }, t.id)) })
        ]
      }, g.name);
    }) }) : createVNode("ul", { className: "task-list", children: tasks.map((t) => createVNode(TaskRow, {
      task: t,
      busy: busy === t.id,
      onStatus: (s) => setStatus(t, s),
      onAddArtifact: (kind, v) => addArtifact(t, kind, v),
      onRemoveArtifact: (kind, v) => removeArtifact(t, kind, v),
      onSetPr: (v) => setPr(t, v)
    }, t.id)) }) }),
    createVNode("footer", { className: "panel__footer panel__footer--actions", children: [
      createVNode("input", {
        type: "text",
        placeholder: "New task title…",
        value: newTitle,
        onChange: (e) => setNewTitle(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter")
            void createTask();
        },
        className: "input"
      }),
      createVNode("button", {
        className: "btn btn--primary",
        disabled: !newTitle.trim() || busy === "__new",
        onClick: createTask,
        children: "Add task"
      })
    ] })
  ] }) });
}
function EvidenceEntry({ featureId, phase, check, runs }) {
  if (!check)
    return null;
  const latest = runs[runs.length - 1];
  if (!latest)
    return createVNode("span", { className: "ev-entry__none", children: "No evidence yet" });
  const { verdict } = latest.manifest;
  return createVNode("a", {
    className: `ev-entry ev-entry--${verdict}`,
    href: `#/evidence/${encodeURIComponent(featureId)}/${encodeURIComponent(phase)}`,
    title: `Open the evidence for phase ${phase}`,
    children: [
      createVNode(CoverageStrip, { check, manifest: latest.manifest }),
      "Evidence ",
      createVNode("span", { className: "ev-entry__run", children: latest.run }),
      createVNode(VerdictChip, { verdict })
    ]
  });
}
const plural$1 = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function EvidenceHint({ check, runs }) {
  var _a;
  const latest = runs[runs.length - 1];
  const c = runCounts(check, latest.manifest);
  const blocking = createVNode(Fragment, { children: [
    c.high > 0 && createVNode("span", { className: "t-err", children: [
      c.high,
      " high"
    ] }),
    c.high > 0 && c.medium > 0 && " · ",
    c.medium > 0 && createVNode("span", { className: "t-warn", children: [
      c.medium,
      " medium"
    ] })
  ] });
  const firstConflict = latest.manifest.cells.flatMap((cell) => cell.issues).find((i) => i.kind === "spec-conflict");
  let body;
  if (c.high + c.medium > 0) {
    body = createVNode(Fragment, { children: [
      blocking,
      " ",
      c.high + c.medium === 1 ? "blocks" : "block",
      " the phase."
    ] });
  } else if (c.captured < c.total) {
    const reason = (_a = latest.manifest.cells.find((cell) => cell.uncaptured)) == null ? void 0 : _a.uncaptured;
    body = createVNode(Fragment, { children: [
      createVNode("b", { children: [
        c.total - c.captured,
        " of ",
        plural$1(c.total, "cell")
      ] }),
      " not captured",
      reason ? `: ${reason}` : "."
    ] });
  } else if (firstConflict) {
    body = createVNode(Fragment, { children: [
      createVNode("span", { className: "t-x", children: "Spec conflict" }),
      ": ",
      firstConflict.text
    ] });
  } else {
    const prev = previousRun(runs, latest.run);
    const fixed = prev ? fixedSince(prev.manifest, latest.manifest) : null;
    const parts = [
      c.taste > 0 ? plural$1(c.taste, "taste note") : null,
      c.low > 0 ? `${c.low} low` : null,
      fixed && fixed.high + fixed.medium > 0 ? `fixed since ${prev.run}: ${[
        fixed.high > 0 ? `${fixed.high} high` : null,
        fixed.medium > 0 ? `${fixed.medium} medium` : null
      ].filter(Boolean).join(", ")}` : null
    ].filter(Boolean);
    body = createVNode(Fragment, { children: [
      createVNode("b", { children: [
        c.captured,
        " of ",
        plural$1(c.total, "cell")
      ] }),
      " captured",
      parts.map((p) => ` · ${p}`).join("")
    ] });
  }
  return createVNode("p", { className: "phase-group__hint", children: body });
}
function TaskRow({ task, busy, onStatus, onAddArtifact, onRemoveArtifact, onSetPr }) {
  const [showArtifacts, setShowArtifacts] = useState(task.artifacts.commits.length + task.artifacts.files.length > 0 || task.artifacts.pr !== null);
  const [commitInput, setCommitInput] = useState("");
  const [fileInput, setFileInput] = useState("");
  return createVNode("li", { className: `task task--${task.status}${busy ? " task--busy" : ""}`, children: [
    createVNode("div", { className: "task__head", children: [
      createVNode("span", { className: "task__id", children: task.id }),
      createVNode("span", { className: "task__title", children: task.title }),
      createVNode("div", { className: "task__status", children: STATUS_ORDER.map((s) => createVNode("button", {
        type: "button",
        className: `status-pill${task.status === s ? " status-pill--on" : ""} status-pill--${s}`,
        disabled: busy,
        onClick: () => onStatus(s),
        children: STATUS_LABEL[s]
      }, s)) })
    ] }),
    createVNode("button", {
      type: "button",
      className: "task__toggle",
      onClick: () => setShowArtifacts((v) => !v),
      children: [
        showArtifacts ? "▾" : "▸",
        " artifacts",
        (task.artifacts.commits.length > 0 || task.artifacts.files.length > 0 || task.artifacts.pr) && createVNode("span", { className: "task__artifact-count", children: [
          " ",
          "(",
          task.artifacts.commits.length + task.artifacts.files.length + (task.artifacts.pr ? 1 : 0),
          ")"
        ] })
      ]
    }),
    showArtifacts && createVNode("div", { className: "task__artifacts", children: [
      createVNode("div", { className: "task__artifact-group", children: [
        createVNode("label", { children: "Commits" }),
        createVNode("ul", { children: task.artifacts.commits.map((c) => createVNode("li", { children: [
          createVNode("code", { children: c }),
          createVNode("button", { className: "link link--small", onClick: () => onRemoveArtifact("commits", c), children: "×" })
        ] }, c)) }),
        createVNode("input", {
          className: "input input--small",
          placeholder: "abc1234 or full sha",
          value: commitInput,
          onChange: (e) => setCommitInput(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") {
              onAddArtifact("commits", commitInput);
              setCommitInput("");
            }
          }
        })
      ] }),
      createVNode("div", { className: "task__artifact-group", children: [
        createVNode("label", { children: "Files" }),
        createVNode("ul", { children: task.artifacts.files.map((f) => createVNode("li", { children: [
          createVNode("code", { children: f }),
          createVNode("button", { className: "link link--small", onClick: () => onRemoveArtifact("files", f), children: "×" })
        ] }, f)) }),
        createVNode("input", {
          className: "input input--small",
          placeholder: "src/path/to/file.ts",
          value: fileInput,
          onChange: (e) => setFileInput(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") {
              onAddArtifact("files", fileInput);
              setFileInput("");
            }
          }
        })
      ] }),
      createVNode("div", { className: "task__artifact-group", children: [
        createVNode("label", { children: "PR" }),
        createVNode("input", {
          className: "input input--small",
          placeholder: "https://github.com/.../pull/123",
          defaultValue: task.artifacts.pr ?? "",
          onBlur: (e) => {
            const v = e.currentTarget.value;
            if ((task.artifacts.pr ?? "") !== v)
              onSetPr(v);
          }
        })
      ] })
    ] })
  ] });
}
function listed(xs) {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
function EmptyEvidence({ featureId, phase, check }) {
  const slash = `/specmanager-build ${featureId} ${phase}`;
  if (!check) {
    return createVNode("div", { className: "ev-notice", children: [
      createVNode("h3", { children: [
        "Phase ",
        phase,
        " has no UI check"
      ] }),
      createVNode("p", { children: "The plan lists no screens for this phase, so the reviewer saves no screenshots for it." })
    ] });
  }
  const m = check.matrix;
  return createVNode("div", { className: "ev-notice", children: [
    createVNode("h3", { children: [
      "No evidence for phase ",
      phase,
      " yet"
    ] }),
    createVNode("p", { children: "The reviewer saves a screenshot of every state, theme and width here when it checks this phase. Build the phase to start." }),
    createVNode("button", {
      type: "button",
      className: "ev-cmdline",
      title: "copy /specmanager-build slash command",
      onClick: () => {
        var _a;
        return void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(slash));
      },
      children: slash
    }),
    m ? createVNode("p", { className: "ev-notice__small", children: [
      "This phase checks ",
      m.states.length,
      " ",
      m.states.length === 1 ? "state" : "states",
      " in ",
      listed(m.themes),
      " at",
      " ",
      listed(m.widths),
      "."
    ] }) : createVNode(LegacyNote, {})
  ] });
}
function LoadingEvidence() {
  return createVNode("div", { className: "ev-notice", "aria-busy": "true", children: [
    createVNode("div", { className: "ev-skel", style: { height: 14, width: "60%" } }),
    createVNode("div", { className: "ev-skel", style: { height: 34, width: "40%" } }),
    createVNode("div", { className: "ev-skel-row", children: [
      createVNode("div", { className: "ev-skel ev-skel--tile", style: { aspectRatio: "390 / 844" } }),
      createVNode("div", { className: "ev-skel ev-skel--tile", style: { aspectRatio: "390 / 844" } }),
      createVNode("div", { className: "ev-skel ev-skel--tile", style: { aspectRatio: "320 / 844" } })
    ] }),
    createVNode("p", { className: "ev-notice__small", children: "Loading the review runs…" })
  ] });
}
function UnknownTarget({ phase, phases, onBack }) {
  return createVNode("div", { className: "ev-notice", children: [
    createVNode("h3", { children: phases ? `No phase "${phase}"` : "No feature with this id" }),
    createVNode("p", { children: phases ? phases.length > 0 ? `This feature's phases are ${phases.join(", ")}.` : "This feature's plan has no phases yet." : "The link names a feature that is not on this board." }),
    createVNode("button", { type: "button", className: "btn ev-notice__btn", onClick: onBack, children: phases ? "Open the build panel" : "Back to the board" })
  ] });
}
function LegacyNote() {
  return createVNode("p", { className: "ev-notice__small ev-legacy", children: "This plan's UI check lists no states, so coverage can't be counted." });
}
const TONE_RANK = ["h", "m", "x", "u", "ok"];
function stateViews(check, matrix, byKey) {
  const views = matrix.states.map((id) => {
    var _a, _b;
    const meta = (_a = check == null ? void 0 : check.matrix) == null ? void 0 : _a.states.find((s) => s.id === id);
    const cells = matrix.themes.flatMap((theme) => matrix.widths.map((width) => {
      const cell = { state: id, theme, width };
      return { cell, ev: byKey.get(cellKey(cell)) };
    }));
    const firstEv = (_b = cells.find((c) => c.ev)) == null ? void 0 : _b.ev;
    const rank = Math.min(...cells.map((c) => TONE_RANK.indexOf(cellTone(c.ev))));
    return { id, label: (meta == null ? void 0 : meta.label) ?? id, mockupScreen: (meta == null ? void 0 : meta.mockupScreen) ?? (firstEv == null ? void 0 : firstEv.mockupScreen) ?? null, cells, rank };
  });
  return views.map((v, i) => ({ v, i })).sort((a, b) => a.v.rank - b.v.rank || a.i - b.i).map(({ v }) => v);
}
const allUncaptured = (s) => s.cells.every((c) => cellTone(c.ev) === "u");
const opensByDefault = (s) => s.rank < TONE_RANK.indexOf("u") || allUncaptured(s);
function guessAspect(width) {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0)
    return "9 / 19.5";
  return `${w} / ${w >= 1e3 ? Math.round(w * 0.625) : 844}`;
}
const SEV_RANK = { high: 0, medium: 1, low: 2 };
function stateIssues(view) {
  const byText = /* @__PURE__ */ new Map();
  for (const { cell, ev } of view.cells) {
    for (const issue of (ev == null ? void 0 : ev.issues) ?? []) {
      if (issue.kind === "spec-conflict")
        continue;
      const k = `${issue.severity}|${issue.kind}|${issue.text}`;
      const entry = byText.get(k) ?? { issue, cells: [] };
      entry.cells.push(cell);
      byText.set(k, entry);
    }
  }
  const rank = (i) => i.kind === "taste" ? 3 : SEV_RANK[i.severity];
  return Array.from(byText.values()).sort((a, b) => rank(a.issue) - rank(b.issue));
}
function numberIssues(views) {
  let n = 0;
  return new Map(views.map((v) => [
    v.id,
    stateIssues(v).map((e) => ({
      ...e,
      n: e.issue.kind === "mismatch" && e.issue.severity !== "low" ? ++n : null
    }))
  ]));
}
function StateBlocks({ featureId, phase, run, views }) {
  const issues = numberIssues(views);
  const openFirst = !views.some(opensByDefault);
  return createVNode("div", { className: "ev-states", children: views.map((s, i) => createVNode(StateBlock, {
    featureId,
    phase,
    run,
    view: s,
    issues: issues.get(s.id) ?? [],
    startOpen: opensByDefault(s) || openFirst && i === 0
  }, `${run.run}/${s.id}`)) });
}
function StateBlock({ featureId, phase, run, view, issues, startOpen }) {
  const [open, setOpen] = useState(startOpen);
  const m = run.manifest;
  const mockup = m.mockups.find((x) => x.screen === view.mockupScreen);
  const url = (file) => evidenceImageUrl(featureId, phase, run.run, file);
  const reasons = gapReasons(view);
  const conflicts = Array.from(new Set(view.cells.flatMap((c) => {
    var _a;
    return (((_a = c.ev) == null ? void 0 : _a.issues) ?? []).filter((i) => i.kind === "spec-conflict").map((i) => i.text);
  })));
  const head = createVNode(Fragment, { children: [
    createVNode("button", { type: "button", className: "ev-state__toggle", "aria-expanded": open, onClick: () => setOpen(!open), children: [
      createVNode("span", { className: "ev-state__caret", children: open ? "▾" : "▸" }),
      createVNode("span", { className: "ev-state__name", children: view.label })
    ] }),
    view.mockupScreen !== null && createVNode("span", { className: "ev-state__mock", children: open ? `against mockup ${view.mockupScreen}${mockup ? `, ${mockup.title}` : ""}` : `mockup ${view.mockupScreen}` }),
    createVNode(ReachChip, { view })
  ] });
  if (!open) {
    return createVNode("div", { className: "ev-state ev-state--folded", children: [
      head,
      createVNode(FoldedSummary, { view })
    ] });
  }
  return createVNode("div", { className: "ev-state", children: [
    createVNode("div", { className: "ev-state__head", children: head }),
    createVNode("div", { className: "ev-state__row", children: [
      view.mockupScreen !== null && createVNode("div", { className: "ev-col-mock", children: [
        createVNode("div", { className: "ev-cap__lbl", children: createVNode("span", { children: [
          "mockup ",
          view.mockupScreen
        ] }) }),
        (mockup == null ? void 0 : mockup.image) ? createVNode(Tile, {
          src: url(mockup.image),
          file: mockup.image,
          tone: "mock",
          alt: `Mockup ${view.mockupScreen}, ${mockup.title}`,
          width: "390"
        }) : createVNode("div", { className: "ev-gap", children: [
          createVNode("b", { children: "No mockup image" }),
          "The reviewer saved no picture of this screen."
        ] }),
        createVNode("p", { className: "ev-col-mock__note", children: [
          "Mockup ",
          view.mockupScreen,
          mockup ? `, ${mockup.title}` : "",
          ".",
          (mockup == null ? void 0 : mockup.image) ? " Tap to see it full size." : ""
        ] })
      ] }),
      createVNode("div", { className: "ev-col-caps", children: view.cells.map(({ cell, ev }, i) => createVNode("div", { className: "ev-cap", children: [
        createVNode("div", { className: "ev-cap__lbl", children: [
          createVNode("span", { children: [
            cell.theme,
            " · ",
            cell.width
          ] }),
          createVNode(CellNote, { ev })
        ] }),
        (ev == null ? void 0 : ev.screenshot) ? createVNode(Tile, {
          src: url(ev.screenshot),
          file: ev.screenshot,
          tone: cellTone(ev),
          alt: `${view.label}, ${cell.theme}, ${cell.width}`,
          width: cell.width
        }) : createVNode("div", { className: "ev-gap", style: { aspectRatio: guessAspect(cell.width) }, children: [
          createVNode("b", { children: "Not captured" }),
          reasons[i]
        ] })
      ] }, cellKey(cell))) })
    ] }),
    createVNode(IssueList, { issues, view }),
    conflicts.map((text) => createVNode(ConflictCard, { text }, text))
  ] });
}
function gapReasons(view) {
  const seen = /* @__PURE__ */ new Set();
  return view.cells.map(({ ev }) => {
    const reason = ev ? ev.uncaptured ?? "" : MISSING;
    if (seen.has(reason))
      return "Same reason.";
    seen.add(reason);
    return reason;
  });
}
const MISSING = "Missing from the reviewer's report";
function conflictSides(text) {
  const at = text.indexOf(" / ");
  const halves = at < 0 ? [text] : [text.slice(0, at), text.slice(at + 3)];
  return halves.map((h) => {
    const colon = h.indexOf(": ");
    return colon < 0 ? { label: null, quote: h.trim() } : { label: h.slice(0, colon).trim(), quote: h.slice(colon + 2).trim() };
  });
}
function ConflictCard({ text }) {
  return createVNode("div", { className: "ev-conflict", children: [
    createVNode("h4", { children: "The spec and the mockup disagree" }),
    createVNode("div", { className: "ev-conflict__sides", children: conflictSides(text).map((side, i) => createVNode("div", { className: "ev-conflict__side", children: [
      side.label && createVNode("b", { children: side.label }),
      createVNode("q", { children: side.quote })
    ] }, i)) }),
    createVNode("p", { children: "A builder can't fix this alone. Rule which one wins in the build chat." })
  ] });
}
const cellName = (c) => `${c.theme} ${c.width}`;
function IssueList({ issues, view }) {
  if (issues.length === 0)
    return null;
  return createVNode("ul", { className: "ev-issues", children: issues.map(({ issue, cells, n }) => {
    const tone = issue.kind === "taste" || issue.severity === "low" ? "low" : issue.severity;
    return createVNode("li", { className: `ev-iss ev-iss--${tone}`, children: [
      createVNode("span", { className: `ev-iss__sev${tone === "high" ? " t-err" : tone === "medium" ? " t-warn" : ""}`, children: tone }),
      createVNode("span", { className: "ev-iss__n", children: n ?? "·" }),
      createVNode("span", { className: "ev-iss__text", children: [
        n !== null && createVNode("span", { className: "ev-iss__pre", children: [
          n,
          " · "
        ] }),
        issue.text,
        createVNode("span", { className: "ev-iss__cells", children: cells.length === view.cells.length ? "all" : cells.map(cellName).join(" · ") })
      ] })
    ] }, `${issue.severity}|${issue.kind}|${issue.text}`);
  }) });
}
function Tile({ src, file, tone, alt, width }) {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return createVNode("div", { className: "ev-missing", style: { aspectRatio: guessAspect(width) }, children: [
      createVNode("b", { children: "Image not on disk" }),
      createVNode("code", { children: file })
    ] });
  }
  return createVNode("a", { className: "ev-tile-link", href: src, target: "_blank", rel: "noreferrer", title: "Open full size", children: createVNode("img", {
    className: `ev-tile ev-tile--${tone}`,
    src,
    alt,
    loading: "lazy",
    style: { aspectRatio: `auto ${guessAspect(width)}` },
    onError: () => setMissing(true)
  }) });
}
function ReachChip({ view }) {
  var _a, _b;
  const reached = (_b = (_a = view.cells.find((c) => {
    var _a2;
    return (_a2 = c.ev) == null ? void 0 : _a2.reached;
  })) == null ? void 0 : _a.ev) == null ? void 0 : _b.reached;
  if (!reached) {
    return allUncaptured(view) ? createVNode("span", { className: "ev-reach", children: createVNode("b", { children: "not reached" }) }) : null;
  }
  return createVNode("span", { className: `ev-reach ev-reach--${reached.how}`, children: [
    createVNode("b", { children: reached.how }),
    " ",
    reached.detail
  ] });
}
function CellNote({ ev }) {
  const tone = cellTone(ev);
  if (tone === "u")
    return null;
  if (tone === "ok")
    return createVNode("span", { className: "t-ok", children: "clean" });
  if (tone === "x")
    return createVNode("span", { className: "t-x", children: "conflict" });
  const sev = tone === "h" ? "high" : "medium";
  const n = ev.issues.filter((i) => i.kind === "mismatch" && i.severity === sev).length;
  return createVNode("span", { className: tone === "h" ? "t-err" : "t-warn", children: [
    n,
    " ",
    sev
  ] });
}
function FoldedSummary({ view }) {
  var _a;
  const clean = view.cells.filter((c) => cellTone(c.ev) === "ok").length;
  const missing = view.cells.filter((c) => cellTone(c.ev) === "u");
  const lows = new Set(view.cells.flatMap((c) => {
    var _a2;
    return (((_a2 = c.ev) == null ? void 0 : _a2.issues) ?? []).filter((i) => i.kind === "taste" || i.severity === "low").map((i) => i.text);
  })).size;
  const flagged = view.cells.length - clean - missing.length;
  const allClean = clean === view.cells.length;
  const parts = allClean ? [`${clean} ${clean === 1 ? "cell" : "cells"} clean`] : [`${clean} clean`];
  if (flagged > 0)
    parts.push(`${flagged} flagged`);
  if (missing.length > 0) {
    parts.push(`${missing.length} not captured (${((_a = missing[0].ev) == null ? void 0 : _a.uncaptured) ?? MISSING})`);
  }
  if (lows > 0)
    parts.push(`${lows} low`);
  return createVNode("span", { className: `ev-state__sum${allClean ? " t-ok" : ""}`, children: parts.join(" · ") });
}
function roundFor(polish, phase, run) {
  return (polish == null ? void 0 : polish.rounds.find((r) => r.phase === phase && r.run === run)) ?? null;
}
function backlogFor(polish, phase, run) {
  return ((polish == null ? void 0 : polish.backlog) ?? []).filter((b) => b.phase === phase && b.run === run).sort((a, b) => a.rank - b.rank);
}
function BacklogList({ featureId, phase, run, items, manifest }) {
  const [openId, setOpenId] = useState(null);
  const url = (file) => evidenceImageUrl(featureId, phase, run, file);
  return createVNode("section", { className: "pol", "aria-labelledby": "pol-backlog-title", children: [
    createVNode("div", { className: "pol__head", children: [
      createVNode("h3", { className: "pol__title", id: "pol-backlog-title", children: "Backlog" }),
      createVNode("span", { className: "pol__pill pol__pill--quiet", children: "Round used" })
    ] }),
    createVNode("p", { className: "pol__sub", children: "Found after the polish round. Saved for later, not built." }),
    createVNode("ol", { className: "pol__list", children: items.map((s) => createVNode(SuggestionRow, {
      suggestion: s,
      picked: false,
      open: openId === s.id,
      onToggle: () => setOpenId(openId === s.id ? null : s.id),
      url,
      manifest
    }, s.id)) })
  ] });
}
function PolishList({ featureId, round, manifest }) {
  const [openId, setOpenId] = useState(null);
  const [foldOpen, setFoldOpen] = useState(false);
  const rows = [...round.suggestions].sort((a, b) => a.rank - b.rank);
  const url = (file) => evidenceImageUrl(featureId, round.phase, round.run, file);
  const picked = round.picked === null ? null : new Set(round.picked);
  const lead = picked ? rows.filter((s) => picked.has(s.id)) : rows;
  const rest = picked ? rows.filter((s) => !picked.has(s.id)) : [];
  const row = (s, isPicked) => createVNode(SuggestionRow, {
    suggestion: s,
    picked: isPicked,
    open: openId === s.id,
    onToggle: () => setOpenId(openId === s.id ? null : s.id),
    url,
    manifest
  }, s.id);
  return createVNode("section", { className: "pol", "aria-labelledby": "pol-title", children: [
    createVNode("div", { className: "pol__head", children: [
      createVNode("h3", { className: "pol__title", id: "pol-title", children: "Polish suggestions" }),
      createVNode(StatusPill, { round })
    ] }),
    createVNode(SubLine, { round, featureId }),
    createVNode("ol", { className: "pol__list", children: [
      lead.map((s) => row(s, picked !== null)),
      rest.length > 0 && createVNode("li", { className: "pol__item", children: createVNode("button", { type: "button", className: "sug sug--fold", "aria-expanded": foldOpen, onClick: () => setFoldOpen(!foldOpen), children: [
        createVNode("span", { className: "sug__rank", "aria-hidden": "true", children: foldOpen ? "▾" : "▸" }),
        createVNode("span", { className: "sug__reason", children: [
          rest.length,
          " not picked"
        ] })
      ] }) }),
      foldOpen && rest.map((s) => row(s, false))
    ] })
  ] });
}
function StatusPill({ round }) {
  if (round.picked === null)
    return createVNode("span", { className: "pol__pill pol__pill--wait", children: "Waiting for your pick" });
  if (round.picked.length === 0)
    return createVNode("span", { className: "pol__pill pol__pill--quiet", children: "None picked" });
  return createVNode("span", { className: "pol__pill pol__pill--picked", children: [
    round.picked.length,
    " picked"
  ] });
}
function SubLine({ round, featureId }) {
  if (round.picked === null)
    return createVNode("p", { className: "pol__sub", children: "Pick in the build chat. The verdict stays pass." });
  if (round.picked.length === 0)
    return null;
  if (round.polishPhase === null)
    return createVNode("p", { className: "pol__sub", children: "Planning the polish phase." });
  const href = `#/evidence/${encodeURIComponent(featureId)}/${encodeURIComponent(round.polishPhase)}`;
  return createVNode("p", { className: "pol__sub", children: [
    "Picked items became phase ",
    round.polishPhase,
    ". ",
    createVNode("a", { className: "pol__link", href, children: "Open its evidence" })
  ] });
}
function SuggestionRow({ suggestion, picked, open, onToggle, url, manifest }) {
  const [missing, setMissing] = useState(/* @__PURE__ */ new Set());
  const expandable = missing.size === 0;
  const isOpen = open && expandable;
  const content = createVNode(Fragment, { children: [
    createVNode("span", { className: "sug__rank", children: suggestion.rank }),
    picked && createVNode("span", { className: "sug__tick", role: "img", "aria-label": "Picked", children: "✓" }),
    createVNode("span", { className: "sug__reason", children: suggestion.reason }),
    !isOpen && createVNode("span", { className: "sug__thumbs", children: suggestion.screenshots.map((file) => missing.has(file) ? createVNode("span", { className: "sug__thumb sug__thumb--missing", children: "Image no longer on disk" }, file) : createVNode("img", {
      className: "sug__thumb",
      src: url(file),
      alt: "",
      loading: "lazy",
      onError: () => setMissing((m) => new Set(m).add(file))
    }, file)) }),
    expandable && createVNode("span", { className: "sug__caret", "aria-hidden": "true", children: isOpen ? "▾" : "▸" })
  ] });
  const cls = `sug${picked ? " sug--picked" : ""}`;
  return createVNode("li", { className: `pol__item${isOpen ? " pol__item--open" : ""}`, children: [
    expandable ? createVNode("button", { type: "button", className: cls, "aria-expanded": isOpen, onClick: onToggle, children: content }) : createVNode("div", { className: `${cls} sug--static`, children: content }),
    isOpen && createVNode(SuggestionDetail, { suggestion, manifest, url })
  ] });
}
function cellFor(manifest, file) {
  return manifest.cells.find((c) => c.screenshot === file) ?? null;
}
function mockupFor(manifest, cells) {
  for (const cell of cells) {
    const m = manifest.mockups.find((x) => x.screen === (cell == null ? void 0 : cell.mockupScreen));
    if (m == null ? void 0 : m.image)
      return { screen: m.screen, image: m.image };
  }
  return null;
}
function SuggestionDetail({ suggestion, manifest, url }) {
  const files = suggestion.screenshots;
  const cells = files.map((f) => cellFor(manifest, f));
  const mockup = mockupFor(manifest, cells);
  const label = (cell, file) => cell ? `${cell.state} · ${cell.theme} · ${cell.width}` : file;
  return createVNode(Fragment, { children: [
    createVNode("div", { className: "pol__detail", "data-sm-disclosed": true, children: files.map((file, i) => {
      var _a;
      return createVNode("div", { className: "ev-cap", children: [
        createVNode("div", { className: "ev-cap__lbl", children: createVNode("span", { children: label(cells[i] ?? null, file) }) }),
        createVNode(Tile, { src: url(file), file, tone: "ok", alt: label(cells[i] ?? null, file), width: ((_a = cells[i]) == null ? void 0 : _a.width) ?? "" })
      ] }, file);
    }) }),
    files.length > 0 && createVNode("div", { className: "pol__links", "data-sm-disclosed": true, children: [
      mockup && createVNode("a", { href: url(mockup.image), target: "_blank", rel: "noreferrer", children: [
        "Open mockup ",
        mockup.screen
      ] }),
      createVNode("a", { href: url(files[0]), target: "_blank", rel: "noreferrer", children: "Open full size" })
    ] })
  ] });
}
const VERDICT_DOT = {
  pass: "var(--success)",
  fail: "var(--error)",
  needs_human: "var(--tertiary)"
};
function EvidencePanel({ featureId, phase, feature, onClose, onOpenBuild }) {
  var _a;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState(null);
  const [polish, setPolish] = useState(null);
  useEffect(() => {
    Promise.all([fetchUiChecks(featureId), fetchEvidence(featureId)]).then(([checks, evidence]) => setData({ checks, evidence })).catch((e) => setError(e.message));
    fetchPolish(featureId).then(setPolish).catch(() => setPolish(null));
  }, [featureId]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape")
        onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const phaseCheck = data == null ? void 0 : data.checks.find((c) => c.phase === phase);
  const check = (phaseCheck == null ? void 0 : phaseCheck.uiCheck) ?? null;
  const runs = ((_a = data == null ? void 0 : data.evidence.find((p) => p.phase === phase)) == null ? void 0 : _a.runs) ?? [];
  const latest = runs[runs.length - 1];
  const current = runs.find((r) => r.run === picked) ?? latest;
  const round = current ? roundFor(polish, phase, current.run) : null;
  const backlog = current ? backlogFor(polish, phase, current.run) : [];
  return createVNode("div", { className: "panel-backdrop", onClick: onClose, children: createVNode("aside", { className: "panel panel--evidence", onClick: (e) => e.stopPropagation(), children: [
    createVNode("header", { className: "panel__header", children: [
      createVNode("div", { className: "panel__header-main", children: [
        createVNode("div", { className: "panel__crumb", children: [
          (feature == null ? void 0 : feature.slug) ?? featureId,
          " / Build / Phase ",
          phase
        ] }),
        createVNode("h2", { className: "panel__title", children: [
          "Evidence for phase ",
          phase
        ] })
      ] }),
      createVNode("div", { className: "panel__header-actions", children: [
        runs.length > 0 && current && createVNode(RunPicker, { runs, current: current.run, onPick: setPicked }),
        createVNode("button", { type: "button", className: "panel__close", onClick: onClose, "aria-label": "Close", children: "×" })
      ] })
    ] }),
    createVNode("div", { className: "evp__body", children: !feature ? createVNode(UnknownTarget, { phase, phases: null, onBack: onClose }) : error ? createVNode("p", { className: "panel__error", children: [
      "Could not load the evidence: ",
      error
    ] }) : data === null ? createVNode(LoadingEvidence, {}) : !phaseCheck ? createVNode(UnknownTarget, { phase, phases: data.checks.map((c) => c.phase), onBack: onOpenBuild }) : !current ? createVNode(EmptyEvidence, { featureId, phase, check }) : createVNode(Fragment, { children: [
      current.manifest.verdict === "needs_human" && createVNode("div", { className: "banner banner--warn ev-banner", children: needsYouLine(check, current) }),
      createVNode(SummaryBand, { feature, phase, check, runs, run: current }),
      round && createVNode(PolishList, { featureId, round, manifest: current.manifest }),
      backlog.length > 0 && createVNode(BacklogList, {
        featureId,
        phase,
        run: current.run,
        items: backlog,
        manifest: current.manifest
      }),
      check && !check.matrix && createVNode(LegacyNote, {}),
      createVNode(StateBlocks, {
        featureId,
        phase,
        run: current,
        views: stateViews(check, matrixFor(check, current.manifest), cellsByKey(current.manifest))
      })
    ] }) })
  ] }) });
}
function needsYouLine(check, run) {
  const c = runCounts(check, run.manifest);
  if (c.captured < c.total) {
    return "The reviewer could not check everything. Decide in the build chat: capture the missing cells yourself, or accept them.";
  }
  return "The spec and the mockup disagree. Rule which one wins in the build chat.";
}
function RunPicker({ runs, current, onPick }) {
  const latest = runs[runs.length - 1].run;
  return createVNode("span", { className: "runs", role: "group", "aria-label": "Review runs", children: runs.map((r) => createVNode("button", {
    type: "button",
    className: `runs__seg${r.run === current ? " runs__seg--on" : ""}`,
    "aria-pressed": r.run === current,
    onClick: () => onPick(r.run),
    children: [
      createVNode("i", { className: "runs__dot", style: { background: VERDICT_DOT[r.manifest.verdict] } }),
      r.run,
      r.run === latest && " · latest"
    ]
  }, r.run)) });
}
function reviewedAt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()))
    return iso;
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}`;
}
const kebab = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const LEGEND = [
  { tone: "ok", label: "clean" },
  { tone: "h", label: "high" },
  { tone: "m", label: "medium" },
  { tone: "x", label: "spec conflict" },
  { tone: "u", label: "not captured" }
];
function SummaryBand({ feature, phase, check, runs, run }) {
  const m = run.manifest;
  const c = runCounts(check, m);
  const blocking = c.high + c.medium;
  const prev = previousRun(runs, run.run);
  const fixed = prev ? fixedSince(prev.manifest, m) : null;
  const nonBlocking = c.low + c.taste;
  const matrix = matrixFor(check, m);
  const byKey = cellsByKey(m);
  const tones = new Set(matrix.cells.map((cell) => cellTone(byKey.get(cellKey(cell)))));
  return createVNode("section", { className: "ev-summary", children: [
    createVNode("div", { className: "ev-summary__main", children: [
      createVNode("div", { className: "ev-summary__line", children: [
        createVNode(VerdictChip, { verdict: m.verdict }),
        createVNode("span", { className: "ev-meta", children: [
          "Reviewed ",
          reviewedAt(m.createdAt),
          " · ",
          m.tools,
          " · ",
          m.platform
        ] })
      ] }),
      createVNode("div", { className: "ev-big", children: [
        c.captured,
        createVNode("small", { children: [
          "of ",
          c.total,
          " ",
          c.total === 1 ? "cell" : "cells",
          " captured"
        ] })
      ] }),
      createVNode("div", { className: "ev-sevs", children: [
        blocking > 0 && createVNode(Fragment, { children: [
          createVNode("span", { children: [
            createVNode("b", { className: "t-err", children: c.high }),
            "high"
          ] }),
          createVNode("span", { children: [
            createVNode("b", { className: "t-warn", children: c.medium }),
            "medium"
          ] })
        ] }),
        c.conflicts > 0 && createVNode("span", { children: [
          createVNode("b", { className: "t-x", children: c.conflicts }),
          c.conflicts === 1 ? "spec conflict" : "spec conflicts"
        ] }),
        c.total - c.captured > 0 && createVNode("span", { children: [
          createVNode("b", { children: c.total - c.captured }),
          "not captured"
        ] }),
        nonBlocking > 0 && createVNode("span", { children: [
          createVNode("b", { children: nonBlocking }),
          "low, not blocking"
        ] }),
        blocking === 0 && createVNode("span", { children: [
          createVNode("b", { children: "0" }),
          "blocking"
        ] }),
        prev && fixed && createVNode("span", { children: [
          createVNode("b", { className: "t-ok", children: fixed.high + fixed.medium }),
          "fixed since ",
          prev.run
        ] })
      ] }),
      createVNode("div", { className: "ev-meta", children: [
        "Saved in",
        " ",
        createVNode("code", { children: [
          "features/",
          feature.slug,
          "/walkthroughs/evidence/",
          kebab(phase),
          "/",
          run.run,
          "/"
        ] })
      ] })
    ] }),
    createVNode("div", { className: "ev-summary__side", children: [
      createVNode(CoverageStrip, { check, manifest: m, large: true, maxStates: matrix.states.length }),
      createVNode("div", { className: "ev-legend", children: LEGEND.filter((l) => tones.has(l.tone)).map((l) => createVNode("span", { children: [
        createVNode("i", { className: `cov__cell cov__cell--${l.tone}` }),
        l.label
      ] }, l.tone)) }),
      createVNode("div", { className: "ev-meta ev-summary__axes", children: [
        "Columns: ",
        matrix.themes.join(", "),
        " · rows: ",
        matrix.widths.join(", ")
      ] })
    ] })
  ] });
}
const MODES = [
  { id: "builder", label: "Builder", glyph: "▦" },
  { id: "researcher", label: "Researcher", glyph: "◎" }
];
const STORAGE_KEY = "specmanager.mode";
function parseMode(value) {
  return value === "builder" || value === "researcher" ? value : null;
}
function readStoredMode() {
  try {
    return parseMode(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}
function storeMode(mode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
  }
}
function isEvidenceHash() {
  return window.location.hash.startsWith("#/evidence/");
}
function initialMode() {
  if (isEvidenceHash())
    return "builder";
  return parseMode(window.location.hash.slice(1)) ?? readStoredMode() ?? "builder";
}
function useMode() {
  const [mode, setMode] = useState(initialMode);
  useEffect(() => {
    if (window.location.hash !== `#${mode}` && !(mode === "builder" && isEvidenceHash())) {
      window.history.replaceState(null, "", `#${mode}`);
    }
    storeMode(mode);
  }, [mode]);
  useEffect(() => {
    const onHash = () => {
      const next = parseMode(window.location.hash.slice(1));
      if (next)
        setMode(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return [mode, setMode];
}
function ModeToggle({ mode, onChange }) {
  const refs = useRef({ builder: null, researcher: null });
  const onKeyDown = (e) => {
    var _a;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight")
      return;
    e.preventDefault();
    const index = MODES.findIndex((m) => m.id === mode);
    const step = e.key === "ArrowRight" ? 1 : -1;
    const next = MODES[(index + step + MODES.length) % MODES.length].id;
    onChange(next);
    (_a = refs.current[next]) == null ? void 0 : _a.focus();
  };
  return createVNode("div", { className: "mode-toggle", role: "tablist", "aria-label": "Board mode", onKeyDown, children: MODES.map((m) => {
    const active = m.id === mode;
    return createVNode("button", {
      ref: (el) => {
        refs.current[m.id] = el;
      },
      type: "button",
      role: "tab",
      "aria-selected": active,
      tabIndex: active ? 0 : -1,
      className: `mode-toggle__seg${active ? " mode-toggle__seg--active" : ""}`,
      onClick: () => onChange(m.id),
      children: [
        createVNode("span", { className: "glyph", "aria-hidden": "true", children: m.glyph }),
        m.label
      ]
    }, m.id);
  }) });
}
function OriginChip({ origin, study, onOpen }) {
  var _a;
  const studyTitle = (study == null ? void 0 : study.title) ?? origin.studyId;
  const current = (_a = study == null ? void 0 : study.docs.find((d) => d.id === origin.strategyId)) == null ? void 0 : _a.version;
  const updated = current !== void 0 && current > origin.strategyVersion;
  const tooltip = [
    `From ${studyTitle}, build list item ${origin.itemId} (${origin.item})`,
    `Handed off from ${origin.strategyId} v${origin.strategyVersion}.`,
    updated ? `The strategy is now v${current}. The PRD is not marked stale; review the strategy and update the PRD by hand if it matters.` : "Its PRD reads the strategy and research docs.",
    "Click to open the strategy"
  ].join("\n");
  return createVNode("button", {
    type: "button",
    className: `chip-origin${updated ? " chip-origin--updated" : ""}`,
    onClick: () => onOpen(origin.strategyId),
    title: tooltip,
    children: [
      createVNode("span", { className: "ring" }),
      createVNode("span", { className: "chip-origin__text", children: updated ? "strategy updated" : `from ${studyTitle}` }),
      createVNode("span", { className: "meta", children: [
        "· ",
        updated ? `v${origin.strategyVersion}→v${current}` : origin.itemId
      ] })
    ]
  });
}
const STAGES = ["prd", "architecture", "design", "plan", "walkthrough"];
const DEFAULT_PHASE = "default";
const FINAL_PHASE = "final";
const STAGE_LABEL = {
  prd: "PRD",
  architecture: "Architecture",
  design: "Design",
  plan: "Plan",
  build: "Build",
  walkthrough: "Walkthroughs"
};
function findDoc(row, stage) {
  return row.documents.find((d) => d.stage === stage && d.kind !== "interview");
}
function findInterview(row) {
  return row.documents.find((d) => d.kind === "interview");
}
function priorStageApproved(row, stage) {
  var _a, _b, _c;
  if (stage === "prd")
    return true;
  if (stage === "design")
    return ((_a = findDoc(row, "prd")) == null ? void 0 : _a.status) === "approved";
  if (stage === "architecture")
    return ((_b = findDoc(row, "prd")) == null ? void 0 : _b.status) === "approved";
  if (stage === "plan") {
    if (((_c = findDoc(row, "architecture")) == null ? void 0 : _c.status) !== "approved")
      return false;
    const design = findDoc(row, "design");
    if (design && design.status !== "approved")
      return false;
    return true;
  }
  return true;
}
function DocCellView({ doc, onOpen }) {
  return createVNode("button", {
    type: "button",
    className: `card card--button${doc.stale ? " card--stale" : ""}`,
    onClick: () => onOpen(doc.id),
    title: doc.id,
    children: [
      createVNode("span", { className: "card__title", children: doc.title }),
      createVNode("span", { className: "card__badges", children: [
        createVNode("span", { className: `badge badge--${doc.status}`, children: doc.status }),
        doc.stale && createVNode("span", { className: "badge badge--stale", children: "⚠ stale" }),
        createVNode("span", { className: "badge badge--meta", children: [
          "v",
          doc.version
        ] })
      ] })
    ]
  });
}
function LockedCell({ stage }) {
  return createVNode("div", { className: "card card--locked", children: [
    createVNode("span", { className: "card__locked-label", children: [
      STAGE_LABEL[stage],
      " locked"
    ] }),
    createVNode("span", { className: "card__locked-sub", children: "prior stage not approved" })
  ] });
}
function EmptyCell({ stage, ready }) {
  const slash = `/specmanager-${stage}`;
  const onCopy = (e) => {
    var _a;
    e.stopPropagation();
    void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(slash));
  };
  return createVNode("div", { className: `card card--empty${ready ? " card--ready" : ""}`, children: [
    createVNode("span", { className: "card__empty-label", children: ready ? "Generate" : STAGE_LABEL[stage] }),
    ready ? createVNode("button", { type: "button", className: "card__empty-cmd", onClick: onCopy, title: "copy to clipboard", children: slash }) : createVNode("span", { className: "card__empty-sub", children: "—" })
  ] });
}
function OptionalDesignCell({ ready }) {
  const slash = "/specmanager-design";
  const onCopy = (e) => {
    var _a;
    e.stopPropagation();
    void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(slash));
  };
  if (!ready) {
    return createVNode("div", { className: "card card--empty card--optional", children: [
      createVNode("span", { className: "card__empty-label", children: "Design" }),
      createVNode("span", { className: "card__empty-sub", children: "optional · PRD not approved" })
    ] });
  }
  return createVNode("div", { className: "card card--empty card--optional card--optional-ready", children: [
    createVNode("span", { className: "card__empty-label", children: "Design" }),
    createVNode("span", { className: "card__optional-tag", children: "optional" }),
    createVNode("button", { type: "button", className: "card__empty-cmd", onClick: onCopy, title: "copy to clipboard", children: slash })
  ] });
}
function BuildCell({ tasks, row, onOpen }) {
  var _a, _b, _c, _d, _e;
  if (tasks.total === 0) {
    const planApproved = ((_a = findDoc(row, "plan")) == null ? void 0 : _a.status) === "approved";
    return createVNode("button", {
      type: "button",
      className: `card card--empty${planApproved ? " card--ready" : ""}`,
      onClick: () => onOpen(row.id, row.title),
      children: [
        createVNode("span", { className: "card__empty-label", children: "Build" }),
        createVNode("span", { className: "card__empty-sub", children: planApproved ? "no tasks yet · click to add" : "plan not approved" })
      ]
    });
  }
  const donePct = Math.round(tasks.done / Math.max(1, tasks.total) * 100);
  const inProgressPct = Math.round(tasks.in_progress / Math.max(1, tasks.total) * 100);
  const nextPhase = (_b = row.phases) == null ? void 0 : _b.find((p) => p.status !== "done" && p.status !== "empty");
  const slash = nextPhase ? `/specmanager-build ${row.id} next` : null;
  const onCopy = (e) => {
    var _a2;
    e.stopPropagation();
    if (slash)
      void ((_a2 = navigator.clipboard) == null ? void 0 : _a2.writeText(slash));
  };
  const multiPhase = (((_c = row.phases) == null ? void 0 : _c.length) ?? 0) > 1 || ((_e = (_d = row.phases) == null ? void 0 : _d[0]) == null ? void 0 : _e.name) && row.phases[0].name !== DEFAULT_PHASE;
  return createVNode("button", {
    type: "button",
    className: "card card--build card--button",
    onClick: () => onOpen(row.id, row.title),
    children: [
      createVNode("span", { className: "card__title", children: "Build" }),
      createVNode("div", { className: "bar", children: [
        createVNode("div", { className: "bar__seg bar__seg--done", style: { width: `${donePct}%` } }),
        createVNode("div", { className: "bar__seg bar__seg--prog", style: { width: `${inProgressPct}%` } })
      ] }),
      createVNode("span", { className: "card__build-counts", children: [
        createVNode("span", { children: [
          tasks.done,
          "/",
          tasks.total,
          " done"
        ] }),
        multiPhase && row.phases && createVNode("span", { children: [
          "· phases ",
          row.phases.filter((p) => p.status === "done").length,
          "/",
          row.phases.length
        ] }),
        tasks.in_progress > 0 && createVNode("span", { children: [
          "· ",
          tasks.in_progress,
          " in progress"
        ] }),
        tasks.blocked > 0 && createVNode("span", { className: "card__build-blocked", children: [
          "· 🚫 ",
          tasks.blocked,
          " blocked"
        ] })
      ] }),
      slash && createVNode("span", {
        className: "card__build-exec",
        onClick: onCopy,
        title: "copy /specmanager-build next slash command",
        children: [
          "▶ ",
          slash
        ]
      })
    ]
  });
}
function PhaseWalkthroughCard({ phase, row, onOpen }) {
  const doc = phase.walkthroughId ? row.documents.find((d) => d.id === phase.walkthroughId) : void 0;
  if (doc) {
    return createVNode("button", {
      type: "button",
      className: `card card--button card--sub${doc.stale ? " card--stale" : ""}`,
      onClick: () => onOpen(doc.id),
      title: doc.id,
      children: [
        createVNode("span", { className: "card__sub-label", children: [
          "Phase ",
          phase.name
        ] }),
        createVNode("span", { className: "card__badges", children: [
          createVNode("span", { className: `badge badge--${doc.status}`, children: doc.status }),
          doc.stale && createVNode("span", { className: "badge badge--stale", children: "⚠ stale" })
        ] })
      ]
    });
  }
  const ready = phase.status === "done";
  const slash = `/specmanager-walkthrough ${row.id} ${phase.name}`;
  const onCopy = (e) => {
    var _a;
    e.stopPropagation();
    void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(slash));
  };
  return createVNode("div", { className: `card card--sub card--empty${ready ? " card--ready" : " card--locked"}`, children: [
    createVNode("span", { className: "card__sub-label", children: [
      "Phase ",
      phase.name
    ] }),
    ready ? createVNode("button", { type: "button", className: "card__empty-cmd", onClick: onCopy, title: "copy to clipboard", children: slash }) : createVNode("span", { className: "card__locked-sub", children: [
      phase.doneCount,
      "/",
      phase.taskCount,
      " tasks done"
    ] })
  ] });
}
function FinalWalkthroughCard({ row, onOpen }) {
  const phases = row.phases ?? [];
  const finalDoc = row.documents.find((d) => d.stage === "walkthrough" && d.phase === FINAL_PHASE);
  if (finalDoc) {
    return createVNode("button", {
      type: "button",
      className: `card card--button card--sub card--final${finalDoc.stale ? " card--stale" : ""}`,
      onClick: () => onOpen(finalDoc.id),
      title: finalDoc.id,
      children: [
        createVNode("span", { className: "card__sub-label", children: "★ Feature roll-up" }),
        createVNode("span", { className: "card__badges", children: [
          createVNode("span", { className: `badge badge--${finalDoc.status}`, children: finalDoc.status }),
          finalDoc.stale && createVNode("span", { className: "badge badge--stale", children: "⚠ stale" })
        ] })
      ]
    });
  }
  const missing = phases.filter((p) => p.walkthroughStatus !== "approved").map((p) => p.name);
  const ready = phases.length > 0 && missing.length === 0;
  const slash = `/specmanager-walkthrough ${row.id} final`;
  const onCopy = (e) => {
    var _a;
    e.stopPropagation();
    if (ready)
      void ((_a = navigator.clipboard) == null ? void 0 : _a.writeText(slash));
  };
  const tooltip = ready ? "all phase walkthroughs approved — ready to draft" : missing.length > 0 ? `awaiting approval: ${missing.map((m) => `phase ${m}`).join(", ")}` : "no phases yet";
  return createVNode("div", {
    className: `card card--sub card--final card--empty${ready ? " card--ready" : " card--locked"}`,
    title: tooltip,
    children: [
      createVNode("span", { className: "card__sub-label", children: "★ Feature roll-up" }),
      ready ? createVNode("button", { type: "button", className: "card__empty-cmd", onClick: onCopy, title: "copy to clipboard", children: slash }) : createVNode("span", { className: "card__locked-sub", children: missing.length > 0 ? `${missing.length} phase(s) pending` : "no phases yet" })
    ]
  });
}
function WalkthroughCell({ row, onOpenDoc }) {
  const phases = row.phases ?? [];
  if (phases.length === 0) {
    if (!priorStageApproved(row, "walkthrough"))
      return createVNode(LockedCell, { stage: "walkthrough" });
    return createVNode(EmptyCell, { stage: "walkthrough", ready: false });
  }
  const showFinal = phases.length > 1;
  return createVNode("div", { className: "card card--walkthroughs", children: [
    phases.map((p) => createVNode(PhaseWalkthroughCard, { phase: p, row, onOpen: onOpenDoc }, p.name)),
    showFinal && createVNode(FinalWalkthroughCard, { row, onOpen: onOpenDoc })
  ] });
}
function Cell({ row, column, onOpenDoc, onOpenBuild }) {
  var _a;
  if (column === "build")
    return createVNode(BuildCell, { tasks: row.tasks, row, onOpen: onOpenBuild });
  if (column === "walkthrough")
    return createVNode(WalkthroughCell, { row, onOpenDoc });
  const stage = column;
  const doc = findDoc(row, stage);
  if (stage === "prd") {
    const interview = findInterview(row);
    if (interview) {
      return createVNode("div", { className: "cell-stack", children: [
        doc ? createVNode(DocCellView, { doc, onOpen: onOpenDoc }) : createVNode(EmptyCell, { stage: "prd", ready: true }),
        createVNode("button", {
          type: "button",
          className: "chip-interview",
          onClick: () => onOpenDoc(interview.id),
          title: interview.id,
          children: [
            createVNode("span", { className: "ring" }),
            "Interview ",
            createVNode("span", { className: "meta", children: [
              "· v",
              interview.version
            ] })
          ]
        })
      ] });
    }
  }
  if (doc)
    return createVNode(DocCellView, { doc, onOpen: onOpenDoc });
  if (stage === "design") {
    return createVNode(OptionalDesignCell, { ready: ((_a = findDoc(row, "prd")) == null ? void 0 : _a.status) === "approved" });
  }
  if (!priorStageApproved(row, stage))
    return createVNode(LockedCell, { stage });
  return createVNode(EmptyCell, { stage, ready: true });
}
const EVIDENCE_HASH = /^#\/evidence\/([^/]+)\/([^/]+)$/;
function parseEvidenceHash(hash) {
  const m = hash.match(EVIDENCE_HASH);
  if (!m)
    return null;
  try {
    return { featureId: decodeURIComponent(m[1]), phase: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}
function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
function App() {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(null);
  const [lastEvent, setLastEvent] = useState(null);
  const [openDoc, setOpenDoc] = useState(null);
  const [openBuild, setOpenBuild] = useState(null);
  const [mode, setMode] = useMode();
  const [studies, setStudies] = useState(null);
  const [tick, setTick] = useState(0);
  const [focusFeature, setFocusFeature] = useState(null);
  const [openEvidence, setOpenEvidence] = useState(() => parseEvidenceHash(window.location.hash));
  const openFeatureDoc = useCallback((id) => setOpenDoc({ id, source: "feature" }), []);
  const openResearchDoc = useCallback((id) => setOpenDoc({ id, source: "research" }), []);
  const closeDoc = useCallback(() => setOpenDoc(null), []);
  const openBuildFor = useCallback((featureId, title) => {
    setOpenBuild({ featureId, title });
  }, []);
  const closeBuild = useCallback(() => setOpenBuild(null), []);
  const closeEvidence = useCallback(() => {
    setOpenEvidence(null);
    window.history.replaceState(null, "", "#builder");
  }, []);
  useEffect(() => {
    const onHash = () => {
      const next = parseEvidenceHash(window.location.hash);
      if (!next)
        return;
      setMode("builder");
      setOpenBuild(null);
      setOpenEvidence(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [setMode]);
  const showFeature = useCallback((featureId) => {
    setMode("builder");
    setFocusFeature(featureId);
  }, [setMode]);
  const reload = () => {
    fetchBoard().then((b) => {
      setBoard(b);
      setError(null);
    }).catch((err) => setError(err.message));
  };
  useEffect(() => {
    reload();
    let pending = 0;
    const close = openWebSocket((event) => {
      setLastEvent(event.type);
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        reload();
        setTick((t) => t + 1);
      }, 100);
    });
    return () => {
      window.clearTimeout(pending);
      close();
    };
  }, []);
  const needsStudies = mode === "researcher" || !!(board == null ? void 0 : board.features.some((f) => f.origin));
  useEffect(() => {
    if (!needsStudies)
      return;
    fetchStudies().then(setStudies).catch((err) => setError(err.message));
  }, [needsStudies, tick]);
  useEffect(() => {
    var _a;
    if (mode !== "builder" || !focusFeature)
      return;
    (_a = document.getElementById(`feature-${focusFeature}`)) == null ? void 0 : _a.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => setFocusFeature(null), 2e3);
    return () => window.clearTimeout(timer);
  }, [mode, focusFeature]);
  if (error) {
    return createVNode("main", { className: "state state--error", children: [
      createVNode("h1", { children: "SpecManager" }),
      createVNode("p", { children: [
        "Could not reach the board API: ",
        error
      ] })
    ] });
  }
  if (!board)
    return createVNode("main", { className: "state", children: "Loading…" });
  return createVNode("main", { className: "board", children: [
    createVNode("header", { className: "board__header", children: [
      createVNode("div", { children: [
        createVNode("h1", { className: "board__title", children: board.projectName }),
        createVNode("p", { className: "board__subtitle", children: [
          createVNode("span", { children: "SpecManager" }),
          createVNode("span", { className: "board__version", children: [
            "v",
            board.pluginVersion
          ] }),
          createVNode("span", { "aria-hidden": "true", children: "·" }),
          createVNode("a", {
            className: "board__update",
            href: "https://github.com/joanseg/specmanager/releases",
            target: "_blank",
            rel: "noopener noreferrer",
            children: "Check for updates ↗"
          })
        ] })
      ] }),
      createVNode(ModeToggle, { mode, onChange: setMode }),
      createVNode("div", { className: "board__meta", children: [
        createVNode("span", { className: "board__count", children: mode === "builder" ? plural(board.features.length, "feature", "features") : studies ? plural(studies.length, "study", "studies") : "…" }),
        lastEvent && createVNode("span", { className: "board__pulse", children: [
          "· ",
          lastEvent
        ] })
      ] })
    ] }),
    mode === "researcher" ? studies && createVNode(ResearchBoard, { studies, onOpenDoc: openResearchDoc, onShowFeature: showFeature }) : board.features.length === 0 ? createVNode("section", { className: "empty", children: [
      createVNode("p", { children: "No features yet." }),
      createVNode("pre", { children: "/specmanager-prd <title>" })
    ] }) : createVNode("section", {
      className: "grid",
      style: {
        "--grid-cols": `12rem repeat(4, minmax(11rem, 1fr)) 14rem minmax(11rem, 1fr)`
      },
      children: [
        createVNode("div", { className: "grid__corner", children: "Feature" }),
        STAGES.map((c) => createVNode(Fragment, { children: [
          c === "walkthrough" && createVNode("div", { className: "grid__header grid__header--build", children: "Build" }),
          createVNode("div", { className: "grid__header", children: STAGE_LABEL[c] })
        ] }, c)),
        board.features.map((row) => createVNode("div", { className: "row", style: { display: "contents" }, children: [
          createVNode("div", {
            id: `feature-${row.id}`,
            className: `row__label${focusFeature === row.id ? " row__label--focus" : ""}`,
            children: [
              createVNode("strong", { children: row.title }),
              createVNode("small", { children: row.slug }),
              row.origin && createVNode(OriginChip, {
                origin: row.origin,
                study: studies == null ? void 0 : studies.find((s) => s.id === row.origin.studyId),
                onOpen: openResearchDoc
              })
            ]
          }),
          STAGES.map((c) => createVNode(Fragment, { children: [
            c === "walkthrough" && createVNode("div", { className: "row__cell row__cell--build", children: createVNode(Cell, { row, column: "build", onOpenDoc: openFeatureDoc, onOpenBuild: openBuildFor }) }),
            createVNode("div", { className: "row__cell", children: createVNode(Cell, { row, column: c, onOpenDoc: openFeatureDoc, onOpenBuild: openBuildFor }) })
          ] }, c))
        ] }, row.id))
      ]
    }),
    openDoc && createVNode(DocPanel, {
      docId: openDoc.id,
      source: openDoc.source,
      onClose: closeDoc,
      onJumpTo: openDoc.source === "research" ? openResearchDoc : openFeatureDoc
    }, openDoc.source),
    openBuild && createVNode(BuildPanel, {
      featureId: openBuild.featureId,
      featureTitle: openBuild.title,
      onClose: closeBuild
    }),
    openEvidence && createVNode(EvidencePanel, {
      featureId: openEvidence.featureId,
      phase: openEvidence.phase,
      feature: board.features.find((f) => f.id === openEvidence.featureId),
      onClose: closeEvidence,
      onOpenBuild: () => {
        const f = board.features.find((x) => x.id === openEvidence.featureId);
        closeEvidence();
        if (f)
          openBuildFor(f.id, f.title);
      }
    }, `${openEvidence.featureId}/${openEvidence.phase}`)
  ] });
}
const root = document.getElementById("root");
if (!root)
  throw new Error("missing #root");
createRoot(root).render(createVNode(React.StrictMode, { children: createVNode(App, {}) }));
