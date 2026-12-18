// Run the list's six steps as protocol calls on the top frame (R2), and
// describe a step without any value in it (R6).

import type { CapturePage } from "./chrome.js";
import { resolveGoto, type CaptureStep } from "./list.js";
import { totp } from "./secrets.js";

/** How long one step may wait, unless the caller says otherwise. */
export const STEP_MS = 10_000;

const POLL_MS = 100;

/** What a step needs beyond the page. */
export interface StepContext {
  page: CapturePage;
  baseUrl?: string;
  env: Record<string, string>;
  stepMs?: number;
  /** Epoch ms after which no further step or cell starts (the run limit). */
  deadline?: number;
}

/** A one-line description that names keys and selectors, never a value. */
export function describeStep(step: CaptureStep): string {
  if ("goto" in step) return `goto ${step.goto}`;
  if ("click" in step) return `click ${step.click}`;
  if ("fill" in step) {
    if (step.env !== undefined) return `fill ${step.fill} ← env ${step.env}`;
    if (step.totp !== undefined) return `fill ${step.fill} ← totp ${step.totp}`;
    return `fill ${step.fill} ← text (${(step.text ?? "").length} chars)`;
  }
  if ("press" in step) return `press ${step.press}`;
  if ("waitFor" in step) return typeof step.waitFor === "number" ? `waitFor ${step.waitFor} ms` : `waitFor ${step.waitFor}`;
  return `eval (${step.eval.length} chars)`;
}

/**
 * In-page finder: `text=<t>` is the deepest visible element whose text holds
 * `t` (an exact match first); anything else is a CSS selector. `action` is
 * `wait` (no side effect), `click` (scroll it to the centre) or `focus`
 * (scroll, focus and select its content). Returns its centre point.
 */
const FIND = `(sel, action) => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const norm = (t) => (t || "").replace(/\\s+/g, " ").trim();
  let el = null;
  if (sel.startsWith("text=")) {
    const want = norm(sel.slice(5));
    const hits = [...document.body.querySelectorAll("*")].filter((e) => visible(e) && norm(e.innerText).includes(want));
    const deepest = hits.filter((e) => !hits.some((o) => o !== e && e.contains(o)));
    el = deepest.find((e) => norm(e.innerText) === want) || deepest[0] || null;
  } else {
    el = document.querySelector(sel);
    if (el && !visible(el)) el = null;
  }
  if (!el) return null;
  if (action !== "wait") el.scrollIntoView({ block: "center", inline: "center" });
  if (action === "focus") {
    el.focus();
    if (typeof el.select === "function") el.select();
    else if (el.isContentEditable) document.execCommand("selectAll");
  }
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}`;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Evaluate `expression` in the top frame; throws on a page exception. */
export async function evaluate(page: CapturePage, expression: string): Promise<unknown> {
  const r = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("the page threw");
  return (r.result as { value?: unknown } | undefined)?.value;
}

/** Wait for `sel` to be visible, run `action` on it; its centre point. */
async function find(ctx: StepContext, sel: string, action: "wait" | "click" | "focus"): Promise<{ x: number; y: number }> {
  const deadline = Date.now() + (ctx.stepMs ?? STEP_MS);
  const expr = `(${FIND})(${JSON.stringify(sel)}, ${JSON.stringify(action)})`;
  for (;;) {
    const at = (await evaluate(ctx.page, expr)) as { x: number; y: number } | null;
    if (at) return at;
    if (Date.now() >= deadline) throw new Error(`no visible ${sel} within ${ctx.stepMs ?? STEP_MS} ms`);
    await sleep(POLL_MS);
  }
}

/** Key names to the codes Chrome needs for a trusted key press. */
const KEYS: Record<string, { code: string; keyCode: number; text?: string }> = {
  Enter: { code: "Enter", keyCode: 13, text: "\r" },
  Tab: { code: "Tab", keyCode: 9 },
  Escape: { code: "Escape", keyCode: 27 },
  Backspace: { code: "Backspace", keyCode: 8 },
  Delete: { code: "Delete", keyCode: 46 },
  Space: { code: "Space", keyCode: 32, text: " " },
  ArrowUp: { code: "ArrowUp", keyCode: 38 },
  ArrowDown: { code: "ArrowDown", keyCode: 40 },
  ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
  ArrowRight: { code: "ArrowRight", keyCode: 39 },
};

async function press(page: CapturePage, key: string): Promise<void> {
  const k = KEYS[key];
  if (!k && key.length !== 1) throw new Error(`unknown key ${key}`);
  const text = k ? k.text : key;
  const base = k
    ? { key: key === "Space" ? " " : key, code: k.code, windowsVirtualKeyCode: k.keyCode }
    : { key, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) };
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...base, ...(text ? { text } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function click(page: CapturePage, x: number, y: number): Promise<void> {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
}

/** The value a `fill` inserts, read from the env file when it names a key. */
function fillValue(step: Extract<CaptureStep, { fill: string }>, env: Record<string, string>): string {
  if (step.text !== undefined) return step.text;
  const key = (step.env ?? step.totp)!;
  const value = env[key];
  if (value === undefined) throw new Error(`env key ${key} is not in the env file`);
  return step.totp !== undefined ? totp(value) : value;
}

/** Navigate and wait for the load event, unless the URL only changes its hash. */
async function goto(ctx: StepContext, target: string): Promise<void> {
  const ms = ctx.stepMs ?? STEP_MS;
  const loaded = ctx.page.once("Page.loadEventFired", ms);
  loaded.catch(() => undefined);
  const r = await ctx.page.send("Page.navigate", { url: resolveGoto(target, ctx.baseUrl) }, ms);
  if (r.errorText) throw new Error(`navigation failed (${String(r.errorText)})`);
  if (r.loaderId) await loaded;
}

/** `work`, or a rejection once `ms` pass. */
async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`did not finish within ${ms} ms`)), ms);
  });
  work.catch(() => undefined);
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** Run one step, within the step limit. Throws a value-free message naming the step. */
export async function runStep(step: CaptureStep, ctx: StepContext): Promise<void> {
  try {
    await within(act(step, ctx), ctx.stepMs ?? STEP_MS);
  } catch (err) {
    throw new Error(`${describeStep(step)}: ${(err as Error).message}`);
  }
}

/** What one step does on the page. */
async function act(step: CaptureStep, ctx: StepContext): Promise<void> {
  if ("goto" in step) await goto(ctx, step.goto);
  else if ("click" in step) {
    const at = await find(ctx, step.click, "click");
    await click(ctx.page, at.x, at.y);
  } else if ("fill" in step) {
    const value = fillValue(step, ctx.env);
    await find(ctx, step.fill, "focus");
    await ctx.page.send("Input.insertText", { text: value });
  } else if ("press" in step) await press(ctx.page, step.press);
  else if ("waitFor" in step) {
    if (typeof step.waitFor === "number") await sleep(step.waitFor);
    else await find(ctx, step.waitFor, "wait");
  } else await evaluate(ctx.page, step.eval);
}

/** Enable the domains the steps listen on. */
export async function preparePage(page: CapturePage): Promise<void> {
  await page.send("Page.enable");
  await page.send("Runtime.enable");
}
