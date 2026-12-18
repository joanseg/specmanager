// Capture stability: a page is settled before each screenshot, so two runs of
// an unchanged screen write the same bytes.

import type { CapturePage } from "./chrome.js";
import { evaluate } from "./steps.js";

/** Time between frames while waiting for two to match. */
export const FRAME_GAP_MS = 150;

/** Frames taken at most before a cell is reported `unstable`. */
export const MAX_FRAMES = 5;

/**
 * In-page settle: wait for fonts, finish every finite animation, cancel every
 * endless one, and hide the text caret.
 */
const SETTLE = `(async () => {
  await document.fonts.ready;
  if (!document.getElementById("__sm_settle")) {
    const s = document.createElement("style");
    s.id = "__sm_settle";
    s.textContent = "*, *::before, *::after { caret-color: transparent !important; }";
    (document.head || document.documentElement).appendChild(s);
  }
  for (const a of document.getAnimations()) {
    const t = a.effect ? a.effect.getComputedTiming() : null;
    if (t && Number.isFinite(t.endTime)) a.finish();
    else a.cancel();
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
})()`;

/** The media features every page gets: reduced motion, and the theme when emulated. */
export function mediaFeatures(theme: string | null): { name: string; value: string }[] {
  const out = [{ name: "prefers-reduced-motion", value: "reduce" }];
  if (theme !== null) out.push({ name: "prefers-color-scheme", value: theme });
  return out;
}

/** Settle the page: fonts, animations, caret. */
export async function settlePage(page: CapturePage): Promise<void> {
  await evaluate(page, SETTLE);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Settle, then take frames `FRAME_GAP_MS` apart until two in a row match, at
 * most `MAX_FRAMES`. The last frame is returned either way; `stable` is false
 * when no two matched.
 */
export async function stableShot(
  page: CapturePage,
  shoot: () => Promise<Buffer>
): Promise<{ png: Buffer; stable: boolean }> {
  await settlePage(page);
  let last = await shoot();
  for (let i = 1; i < MAX_FRAMES; i++) {
    await sleep(FRAME_GAP_MS);
    const next = await shoot();
    if (next.equals(last)) return { png: next, stable: true };
    last = next;
  }
  return { png: last, stable: false };
}
