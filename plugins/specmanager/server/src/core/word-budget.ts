// Word budget and style references for minimal UIs (R5, R6).
//
// The owner's answer lives in a marker block in ./docs/DESIGN.md, outside the
// managed design block so syncDesignMd keeps it:
//   <!-- specmanager:style:start -->
//   ## Style references
//   - Word budget: 40
//   - References: none        (or "- References:" then one "  - <ref>" line each)
//   - Recorded: 2026-12-04
//   <!-- specmanager:style:end -->
// No block ⇒ unanswered (references: null). No "Word budget:" ⇒ the default.

import fs from "node:fs/promises";
import { designMdPath, projectRoot } from "./paths.js";
import { syncDesignMd } from "./design-md.js";
import { indexDesignScreens, plainText, SCREEN_RE } from "./spec-slice.js";

export const DEFAULT_WORD_BUDGET = 40;

const START = "<!-- specmanager:style:start -->";
const END = "<!-- specmanager:style:end -->";

export interface StylePrefs {
  path: string;
  references: string[] | "none" | null;
  wordBudget: number;
  budgetSource: "default" | "design-md";
  recordedAt: string | null;
}

interface StyleBlock {
  references: string[] | "none" | null;
  wordBudget: number | null;
  recordedAt: string | null;
}

/** The text between the style markers, or null when there is no block. */
function blockBody(md: string): string | null {
  const s = md.indexOf(START);
  const e = md.indexOf(END);
  if (s === -1 || e === -1 || e <= s) return null;
  return md.slice(s + START.length, e);
}

/** Parse the style block's bullets; any unkeyed bullet is a reference. */
function parseBlock(body: string): StyleBlock {
  const out: StyleBlock = { references: null, wordBudget: null, recordedAt: null };
  const refs: string[] = [];
  let sawReferences = false;
  for (const raw of body.split("\n")) {
    const m = raw.match(/^\s*-\s+(.*\S)\s*$/);
    if (!m) continue;
    const item = m[1]!;
    const budget = item.match(/^Word budget:\s*(\d+)\b/i);
    const refsLine = item.match(/^References:\s*(.*)$/i);
    const recorded = item.match(/^Recorded:\s*(\S+)/i);
    if (budget) {
      const n = Number(budget[1]);
      if (n > 0) out.wordBudget = n;
    } else if (refsLine) {
      sawReferences = true;
      const inline = refsLine[1]!.trim();
      if (/^none$/i.test(inline)) out.references = "none";
      else if (inline) refs.push(inline);
    } else if (recorded) {
      out.recordedAt = recorded[1]!;
    } else {
      refs.push(item);
    }
  }
  if (out.references !== "none" && (sawReferences || refs.length > 0)) out.references = refs;
  return out;
}

function renderBlock(b: { references: string[] | "none"; wordBudget: number; recordedAt: string }): string {
  const lines = [START, "## Style references", `- Word budget: ${b.wordBudget}`];
  if (b.references === "none" || b.references.length === 0) {
    lines.push("- References: none");
  } else {
    lines.push("- References:");
    for (const r of b.references) lines.push(`  - ${r}`);
  }
  lines.push(`- Recorded: ${b.recordedAt}`, END);
  return lines.join("\n");
}

async function readDesignMd(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return null;
  }
}

function toPrefs(file: string, b: StyleBlock | null): StylePrefs {
  return {
    path: file,
    references: b?.references ?? null,
    wordBudget: b?.wordBudget ?? DEFAULT_WORD_BUDGET,
    budgetSource: b?.wordBudget ? "design-md" : "default",
    recordedAt: b?.recordedAt ?? null,
  };
}

/** The owner's style references and the resolved word budget. */
export async function readStylePrefs(root = projectRoot()): Promise<StylePrefs> {
  const file = designMdPath(root);
  const md = await readDesignMd(file);
  const body = md === null ? null : blockBody(md);
  return toPrefs(file, body === null ? null : parseBlock(body));
}

/** Record references and/or a budget; unspecified fields keep their current value. */
export async function writeStylePrefs(
  input: { references?: string[] | "none"; wordBudget?: number },
  root = projectRoot()
): Promise<StylePrefs> {
  const file = designMdPath(root);
  if ((await readDesignMd(file)) === null) await syncDesignMd(root, { mode: "init" });
  const md = (await readDesignMd(file)) ?? "";
  const body = blockBody(md);
  const current = body === null ? null : parseBlock(body);

  const block = renderBlock({
    references: input.references ?? current?.references ?? "none",
    wordBudget: input.wordBudget ?? current?.wordBudget ?? DEFAULT_WORD_BUDGET,
    recordedAt: new Date().toISOString().slice(0, 10),
  });

  let next: string;
  if (body === null) {
    next = `${md.replace(/\s+$/, "")}\n\n${block}\n`;
  } else {
    const s = md.indexOf(START);
    const e = md.indexOf(END) + END.length;
    next = `${md.slice(0, s)}${block}${md.slice(e)}`;
  }
  await fs.writeFile(file, next, "utf8");
  return toPrefs(file, parseBlock(blockBody(next)!));
}

