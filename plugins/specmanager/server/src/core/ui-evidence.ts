// Reviewer UI check evidence: parse the plan's `**UI check:**` block into a
// capture matrix, name evidence run folders, validate the reviewer's manifest
// and compute coverage. Logic only — mcp.ts, board-server.ts and prompts call it.

import fs from "node:fs/promises";
import { statSync } from "node:fs";
import path from "node:path";
import { getSpecSlice, kebabSlug } from "./spec-slice.js";
import { evidenceDir, projectRoot } from "./paths.js";
import { findFeatureById } from "./features.js";
import { listPhases } from "./phases.js";
import { UiEvidenceManifestSchema } from "./types.js";
import { carryProblems, evidenceReferences, fillCarried, lookProblems, previousRun } from "./evidence-carry.js";
import type {
  UiCheck,
  UiCheckState,
  UiEvidenceCell,
  UiEvidenceManifest,
  UiIssue,
} from "./types.js";

export const RUN_RE = /^r([1-9]\d*)$/;
export const PNG_RE = /^[a-z0-9][a-z0-9._-]*\.png$/;

const HEADER_RE = /^\s*(?:[-*]\s+)?\*\*UI check:\*\*\s*(.*)$/i;
const BULLET_RE = /^\s*[-*]\s+\*\*(States|Themes|Widths|Devices|Narrowed):\*\*\s*(.*)$/i;

