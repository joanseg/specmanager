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
