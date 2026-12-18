// Mockup tiles (R4): the Design doc's `.sm-screen` sections, captured from the
// doc file itself. The body is set with `Page.setDocumentContent` on a blank
// page, so no `file:` page is ever opened.

import fs from "node:fs";
import path from "node:path";

import type { CapturePage } from "./chrome.js";
import { mockupFileName, type CaptureList } from "./list.js";
import { mediaFeatures, stableShot } from "./settle.js";
import { evaluate } from "./steps.js";

/** The viewport the mockups are laid out in. */
export const MOCKUP_WIDTH = 1280;
export const MOCKUP_HEIGHT = 900;

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;

/** The Design doc file's HTML: its leading YAML frontmatter block removed. */
export function stripFrontmatter(text: string): string {
  return text.replace(FRONTMATTER_RE, "");
}

/** The screen numbers the list's states name, ascending, each once. */
export function namedScreens(list: CaptureList): number[] {
  const all = list.states.map((s) => s.mockup).filter((n): n is number => typeof n === "number");
  return [...new Set(all)].sort((a, b) => a - b);
}

/** One mockup tile's outcome: captured (`error` null) or failed. */
export interface MockupResult {
  n: number;
  file: string;
  error: string | null;
}

/** In-page: the page rect of the nth (1-based) `section.sm-screen`, or null. */
const RECT = (n: number): string => `(() => {
  const el = document.querySelectorAll("section.sm-screen")[${n - 1}];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
})()`;

/** Load `html` into the page as a blank document at the mockup viewport. */
async function loadMockups(page: CapturePage, html: string): Promise<void> {
  await page.send("Page.navigate", { url: "about:blank" });
  await page.send("Emulation.setDeviceMetricsOverride", { width: MOCKUP_WIDTH, height: MOCKUP_HEIGHT, deviceScaleFactor: 1, mobile: false });
  await page.send("Emulation.setEmulatedMedia", { features: mediaFeatures("light") });
  const tree = await page.send("Page.getFrameTree");
  const frameId = String((tree.frameTree as { frame: { id: string } }).frame.id);
  await page.send("Page.setDocumentContent", { frameId, html });
}

/**
 * Capture each screen in `screens` from the Design doc file `file` as
 * `mockup--<n>.png` in `dir`, clipped to the section. A missing screen fails
 * alone; the rest go on.
 */
export async function captureMockups(
  page: CapturePage,
  file: string,
  screens: number[],
  dir: string,
  log: (line: string) => void
): Promise<MockupResult[]> {
  if (!screens.length) return [];
  log(`mockups ${screens.join(", ")}`);
  try {
    await loadMockups(page, stripFrontmatter(fs.readFileSync(file, "utf8")));
  } catch (err) {
    const why = `loading the mockups: ${(err as Error).message}`;
    log(`  failed: ${why}`);
    return screens.map((n) => ({ n, file: mockupFileName(n), error: why }));
  }
  const out: MockupResult[] = [];
  for (const n of screens) {
    const result: MockupResult = { n, file: mockupFileName(n), error: null };
    out.push(result);
    try {
      const rect = (await evaluate(page, RECT(n))) as { x: number; y: number; width: number; height: number } | null;
      if (rect === null) throw new Error(`the Design doc has no screen ${n}`);
      const clip = { x: rect.x, y: rect.y, width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 };
      const shot = await stableShot(page, async () => {
        const r = await page.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip });
        return Buffer.from(String(r.data), "base64");
      });
      fs.writeFileSync(path.join(dir, result.file), shot.png);
    } catch (err) {
      result.error = (err as Error).message;
      log(`  mockup ${n} failed: ${result.error}`);
    }
  }
  return out;
}