/** Split a comma list, dropping backticks, a trailing `px` and empty entries. */
function list(text: string): string[] {
  return text
    .split(",")
    .map((s) => s.replace(/`/g, "").trim().replace(/^(\d+)\s*px$/i, "$1"))
    .filter(Boolean);
}

/**
 * Parse one `States` item: `` `id` (mockup N; how to reach it; zoom) ``.
 * The `mockup N` part sets `mockupScreen`; a part equal to `zoom` (any case)
 * sets `zoom` (R17); the rest of the parenthetical is `reach`.
 */
function parseState(item: string): UiCheckState | null {
  const text = item.trim();
  if (!text) return null;
  const idMatch = text.match(/`([^`]+)`/);
  const paren = text.match(/\((.*)\)\s*$/);
  const outside = text
    .replace(/`[^`]*`/, "")
    .replace(/\(.*\)\s*$/, "")
    .trim();
  const id = idMatch ? idMatch[1]!.trim() : kebabSlug(outside);
  if (!id) return null;

  let mockupScreen: number | null = null;
  let zoom = false;
  const reachParts: string[] = [];
  for (const part of paren ? paren[1]!.split(";") : []) {
    const p = part.trim();
    const m: RegExpMatchArray | null =
      mockupScreen === null ? p.match(/^mockup\s+(\d+)\b/i) : null;
    if (m) mockupScreen = Number(m[1]);
    else if (p.toLowerCase() === "zoom") zoom = true;
    else if (p) reachParts.push(p);
  }
  return {
    id,
    label: idMatch && outside ? outside : id,
    mockupScreen,
    reach: reachParts.length ? reachParts.join("; ") : null,
    zoom,
  };
}

/**
 * Parse a plan phase section's `**UI check:**` block.
 *
 * Header `**UI check:** <platform> — <launch>`, then optional bullets
 * `States` (items split by ` · `), `Themes`, `Widths` or `Devices` (comma lists)
 * and `Narrowed`. No recognised bullet ⇒ a legacy one-line check: `matrix: null`,
 * `cells: []`. No header ⇒ null. Never throws; reflects the block, never enforces defaults.
 */
export function parseUiCheck(planSection: string | null): UiCheck | null {
  if (!planSection) return null;
  const lines = planSection.split("\n");
  const at = lines.findIndex((l) => HEADER_RE.test(l));
  if (at === -1) return null;

  const header = lines[at]!.match(HEADER_RE)![1]!.trim();
  const dash = header.indexOf("—");
  const platform = (dash === -1 ? header.split(/\s+/)[0]! : header.slice(0, dash))
    .trim()
    .toLowerCase();
  const launch = (dash === -1 ? header.slice(platform.length) : header.slice(dash + 1)).trim();

  const bullets: Record<string, string> = {};
  for (const line of lines.slice(at + 1)) {
    const m = line.match(BULLET_RE);
    if (!m) break;
    bullets[m[1]!.toLowerCase()] = m[2]!.trim();
  }

  if (Object.keys(bullets).length === 0) {
    return { platform, launch, matrix: null, cells: [] };
  }

  const states = (bullets.states ?? "")
    .split(" · ")
    .map(parseState)
    .filter((s): s is UiCheckState => s !== null);
  const themes = list(bullets.themes ?? "");
  const widths = list(bullets.widths ?? bullets.devices ?? "");
  const narrowed = bullets.narrowed || null;

  const cells = states.flatMap((s) =>
    themes.flatMap((theme) => widths.map((width) => ({ state: s.id, theme, width })))
  );
  return { platform, launch, matrix: { states, themes, widths, narrowed }, cells };
}

/**
 * Name the phase's next evidence run: `r<max+1>` over every existing `r<n>`
 * folder, with or without a manifest (a crashed run still uses its number).
 * Does not create the folder — the reviewer `mkdir -p`s it. Throws on an unknown feature.
 */
export async function nextEvidenceRun(
  featureId: string,
  phase: string,
  root = projectRoot()
): Promise<{ run: string; dir: string }> {
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`Unknown feature: ${featureId}`);
  const base = evidenceDir(feature.slug, phase, root);
  const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
  const max = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name.match(RUN_RE))
    .reduce((n, m) => (m ? Math.max(n, Number(m[1])) : n), 0);
  const run = `r${max + 1}`;
  return { run, dir: path.join(base, run) };
}

/** Why `name` is not a PNG present in `runDir`, or null when it is. */
function pngProblem(name: string, runDir: string): string | null {
  if (!PNG_RE.test(name)) return `"${name}" is not a bare lower-case .png file name`;
  const isFile = (() => {
    try {
      return statSync(path.join(runDir, name)).isFile();
    } catch {
      return false;
    }
  })();
  return isFile ? null : `"${name}" is not in the run folder`;
}

/**
 * Validate the reviewer's manifest for the run folder `runDir`. Throws, listing
 * every problem, on a schema error, a run name that isn't the folder's, a cell
 * that is neither captured nor `uncaptured` (or both), a captured cell with no
 * `reached`, or any `screenshot`/`image` that is not a bare PNG name present in `runDir`.
 */
export function validateManifest(raw: unknown, runDir: string): UiEvidenceManifest {
  const parsed = UiEvidenceManifestSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid UI evidence manifest: ${parsed.error.message}`);
  }
  const m = parsed.data;
  const problems: string[] = [];
  if (m.run !== path.basename(runDir)) {
    problems.push(`run "${m.run}" does not match the run folder "${path.basename(runDir)}"`);
  }
  for (const c of m.cells) {
    const where = `cell ${c.state}/${c.theme}/${c.width}`;
    if (c.screenshot !== null && c.uncaptured !== null) {
      problems.push(`${where}: uncaptured cells must have screenshot null`);
    } else if (c.screenshot === null && c.uncaptured === null) {
      problems.push(`${where}: needs a screenshot or an uncaptured reason`);
    }
    if (c.screenshot !== null) {
      if (c.reached === null) problems.push(`${where}: a captured cell must say how it was reached`);
      const p = pngProblem(c.screenshot, runDir);
      if (p) problems.push(`${where}: ${p}`);
    }
  }
  for (const mk of m.mockups) {
    const p = mk.image === null ? null : pngProblem(mk.image, runDir);
    if (p) problems.push(`mockup ${mk.screen}: ${p}`);
  }
  if (problems.length) throw new Error(`Invalid UI evidence manifest: ${problems.join("; ")}`);
  return m;
}

export interface UiCoverage {
  complete: boolean;
  missingCells: UiCheck["cells"];
  uncaptured: UiEvidenceCell[];
  blocking: UiIssue[];
  conflicts: UiIssue[];
}

/**
 * Hold a manifest to the parsed UI check (R7, R8).
 *
 * `missingCells`: expected cells absent from the manifest. `uncaptured`: manifest
 * cells with no screenshot. `complete`: every expected cell has a screenshot — or,
 * for a legacy check with no cells, at least one screenshot exists. `blocking`:
 * high/medium `mismatch` issues; `conflicts`: `spec-conflict` issues. Low and taste never block.
 */
export function coverage(check: UiCheck, m: UiEvidenceManifest): UiCoverage {
  const key = (c: { state: string; theme: string; width: string }) =>
    `${c.state}\u0000${c.theme}\u0000${c.width}`;
  const byKey = new Map(m.cells.map((c) => [key(c), c]));
  const missingCells = check.cells.filter((c) => !byKey.has(key(c)));
  const uncaptured = m.cells.filter((c) => c.screenshot === null);
  const captured = (c: UiCheck["cells"][number]) => (byKey.get(key(c))?.screenshot ?? null) !== null;
  const complete =
    check.cells.length > 0
      ? check.cells.every(captured)
      : m.cells.some((c) => c.screenshot !== null);
  const issues = m.cells.flatMap((c) => c.issues);
  return {
    complete,
    missingCells,
    uncaptured,
    blocking: issues.filter((i) => i.kind === "mismatch" && i.severity !== "low"),
    conflicts: issues.filter((i) => i.kind === "spec-conflict"),
  };
}

export const MANIFEST_FILE = "manifest.json";

/**
 * Persist a reviewer manifest as `<run>/manifest.json` and hold it to the
 * phase's parsed UI check. The only writer of `manifest.json` (R9).
 *
 * In order (R13): find the previous recorded run; fill each carried stub from
 * it (`fillCarried`); validate; refuse bad carries (`carryProblems`) and bad
 * looks (`lookProblems`), listing every problem; stamp `references`; write.
 * Throws on an unknown feature or phase, a malformed run name, a manifest
 * naming another feature/phase/run, or any refusal. A phase with no UI check
 * block is held to the legacy rule (no expected cells, no look rule).
 * Returns coverage plus `carried`, the number of carried cells.
 */
export async function recordUiEvidence(
  input: { featureId: string; phase: string; run: string; manifest: unknown },
  root = projectRoot()
): Promise<{ path: string; carried: number } & UiCoverage> {
  const { featureId, phase, run } = input;
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`Unknown feature: ${featureId}`);
  const slice = await getSpecSlice(featureId, phase, root);
  if (!slice) throw new Error(`Unknown phase "${phase}" for ${featureId}`);
  if (!RUN_RE.test(run)) throw new Error(`Invalid run "${run}" — expected r<n>`);

  const runDir = path.join(evidenceDir(feature.slug, phase, root), run);
  const prev = await previousRun(feature.slug, phase, run, root);
  const m = validateManifest(fillCarried(input.manifest, prev?.manifest ?? null), runDir);
  if (m.featureId !== featureId || m.phase !== phase) {
    throw new Error(
      `Invalid UI evidence manifest: names ${m.featureId}/${m.phase}, expected ${featureId}/${phase}`
    );
  }

  const check = parseUiCheck(slice.planSection) ?? {
    platform: m.platform,
    launch: "",
    matrix: null,
    cells: [],
  };
  const references = await evidenceReferences(featureId, phase, root);
  const problems = [...carryProblems(m, prev, runDir, references), ...lookProblems(check, m)];
  if (problems.length) throw new Error(`Invalid UI evidence manifest: ${problems.join("; ")}`);

  const stamped: UiEvidenceManifest = { ...m, references };
  await fs.mkdir(runDir, { recursive: true });
  const file = path.join(runDir, MANIFEST_FILE);
  await fs.writeFile(file, JSON.stringify(stamped, null, 2) + "\n", "utf8");

  const carried = stamped.cells.filter((c) => c.carriedFrom !== undefined).length;
  return { path: file, carried, ...coverage(check, stamped) };
}

