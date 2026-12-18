// Render each state's contact sheet in Chrome (R14): the cell PNGs and the
// mockup tile embedded as data URIs, set with `Page.setDocumentContent` and
// screenshot at scale factor 1 into `sheet--<state>.png`.

import fs from "node:fs";
import path from "node:path";

import type { CapturePage } from "./chrome.js";
import { LOOK_STATUSES } from "./compare.js";
import { mockupFileName, type CaptureList } from "./list.js";
import type { CellResult } from "./run.js";
import { cellLabel, mockupLabel, pngDimensions, sheetHtml, sheetLayout, type SheetPlan, type SheetTile } from "./sheet.js";
import { evaluate } from "./steps.js";

/** One sheet written, or failed. */
export interface SheetResult {
  state: string;
  file: string;
  theme: string | null;
  width: number;
  height: number;
  scale: number;
  error: string | null;
}

/** A tile for `file` in `dir`, or null when the file is absent or not a PNG. */
function tileFor(dir: string, file: string, label: string): SheetTile | null {
  try {
    return { file, label, ...pngDimensions(fs.readFileSync(path.join(dir, file))) };
  } catch {
    return null;
  }
}

/** Each state's sheet plans, from the PNGs in `dir`. A state with no cell PNG has none. */
export function statePlans(list: CaptureList, cells: CellResult[], dir: string): { state: string; plans: SheetPlan[] }[] {
  return list.states.map((s) => {
    const mockup = typeof s.mockup === "number" ? tileFor(dir, mockupFileName(s.mockup), mockupLabel(s.mockup)) : null;
    const rows = list.themes.map((theme) => ({
      theme,
      tiles: cells
        .filter((c) => c.state === s.id && c.theme === theme && c.error === null)
        .map((c) => tileFor(dir, c.file, cellLabel(c.theme, c.width, c.status)))
        .filter((t): t is SheetTile => t !== null),
    }));
    return { state: s.id, plans: sheetLayout(s.id, mockup, rows) };
  });
}

/** Draw `plan` in the page and save it in `dir`. */
async function renderOne(page: CapturePage, plan: SheetPlan, dir: string): Promise<void> {
  const uri = (file: string): string => `data:image/png;base64,${fs.readFileSync(path.join(dir, file)).toString("base64")}`;
  await page.send("Page.navigate", { url: "about:blank" });
  await page.send("Emulation.setDeviceMetricsOverride", { width: plan.width, height: plan.height, deviceScaleFactor: 1, mobile: false });
  const tree = await page.send("Page.getFrameTree");
  const frameId = String((tree.frameTree as { frame: { id: string } }).frame.id);
  await page.send("Page.setDocumentContent", { frameId, html: sheetHtml(plan, uri) });
  await evaluate(page, "Promise.all([...document.images].map((i) => i.decode()))");
  const clip = { x: 0, y: 0, width: plan.width, height: plan.height, scale: 1 };
  const r = await page.send("Page.captureScreenshot", { format: "png", clip });
  fs.writeFileSync(path.join(dir, plan.file), Buffer.from(String(r.data), "base64"));
}

/** Render every state's sheets into `dir`. A failed sheet is reported; the rest go on. */
export async function renderSheets(
  page: CapturePage,
  list: CaptureList,
  cells: CellResult[],
  dir: string,
  log: (line: string) => void
): Promise<SheetResult[]> {
  const out: SheetResult[] = [];
  for (const { state, plans } of statePlans(list, cells, dir)) {
    for (const plan of plans) {
      const result: SheetResult = { state, file: plan.file, theme: plan.theme, width: plan.width, height: plan.height, scale: plan.scale, error: null };
      out.push(result);
      try {
        await renderOne(page, plan, dir);
      } catch (err) {
        result.error = (err as Error).message;
        log(`  ${plan.file} failed: ${result.error}`);
      }
    }
  }
  return out;
}

/**
 * The files the reviewer must view (R10) for `states`: their written sheets,
 * or, for a state with none, its captured cell PNGs that need a look.
 */
export function filesToView(states: string[], sheets: SheetResult[], cells: CellResult[]): string[] {
  const needsLook = (c: CellResult): boolean => c.status !== null && LOOK_STATUSES.includes(c.status);
  return states.flatMap((s) => {
    const written = sheets.filter((x) => x.state === s && x.error === null).map((x) => x.file);
    if (written.length) return written;
    return cells.filter((c) => c.state === s && c.error === null && needsLook(c)).map((c) => c.file);
  });
}
