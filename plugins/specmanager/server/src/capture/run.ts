// The web capture loop: for each state reach it, then screenshot every theme
// and width at scale factor 1 into the list's folder.

import fs from "node:fs";
import path from "node:path";

import type { CapturePage } from "./chrome.js";
import { kebabSlug } from "../core/spec-slice.js";
import type { CaptureStatus } from "./compare.js";
import { cellFileName, type CaptureList, type CaptureState, type CaptureStep } from "./list.js";
import { installMocks } from "./mock.js";
import { mediaFeatures, stableShot } from "./settle.js";
import { describeStep, runStep, type StepContext } from "./steps.js";
import { pageText, visibleWords } from "./words.js";

/** One cell's outcome: captured (`error` null) or failed with a value-free reason. */
export interface CellResult {
  state: string;
  theme: string;
  width: string;
  file: string;
  error: string | null;
  /** Captured, but no two frames matched; the reviewer treats it as changed. */
  unstable: boolean;
  /** A `byHand` state's cell: not captured here; `error` is null. */
  byHand: boolean;
  /** The page's visible text when captured, and its word count less the mockup's exempt strings. */
  text: string | null;
  words: number | null;
  /** Against the previous run, set by `compareCells`; null when this run has no PNG for it yet. */
  status: CaptureStatus | null;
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

/** The run's whole-run limit, unless `--timeout` says otherwise. */
export const RUN_SECONDS = 300;

/** Throws once the run's deadline has passed, so no further step or cell starts. */
function checkDeadline(ctx: StepContext): void {
  if (ctx.deadline !== undefined && Date.now() > ctx.deadline) throw new Error("the run's time limit passed");
}

/**
 * `list` narrowed to the states `only` names (by id or its kebab form).
 * Throws listing every name that matches no state.
 */
export function onlyStates(list: CaptureList, only: string[] | null): CaptureList {
  if (only === null) return list;
  const want = new Set(only.map(kebabSlug));
  const unknown = only.filter((o) => !list.states.some((s) => kebabSlug(s.id) === kebabSlug(o)));
  if (unknown.length) throw new Error(`--only names no state ${unknown.map((u) => `"${u}"`).join(", ")}`);
  return { ...list, states: list.states.filter((s) => want.has(kebabSlug(s.id))) };
}

/** Run `steps` in order, logging each without its value. */
async function runSteps(steps: CaptureStep[], ctx: StepContext, log: (line: string) => void, indent = "  "): Promise<void> {
  for (const step of steps) {
    checkDeadline(ctx);
    log(`${indent}${describeStep(step)}`);
    await runStep(step, ctx);
  }
}

/** Sign in once with the list's `signIn` steps. Throws a value-free message. */
export async function signIn(list: CaptureList, ctx: StepContext, log: (line: string) => void): Promise<void> {
  if (!list.signIn.length) return;
  log("sign in");
  await ctx.page.send("Emulation.setEmulatedMedia", { features: mediaFeatures(null) });
  await setViewport(ctx.page, list, list.widths[0]!);
  try {
    await runSteps(list.signIn, ctx, log);
  } catch (err) {
    throw new Error(`sign in: ${(err as Error).message}`);
  }
}

/** Screenshot the viewport, or the whole page when `fullPage`, settled first. */
async function shoot(ctx: StepContext, fullPage: boolean): Promise<{ png: Buffer; stable: boolean }> {
  return stableShot(ctx.page, async () => {
    let params: Record<string, unknown> = { format: "png" };
    if (fullPage) {
      const m = await ctx.page.send("Page.getLayoutMetrics");
      const content = m.cssContentSize as { width: number; height: number };
      const view = m.cssLayoutViewport as { clientWidth: number };
      params = { ...params, captureBeyondViewport: true, clip: { x: 0, y: 0, width: view.clientWidth, height: Math.ceil(content.height), scale: 1 } };
    }
    const r = await ctx.page.send("Page.captureScreenshot", params);
    return Buffer.from(String(r.data), "base64");
  });
}

/** The cells of one state, each not reached yet. */
function stateCells(list: CaptureList, state: CaptureState): CellResult[] {
  return list.themes.flatMap((theme) =>
    list.widths.map((width) => ({
      state: state.id,
      theme,
      width,
      file: cellFileName(state.id, theme, width),
      error: state.byHand ? null : "not reached",
      unstable: false,
      byHand: state.byHand,
      text: null,
      words: null,
      status: null,
    }))
  );
}

/** Reach `state` and capture its cells: once per state, or per cell when `fresh`. */
async function captureState(
  list: CaptureList,
  state: CaptureState,
  cells: CellResult[],
  dir: string,
  ctx: StepContext,
  exempt: string[],
  log: (line: string) => void
): Promise<void> {
  const removeMocks = await installMocks(ctx.page, state.mock);
  try {
    for (const [i, cell] of cells.entries()) {
      checkDeadline(ctx);
      if (state.fresh || i === 0) {
        await ctx.page.send("Emulation.setEmulatedMedia", { features: mediaFeatures(null) });
        await setViewport(ctx.page, list, state.fresh ? cell.width : list.widths[0]!);
        if (state.fresh) log(`  ${cell.theme} · ${cell.width}`);
        await runSteps(state.steps, ctx, log, state.fresh ? "    " : "  ");
      }
      if (state.fresh || cell.width === list.widths[0]) await applyTheme(ctx, list, cell.theme, log);
      await setViewport(ctx.page, list, cell.width);
      const shot = await shoot(ctx, state.fullPage);
      fs.writeFileSync(path.join(dir, cell.file), shot.png);
      cell.text = await pageText(ctx.page);
      cell.words = visibleWords(cell.text, exempt);
      cell.error = null;
      cell.unstable = !shot.stable;
    }
  } finally {
    await removeMocks();
  }
}

/**
 * Capture every cell of `list` into `dir`. A `byHand` state is skipped. A
 * state whose step fails marks its remaining cells failed and the run goes on.
 * `exempt` maps a mockup screen to the strings its word count leaves out.
 */
export async function captureList(
  list: CaptureList,
  dir: string,
  ctx: StepContext,
  log: (line: string) => void,
  exempt: Map<number, string[]> = new Map()
): Promise<CellResult[]> {
  const results: CellResult[] = [];
  for (const state of list.states) {
    const cells = stateCells(list, state);
    results.push(...cells);
    if (state.byHand) {
      log(`state ${state.id}: by hand`);
      continue;
    }
    log(`state ${state.id}`);
    try {
      await captureState(list, state, cells, dir, ctx, exempt.get(state.mockup ?? 0) ?? [], log);
    } catch (err) {
      const why = (err as Error).message;
      for (const c of cells) if (c.error !== null) c.error = why;
      log(`  failed: ${why}`);
    }
  }
  return results;
}

/** Every cell of `list` failed with `why` (a sign-in that did not finish). */
export function failAll(list: CaptureList, why: string): CellResult[] {
  return list.states.flatMap((s) => stateCells(list, s).map((c) => (c.byHand ? c : { ...c, error: why })));
}