/** A run folder's manifest, or null when absent or invalid. */
export async function readManifest(runDir: string): Promise<UiEvidenceManifest | null> {
  try {
    const raw = JSON.parse(await fs.readFile(path.join(runDir, MANIFEST_FILE), "utf8"));
    const parsed = UiEvidenceManifestSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Runs of one phase that have a valid manifest, oldest first. */
async function phaseRuns(
  slug: string,
  phase: string,
  root: string
): Promise<{ run: string; manifest: UiEvidenceManifest }[]> {
  const base = evidenceDir(slug, phase, root);
  const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
  const runs = entries
    .filter((e) => e.isDirectory() && RUN_RE.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const out: { run: string; manifest: UiEvidenceManifest }[] = [];
  for (const run of runs) {
    const manifest = await readManifest(path.join(base, run));
    if (manifest) out.push({ run, manifest });
  }
  return out;
}

/**
 * Evidence runs per phase. Only runs with a manifest are listed (a crashed run
 * leaves PNGs and no manifest). With `phase`, returns that one phase even when
 * it has no runs; without, only phases that have runs. Never throws: an unknown
 * feature or phase yields [].
 */
export async function getUiEvidence(
  featureId: string,
  phase?: string,
  root = projectRoot()
): Promise<{ phase: string; runs: { run: string; manifest: UiEvidenceManifest }[] }[]> {
  try {
    const feature = await findFeatureById(featureId, root);
    if (!feature) return [];
    const names = (await listPhases(featureId, root)).map((p) => p.name);
    if (phase !== undefined) {
      if (!names.includes(phase)) return [];
      return [{ phase, runs: await phaseRuns(feature.slug, phase, root) }];
    }
    const all = await Promise.all(
      names.map(async (p) => ({ phase: p, runs: await phaseRuns(feature.slug, p, root) }))
    );
    return all.filter((p) => p.runs.length > 0);
  } catch {
    return [];
  }
}

/**
 * Resolve a board request for one evidence PNG to its absolute path, or null.
 * Traversal-safe: the slug comes from the feature id (never the URL), the phase
 * must be a known phase, the run must match `r<n>`, the file must be a bare PNG
 * name listed in that run's manifest, exist, and resolve inside the run folder.
 */
export async function resolveEvidenceFile(
  featureId: string,
  phase: string,
  run: string,
  file: string,
  root = projectRoot()
): Promise<string | null> {
  try {
    if (!RUN_RE.test(run) || !PNG_RE.test(file)) return null;
    const feature = await findFeatureById(featureId, root);
    if (!feature) return null;
    const names = (await listPhases(featureId, root)).map((p) => p.name);
    if (!names.includes(phase)) return null;

    const runDir = path.resolve(evidenceDir(feature.slug, phase, root), run);
    const manifest = await readManifest(runDir);
    if (!manifest) return null;
    const named = new Set<string>([
      ...manifest.cells.flatMap((c) => (c.screenshot ? [c.screenshot] : [])),
      ...manifest.mockups.flatMap((mk) => (mk.image ? [mk.image] : [])),
    ]);
    if (!named.has(file)) return null;

    const full = path.resolve(runDir, file);
    if (!full.startsWith(runDir + path.sep)) return null;
    return (await fs.stat(full)).isFile() ? full : null;
  } catch {
    return null;
  }
}
