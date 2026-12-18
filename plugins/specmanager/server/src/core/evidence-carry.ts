// Carry and look rules for UI check evidence (R11–R13, R16, R19). Decides
// when an unchanged cell may be carried from the previous run, and re-checks
// every carried mark and every look at record time. Logic only.

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { listDocuments } from "./documents.js";
import { designMdPath, evidenceDir, projectRoot } from "./paths.js";
import { planSectionFor } from "./spec-slice.js";
import { parseUiCheck, readManifest } from "./ui-evidence.js";
import type { UiEvidenceManifest } from "./types.js";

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
