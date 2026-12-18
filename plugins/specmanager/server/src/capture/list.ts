// The capture list (`capture-list.json`) the reviewer writes: its schema, the
// refusals beyond the schema, and the cell file names. Pure; no I/O.

import { z } from "zod";

import { kebabSlug } from "../core/spec-slice.js";

/** The list's file name inside the evidence run folder. */
export const CAPTURE_LIST_FILE = "capture-list.json";

/** State ids that would collide with the helper's own file names. */
const RESERVED_STATE_IDS = ["sheet", "mockup"];

const Goto = z.strictObject({ goto: z.string().min(1) });
const Click = z.strictObject({ click: z.string().min(1) });
const Fill = z.strictObject({
  fill: z.string().min(1),
  text: z.string().optional(),
  env: z.string().min(1).optional(),
  totp: z.string().min(1).optional(),
});
const Press = z.strictObject({ press: z.string().min(1) });
const WaitFor = z.strictObject({ waitFor: z.union([z.string().min(1), z.number().int().nonnegative()]) });
const Eval = z.strictObject({ eval: z.string().min(1) });

export const CaptureStepSchema = z.union([Goto, Click, Fill, Press, WaitFor, Eval]);
export type CaptureStep = z.infer<typeof CaptureStepSchema>;

export const CaptureMockSchema = z.strictObject({
  url: z.string().min(1),
  status: z.number().int().min(100).max(599).default(200),
  json: z.unknown().optional(),
  body: z.string().optional(),
  contentType: z.string().optional(),
});
export type CaptureMock = z.infer<typeof CaptureMockSchema>;

export const CaptureStateSchema = z.strictObject({
  id: z.string().min(1),
  mockup: z.number().int().positive().nullable().optional(),
  steps: z.array(CaptureStepSchema).default([]),
  mock: z.array(CaptureMockSchema).default([]),
  fresh: z.boolean().default(false),
  fullPage: z.boolean().default(false),
  byHand: z.boolean().default(false),
});
export type CaptureState = z.infer<typeof CaptureStateSchema>;

const Label = z.union([z.string().min(1), z.number()]).transform(String);

export const CaptureListSchema = z.strictObject({
  platform: z.enum(["web", "ios", "android"]).default("web"),
  baseUrl: z.string().min(1).optional(),
  envFile: z.string().min(1).optional(),
  themes: z.array(Label).min(1),
  widths: z.array(Label).min(1),
  viewportHeight: z.number().int().positive().optional(),
  themeSteps: z.record(z.string(), z.array(CaptureStepSchema)).optional(),
  signIn: z.array(CaptureStepSchema).default([]),
  mockups: z.strictObject({ file: z.string().min(1) }).optional(),
  states: z.array(CaptureStateSchema).min(1),
});
export type CaptureList = z.infer<typeof CaptureListSchema>;

/** One cell the list owes: its labels as written and its PNG file name. */
export interface ListCell {
  state: string;
  theme: string;
  width: string;
  file: string;
}

/** `<state>--<theme>--<width>.png`, each part in lowercase kebab case. */
export function cellFileName(state: string, theme: string, width: string): string {
  return `${kebabSlug(state)}--${kebabSlug(theme)}--${kebabSlug(width)}.png`;
}

/** `mockup--<n>.png` for Design screen `n`. */
export function mockupFileName(n: number): string {
  return `mockup--${n}.png`;
}

/** `sheet--<state>.png`, or `sheet--<state>--<theme>.png` for one theme of a split sheet. */
export function sheetFileName(state: string, theme?: string): string {
  return theme === undefined ? `sheet--${kebabSlug(state)}.png` : `sheet--${kebabSlug(state)}--${kebabSlug(theme)}.png`;
}

/** Every cell of the list, state by state, then theme, then width. */
export function listCells(list: CaptureList): ListCell[] {
  return list.states.flatMap((s) =>
    list.themes.flatMap((theme) =>
      list.widths.map((width) => ({ state: s.id, theme, width, file: cellFileName(s.id, theme, width) }))
    )
  );
}

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

