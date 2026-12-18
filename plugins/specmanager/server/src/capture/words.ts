// Each cell's visible words (R4): the page's `innerText`, less the mockup
// screen's exempt strings (each removed once), counted by core's `countWords`.

import fs from "node:fs";

import { countWords, screenWordCounts } from "../core/word-budget.js";
import type { CapturePage } from "./chrome.js";
import { evaluate } from "./steps.js";

/** Collapse runs of whitespace to one space and trim. */
function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Words in `text` after removing the first occurrence of each `exempt` string. */
export function visibleWords(text: string, exempt: string[]): number {
  let t = squash(text);
  for (const e of exempt.map(squash).filter(Boolean)) {
    const at = t.indexOf(e);
    if (at !== -1) t = `${t.slice(0, at)} ${t.slice(at + e.length)}`;
  }
  return countWords(t);
}

/** Screen number → its exempt strings, read from the Design doc file. */
export function exemptByScreen(file: string): Map<number, string[]> {
  return new Map(screenWordCounts(fs.readFileSync(file, "utf8")).map((s) => [s.n, s.exempt]));
}

/** The page's visible text: `document.body.innerText`. */
export async function pageText(page: CapturePage): Promise<string> {
  return String((await evaluate(page, "document.body ? document.body.innerText : ''")) ?? "");
}
