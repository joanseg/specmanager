// Carry and look rules for UI check evidence (R11–R13, R16, R19). Decides
// when an unchanged cell may be carried from the previous run, and re-checks
// every carried mark and every look at record time. Logic only.

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { listDocuments } from "./documents.js";
import { fileSha256, lastLooked } from "./evidence-compare.js";
import { designMdPath, evidenceDir, projectRoot } from "./paths.js";
import { planSectionFor } from "./spec-slice.js";
import { parseUiCheck, readManifest } from "./ui-evidence.js";
import type { UiCheck, UiEvidenceManifest } from "./types.js";

/** What a run was checked against: SHA-256 of the Design doc body, DESIGN.md and the parsed UI check. */
export interface EvidenceReferences {
  design: string | null;
  designMd: string | null;
  uiCheck: string;
}

/** A recorded run of the same phase, with its manifest. */
export interface PreviousRun {
  run: string;
  dir: string;
  manifest: UiEvidenceManifest;
}

const RUN_NAME = /^r([1-9]\d*)$/;

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Hash the references a phase's UI check is held to: the feature's Design doc
 * body and `./docs/DESIGN.md` (null when absent), and the phase's parsed
 * `**UI check:**` block (`null` hashed when the phase has none).
 */
export async function evidenceReferences(
  featureId: string,
  phase: string,
  root = projectRoot()
): Promise<EvidenceReferences> {
  const [design] = await listDocuments({ featureId, stage: "design" }, root);
  const designMd = await fs.readFile(designMdPath(root), "utf8").catch(() => null);
  const [plan] = await listDocuments({ featureId, stage: "plan" }, root);
  const check = parseUiCheck(plan ? planSectionFor(plan.body, phase) : null);
  return {
    design: design ? sha256(design.body) : null,
    designMd: designMd === null ? null : sha256(designMd),
    uiCheck: sha256(JSON.stringify(check)),
  };
}

/**
 * The phase's latest run with a valid manifest numbered below `before`
 * (`r<n>`), or null on a first review. Crashed runs (no manifest) are skipped.
 */
export async function previousRun(
  slug: string,
  phase: string,
  before: string,
  root = projectRoot()
): Promise<PreviousRun | null> {
  const limit = Number(before.match(RUN_NAME)?.[1] ?? Infinity);
  const base = evidenceDir(slug, phase, root);
  const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
  const runs = entries
    .filter((e) => e.isDirectory())
    .map((e) => ({ name: e.name, n: Number(e.name.match(RUN_NAME)?.[1] ?? 0) }))
    .filter((r) => r.n > 0 && r.n < limit)
    .sort((a, b) => b.n - a.n);
  for (const r of runs) {
    const dir = path.join(base, r.name);
    const manifest = await readManifest(dir);
    if (manifest) return { run: r.name, dir, manifest };
  }
  return null;
}

/**
 * Why nothing may be carried from `prev`, or null when carrying is allowed:
 * it predates references, a reference changed (mockups, DESIGN.md, UI check
 * block), it holds a spec-conflict, or its platform differs.
 */
export function carryBlock(
  prev: UiEvidenceManifest,
  now: EvidenceReferences,
  platform: string
): string | null {
  const refs = prev.references;
  if (!refs) return `${prev.run} was recorded without references`;
  if (refs.design !== now.design) return `the mockups changed since ${prev.run}`;
  if (refs.designMd !== now.designMd) return `DESIGN.md changed since ${prev.run}`;
  if (refs.uiCheck !== now.uiCheck) return `the UI check block changed since ${prev.run}`;
  if (prev.cells.some((c) => c.issues.some((i) => i.kind === "spec-conflict"))) {
    return `${prev.run} has a spec-conflict`;
  }
  if (prev.platform !== platform) return `the platform changed since ${prev.run} (${prev.platform} → ${platform})`;
  return null;
}

type RawCell = Record<string, unknown>;

const cellKey = (c: { state?: unknown; theme?: unknown; width?: unknown }): string =>
  `${String(c.state)}\u0000${String(c.theme)}\u0000${String(c.width)}`;

/**
 * Complete each carried stub in a raw manifest (R11): a cell with `carriedFrom`
 * gets `mockupScreen`, `reached`, `issues` and `words` copied from the same cell
 * of `prev`, and `uncaptured: null`. A stub with no matching previous cell is
 * left as sent, for validation and `carryProblems` to refuse. Never mutates `raw`.
 */