/** True for an `http:` or `https:` URL string. */
function isHttp(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The absolute URL a `goto` opens: an absolute `http(s)` URL as is, or a path
 * resolved under `baseUrl`. Throws for any other scheme or a path with no base.
 */
export function resolveGoto(goto: string, baseUrl: string | undefined): string {
  if (SCHEME_RE.test(goto)) {
    if (!isHttp(goto)) throw new Error(`goto "${goto}" is not an http or https address`);
    return new URL(goto).href;
  }
  if (baseUrl === undefined) throw new Error(`goto "${goto}" is a path but the list has no baseUrl`);
  const href = new URL(goto, baseUrl).href;
  if (!isHttp(href)) throw new Error(`goto "${goto}" does not resolve to an http or https address`);
  return href;
}

/** Every step of the list with where it sits, for checks. */
function allSteps(list: CaptureList): { where: string; step: CaptureStep }[] {
  const out: { where: string; step: CaptureStep }[] = [];
  list.signIn.forEach((step, i) => out.push({ where: `signIn[${i}]`, step }));
  for (const [theme, steps] of Object.entries(list.themeSteps ?? {})) {
    steps.forEach((step, i) => out.push({ where: `themeSteps.${theme}[${i}]`, step }));
  }
  for (const s of list.states) {
    s.steps.forEach((step, i) => out.push({ where: `state ${s.id} steps[${i}]`, step }));
  }
  return out;
}

/** Problems with one step: a bad `goto`, or a `fill` without exactly one source. */
function stepProblems(where: string, step: CaptureStep, list: CaptureList): string[] {
  const out: string[] = [];
  if ("goto" in step) {
    try {
      resolveGoto(step.goto, list.baseUrl);
    } catch (err) {
      out.push(`${where}: ${(err as Error).message}`);
    }
  }
  if ("fill" in step) {
    const sources = [step.text, step.env, step.totp].filter((v) => v !== undefined).length;
    if (sources !== 1) out.push(`${where}: fill needs exactly one of text, env or totp`);
    if ((step.env !== undefined || step.totp !== undefined) && list.envFile === undefined) {
      out.push(`${where}: fill names an env key but the list has no envFile`);
    }
  }
  return out;
}

/** Every problem the schema cannot see. */
function listProblems(list: CaptureList): string[] {
  const out: string[] = [];
  if (list.baseUrl !== undefined && !isHttp(list.baseUrl)) {
    out.push(`baseUrl "${list.baseUrl}" is not an http or https address`);
  }
  for (const s of list.states) {
    if (RESERVED_STATE_IDS.includes(kebabSlug(s.id))) {
      out.push(`state id "${s.id}" is reserved for the helper's own files`);
    }
    if (!kebabSlug(s.id)) out.push(`state id "${s.id}" has no letters or digits`);
    if (list.platform !== "web" && (s.steps.length || s.mock.length)) {
      out.push(`state ${s.id}: a ${list.platform} list carries only id and mockup`);
    }
  }
  if (list.platform !== "web" && (list.signIn.length || list.themeSteps)) {
    out.push(`a ${list.platform} list carries no signIn or themeSteps`);
  }
  const seen = new Map<string, string>();
  for (const c of listCells(list)) {
    const label = `${c.state}/${c.theme}/${c.width}`;
    const first = seen.get(c.file);
    if (first !== undefined) out.push(`cells ${first} and ${label} share the file name ${c.file}`);
    else seen.set(c.file, label);
  }
  for (const { where, step } of allSteps(list)) out.push(...stepProblems(where, step, list));
  return out;
}

/** Parse and check a capture list. Throws, listing every problem. */
export function parseCaptureList(raw: unknown): CaptureList {
  const parsed = CaptureListSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Invalid capture list: ${z.prettifyError(parsed.error).replace(/\n/g, "; ")}`);
  const problems = listProblems(parsed.data);
  if (problems.length) throw new Error(`Invalid capture list: ${problems.join("; ")}`);
  return parsed.data;
}
