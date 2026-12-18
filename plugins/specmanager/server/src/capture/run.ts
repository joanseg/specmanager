// The web capture loop: for each state reach it, then screenshot every theme
// and width at scale factor 1 into the list's folder.

import fs from "node:fs";
import path from "node:path";

import type { CapturePage } from "./chrome.js";
import { cellFileName, type CaptureList } from "./list.js";
import { mediaFeatures, stableShot } from "./settle.js";
import { describeStep, runStep, type StepContext } from "./steps.js";

/** One cell's outcome: captured (`error` null) or failed with a value-free reason. */
export interface CellResult {
  state: string;
  theme: string;
  width: string;
  file: string;
  error: string | null;
  /** Captured, but no two frames matched; the reviewer treats it as changed. */
  unstable: boolean;
}

const EMULATED_THEMES = ["light", "dark"];

/** Problems a web list has that the schema cannot see: widths and theme names. */
export function webListProblems(list: CaptureList): string[] {
  const out: string[] = [];
  for (const w of list.widths) {
    if (!/^[1-9]\d*$/.test(w)) out.push(`width "${w}" is not a whole number of CSS pixels`);
  }
  if (!list.themeSteps) {
    for (const t of list.themes) {
      if (!EMULATED_THEMES.includes(t)) out.push(`theme "${t}" needs themeSteps; only light and dark are emulated`);
    }
  }
  return out;
}

/** The viewport height for `width`: the list's, else 844 under 600 wide, else 900. */
export function viewportHeight(list: CaptureList, width: number): number {
  return list.viewportHeight ?? (width < 600 ? 844 : 900);
}

async function setViewport(page: CapturePage, list: CaptureList, width: string): Promise<void> {
  const w = Number(width);
  await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: viewportHeight(list, w), deviceScaleFactor: 1, mobile: false });
}

/** Emulate `prefers-color-scheme`, or run the theme's own steps when the list has `themeSteps`. */
async function applyTheme(ctx: StepContext, list: CaptureList, theme: string, log: (line: string) => void): Promise<void> {
  if (!list.themeSteps) {
    await ctx.page.send("Emulation.setEmulatedMedia", { features: mediaFeatures(theme) });
    return;
  }
  for (const step of list.themeSteps[theme] ?? []) {
    log(`    ${theme}: ${describeStep(step)}`);
    await runStep(step, ctx);
  }
}

/**
 * Capture every cell of `list` into `dir`. A state whose step fails marks its
 * remaining cells failed and the run goes on.
 */
export async function captureList(
  list: CaptureList,
  dir: string,
  ctx: StepContext,
  log: (line: string) => void
): Promise<CellResult[]> {
  const results: CellResult[] = [];
  for (const state of list.states) {
    const cells: CellResult[] = list.themes.flatMap((theme) =>
      list.widths.map((width) => ({ state: state.id, theme, width, file: cellFileName(state.id, theme, width), error: "not reached", unstable: false }))
    );
    results.push(...cells);
    log(`state ${state.id}`);
    try {
      await ctx.page.send("Emulation.setEmulatedMedia", { features: mediaFeatures(null) });
      await setViewport(ctx.page, list, list.widths[0]!);
      for (const step of state.steps) {
        log(`  ${describeStep(step)}`);
        await runStep(step, ctx);
      }
      for (const cell of cells) {
        if (cell.width === list.widths[0]) await applyTheme(ctx, list, cell.theme, log);
        await setViewport(ctx.page, list, cell.width);
        const shot = await stableShot(ctx.page, async () => {
          const r = await ctx.page.send("Page.captureScreenshot", { format: "png" });
          return Buffer.from(String(r.data), "base64");
        });
        fs.writeFileSync(path.join(dir, cell.file), shot.png);
        cell.error = null;
        cell.unstable = !shot.stable;
      }
    } catch (err) {
      const why = (err as Error).message;
      for (const c of cells) if (c.error !== null) c.error = why;
      log(`  failed: ${why}`);
    }
  }
  return results;
}