// ---------------------------------------------------------------------------
// Mockup word counts (R3, R4). Regex tag walker, no DOM.

const META_RE = /<meta\b[^>]*>/gi;
const TAG_RE = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g;
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "template"]);
const INLINE = new Set(["a", "abbr", "b", "bdi", "bdo", "code", "em", "i", "kbd", "mark", "q", "s", "small", "span", "strong", "sub", "sup", "time", "u", "var"]);

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
}

function hasFlag(tag: string, name: string): boolean {
  return new RegExp(`\\s${name}(?=[\\s=/>])`, "i").test(tag);
}

/** The budget a mockup declares in `<meta name="sm-word-budget" content="<n>">`, or null. */
export function mockupWordBudget(html: string): number | null {
  for (const m of html.matchAll(META_RE)) {
    if (attr(m[0], "name")?.toLowerCase() !== "sm-word-budget") continue;
    const n = Number((attr(m[0], "content") ?? "").trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
}

/** Words in `text` once tags are dropped and whitespace collapsed (the mockup and helper count). */
export function countWords(text: string): number {
  const t = plainText(text);
  return t ? t.split(" ").length : 0;
}

interface Frame {
  name: string;
  skip: boolean;
  /** The enclosing exempt subtree's text buffer; `owner` flushes it on close. */
  buf: string[] | null;
  owner: boolean;
}

/**
 * Walk one `sm-screen` from just after its open tag until it closes (or `end`).
 * Counted text excludes `[data-sm-exempt]`, `[data-sm-disclosed]` and raw-text
 * elements; each outermost exempt subtree's text is returned in `exempt`.
 */
function walkScreen(html: string, start: number, end: number): { words: number; exempt: string[] } {
  const counted: string[] = [];
  const exempt: string[] = [];
  const stack: Frame[] = [{ name: "section", skip: false, buf: null, owner: false }];
  const top = () => stack[stack.length - 1]!;
  const emit = (text: string) => {
    const f = top();
    if (!f.skip) counted.push(text);
    else f.buf?.push(text);
  };
  const re = new RegExp(TAG_RE.source, "g");
  re.lastIndex = start;
  let pos = start;
  let m: RegExpExecArray | null;
  while (stack.length > 0 && (m = re.exec(html)) && m.index < end) {
    if (!RAW.has(top().name)) emit(html.slice(pos, m.index));
    pos = m.index + m[0].length;
    const [tag, closing, rawName, selfClose] = m;
    if (!rawName) continue;
    const name = rawName.toLowerCase();
    if (RAW.has(top().name) && name !== top().name) continue;
    if (!INLINE.has(name)) emit(" ");
    if (closing) {
      const i = stack.map((f) => f.name).lastIndexOf(name);
      if (i === -1) continue;
      while (stack.length > i) {
        const f = stack.pop()!;
        if (f.owner) {
          const t = plainText(f.buf!.join(""));
          if (t) exempt.push(t);
        }
      }
      continue;
    }
    if (VOID.has(name) || selfClose) continue;
    const parent = top();
    if (parent.skip) stack.push({ name, skip: true, buf: parent.buf, owner: false });
    else if (hasFlag(tag, "data-sm-exempt")) stack.push({ name, skip: true, buf: [], owner: true });
    else if (hasFlag(tag, "data-sm-disclosed")) stack.push({ name, skip: true, buf: null, owner: false });
    else stack.push({ name, skip: false, buf: null, owner: false });
  }
  return { words: countWords(counted.join("")), exempt };
}

/**
 * Per `sm-screen` (numbered as `indexDesignScreens` numbers them): the count of
 * visible words outside `[data-sm-exempt]` and `[data-sm-disclosed]`, and the
 * plain text of each exempt element.
 */
export function screenWordCounts(html: string): { n: number; words: number; exempt: string[] }[] {
  const opens = [...html.matchAll(new RegExp(SCREEN_RE.source, "gi"))];
  return opens.map((m, i) => {
    const start = m.index! + m[0].length;
    const end = opens[i + 1]?.index ?? html.length;
    return { n: i + 1, ...walkScreen(html, start, end) };
  });
}

export interface MockupBudgetCheck {
  wordBudget: number;
  screens: { n: number; title: string; words: number }[];
  /** One `screen <n> "<title>": <w> words > budget <b>` line per screen over budget. */
  over: string[];
}

/** Each screen's count against the mockup's own budget meta; null when it has none. */
export function checkMockupBudget(html: string): MockupBudgetCheck | null {
  const wordBudget = mockupWordBudget(html);
  if (wordBudget === null) return null;
  const titles = indexDesignScreens(html);
  const screens = screenWordCounts(html).map(({ n, words }) => ({ n, title: titles[n - 1]!.title, words }));
  const over = screens
    .filter((s) => s.words > wordBudget)
    .map((s) => `screen ${s.n} "${s.title}": ${s.words} words > budget ${wordBudget}`);
  return { wordBudget, screens, over };
}