export function fillCarried(raw: unknown, prev: UiEvidenceManifest | null): unknown {
  if (prev === null || typeof raw !== "object" || raw === null) return raw;
  const cells = (raw as { cells?: unknown }).cells;
  if (!Array.isArray(cells)) return raw;
  const byKey = new Map(prev.cells.map((c) => [cellKey(c), c]));
  const filled = cells.map((c: unknown) => {
    if (typeof c !== "object" || c === null) return c;
    const cell = c as RawCell;
    if (typeof cell.carriedFrom !== "string") return cell;
    const from = byKey.get(cellKey(cell));
    if (!from) return cell;
    const out: RawCell = {
      ...cell,
      mockupScreen: from.mockupScreen,
      reached: from.reached,
      uncaptured: null,
      issues: from.issues,
    };
    if (from.words !== undefined) out.words = from.words;
    else delete out.words;
    return out;
  });
  return { ...(raw as RawCell), cells: filled };
}

/** True when a cell's issues block (high or medium mismatch) or conflict. */
function blockingOrConflict(cell: UiEvidenceManifest["cells"][number]): boolean {
  return cell.issues.some(
    (i) => i.kind === "spec-conflict" || (i.kind === "mismatch" && i.severity !== "low")
  );
}

/**
 * Every reason a carried cell in `m` is refused (R13): no previous run; carry
 * is off (`carryBlock`); the previous cell is missing or uncaptured; it had a
 * high or medium mismatch or a spec-conflict; its PNG and this run's differ or
 * one is missing; `carriedFrom` is not the run of its last look. Empty ⇒ fine.
 */
export function carryProblems(
  m: UiEvidenceManifest,
  prev: PreviousRun | null,
  runDir: string,
  now: EvidenceReferences
): string[] {
  const carried = m.cells.filter((c) => c.carriedFrom !== undefined);
  if (carried.length === 0) return [];
  const where = (c: { state: string; theme: string; width: string }) => `cell ${c.state}/${c.theme}/${c.width}`;
  if (prev === null) return carried.map((c) => `${where(c)}: carried, but there is no previous run`);
  const block = carryBlock(prev.manifest, now, m.platform);
  if (block !== null) return carried.map((c) => `${where(c)}: carried, but carry is off: ${block}`);

  const byKey = new Map(prev.manifest.cells.map((c) => [cellKey(c), c]));
  const problems: string[] = [];
  for (const c of carried) {
    const at = where(c);
    const before = byKey.get(cellKey(c));
    if (!before || before.screenshot === null) {
      problems.push(`${at}: carried, but ${prev.run} has no captured cell to carry`);
      continue;
    }
    if (blockingOrConflict(before)) {
      problems.push(`${at}: carried, but ${prev.run} found a high or medium mismatch or a spec-conflict on it`);
    }
    const was = fileSha256(path.join(prev.dir, before.screenshot));
    const is = c.screenshot === null ? null : fileSha256(path.join(runDir, c.screenshot));
    if (was === null || is === null) {
      problems.push(`${at}: carried, but a screenshot is missing in this run or ${prev.run}`);
    } else if (was !== is) {
      problems.push(`${at}: carried, but its screenshot differs from ${prev.run}'s`);
    }
    const looked = lastLooked(before, prev.run);
    if (c.carriedFrom !== looked) {
      problems.push(`${at}: carriedFrom "${c.carriedFrom}" should name ${looked}, the run it was last looked at`);
    }
  }
  return problems;
}

/**
 * Every reason the manifest's looks are refused (R16, R19, R22). Only for a UI
 * check with a matrix (a legacy check has no look rule): a captured cell that
 * is neither carried nor says `look`; `look: "sheet"` on a state the plan
 * flags `zoom`; a cell with both `look` and `carriedFrom`; an uncaptured cell
 * with either. Empty ⇒ fine.
 */
export function lookProblems(check: UiCheck, m: UiEvidenceManifest): string[] {
  if (check.matrix === null) return [];
  const zoomed = new Set(check.matrix.states.filter((s) => s.zoom).map((s) => s.id));
  const problems: string[] = [];
  for (const c of m.cells) {
    const at = `cell ${c.state}/${c.theme}/${c.width}`;
    const carried = c.carriedFrom !== undefined;
    if (c.screenshot === null) {
      if (c.look !== undefined || carried) problems.push(`${at}: an uncaptured cell has no look and is not carried`);
    } else if (carried && c.look !== undefined) {
      problems.push(`${at}: a cell is either looked at or carried, not both`);
    } else if (!carried && c.look === undefined) {
      problems.push(`${at}: say how you looked at it (look: "sheet" or "full") or carry it`);
    } else if (c.look === "sheet" && zoomed.has(c.state)) {
      problems.push(`${at}: the plan flags state "${c.state}" zoom, so look at it full size`);
    }
  }
  return problems;
}
