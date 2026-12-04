// Polish record: `features/<slug>/polish.json` (tracked, R10). Suggestions come
// from the polisher after a passing UI check; screenshots are PNG names from
// that run's evidence manifest, never copies. The only writer of polish.json.

import fs from "node:fs/promises";
import path from "node:path";
import { evidenceDir, featureDir, projectRoot } from "./paths.js";
import { findFeatureById } from "./features.js";
import { listPhases } from "./phases.js";
import { RUN_RE, readManifest } from "./ui-evidence.js";
import { PolishFileSchema, PolishSuggestionSchema } from "./types.js";
import type { BacklogItem, PolishFile, PolishRound, PolishSuggestion } from "./types.js";

export const POLISH_FILE = "polish.json";
export const MAX_SUGGESTIONS = 8;
export const MAX_REASON_CHARS = 160;

export interface RecordPolishInput {
  featureId: string;
  phase: string;
  run: string;
  suggestions?: PolishSuggestion[];
  picked?: string[];
  polishPhase?: string;
}

export interface RecordPolishResult {
  path: string;
  round: PolishRound | null;
  backlogged: number;
}

function polishPath(slug: string, root: string): string {
  return path.join(featureDir(slug, root), POLISH_FILE);
}

async function readFile(file: string): Promise<PolishFile> {
  const text = await fs.readFile(file, "utf8").catch(() => null);
  return PolishFileSchema.parse(text === null ? {} : JSON.parse(text));
}

/** The feature's polish record; `{ rounds: [], backlog: [] }` when none exists. Throws on an unknown feature. */
export async function readPolish(featureId: string, root = projectRoot()): Promise<PolishFile> {
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`Unknown feature: ${featureId}`);
  return readFile(polishPath(feature.slug, root));
}

/**
 * Check a polisher result against R9: ≤8 items, unique ids and ranks, a one-line
 * reason ≤160 chars, and every screenshot a cell screenshot in the run's manifest.
 * Throws listing every problem.
 */
export function validateSuggestions(raw: unknown[], screenshots: Set<string>): PolishSuggestion[] {
  const problems: string[] = [];
  if (raw.length > MAX_SUGGESTIONS) {
    problems.push(`${raw.length} suggestions, at most ${MAX_SUGGESTIONS} allowed`);
  }
  const items: PolishSuggestion[] = [];
  raw.forEach((r, i) => {
    const parsed = PolishSuggestionSchema.safeParse(r);
    if (parsed.success) items.push(parsed.data);
    else problems.push(`suggestion ${i + 1}: ${parsed.error.issues.map((x) => x.message).join(", ")}`);
  });
  const dupes = (values: (string | number)[]) =>
    [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
  for (const id of dupes(items.map((s) => s.id))) problems.push(`duplicate id ${id}`);
  for (const rank of dupes(items.map((s) => s.rank))) problems.push(`duplicate rank ${rank}`);
  for (const s of items) {
    if (/[\r\n]/.test(s.reason)) problems.push(`${s.id}: reason must be one line`);
    if (!s.reason.trim()) problems.push(`${s.id}: reason is empty`);
    if (s.reason.length > MAX_REASON_CHARS) {
      problems.push(`${s.id}: reason is ${s.reason.length} chars, at most ${MAX_REASON_CHARS}`);
    }
    for (const name of s.screenshots) {
      if (!screenshots.has(name)) problems.push(`${s.id}: "${name}" is not a screenshot in the run's manifest`);
    }
  }
  if (problems.length) throw new Error(`Invalid polish suggestions: ${problems.join("; ")}`);
  return [...items].sort((a, b) => a.rank - b.rank);
}

/** Cell screenshot names of one evidence run; throws when the run has no valid manifest. */
async function runScreenshots(slug: string, phase: string, run: string, root: string): Promise<Set<string>> {
  const manifest = await readManifest(path.join(evidenceDir(slug, phase, root), run));
  if (!manifest) throw new Error(`No evidence manifest for ${phase}/${run}`);
  return new Set(manifest.cells.flatMap((c) => (c.screenshot ? [c.screenshot] : [])));
}

/**
 * Record a polish step for one source phase (R9, R10, R12, R13).
 *
 * - `suggestions`: validated against the run's manifest, then saved as the phase's round.
 *   One round per feature path (R15): on a `kind: "polish"` phase, or a phase that
 *   already has a round, they go to the read-only `backlog` instead (`round: null`).
 * - `picked`: the owner's picks (ids from the round); sets `decidedAt`. Once only.
 * - `polishPhase`: the phase the planner appended for the picks. Once only.
 *
 * Throws on an unknown feature or phase, a malformed run, or invalid input.
 */
export async function recordPolish(
  input: RecordPolishInput,
  root = projectRoot()
): Promise<RecordPolishResult> {
  const { featureId, phase, run } = input;
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`Unknown feature: ${featureId}`);
  const phases = await listPhases(featureId, root);
  if (!phases.some((p) => p.name === phase)) throw new Error(`Unknown phase "${phase}" for ${featureId}`);
  if (!RUN_RE.test(run)) throw new Error(`Invalid run "${run}" — expected r<n>`);
  if (input.suggestions === undefined && input.picked === undefined && input.polishPhase === undefined) {
    throw new Error("record_polish needs suggestions, picked or polishPhase");
  }

  const file = polishPath(feature.slug, root);
  const record = await readFile(file);
  const hasRound = record.rounds.some((r) => r.phase === phase);
  const toBacklog = input.suggestions !== undefined && (hasRound || phases.find((p) => p.name === phase)?.kind === "polish");
  let backlogged = 0;

  if (input.suggestions !== undefined) {
    const shots = await runScreenshots(feature.slug, phase, run, root);
    const suggestions = validateSuggestions(input.suggestions, shots);
    if (toBacklog) {
      const createdAt = new Date().toISOString();
      const items: BacklogItem[] = suggestions.map((s) => ({ ...s, phase, run, createdAt }));
      record.backlog.push(...items);
      backlogged = items.length;
    } else {
      record.rounds.push({
        phase,
        run,
        createdAt: new Date().toISOString(),
        suggestions,
        picked: null,
        decidedAt: null,
        polishPhase: null,
      });
    }
  }

  const current = record.rounds.find((r) => r.phase === phase) ?? null;

  if (input.picked !== undefined) {
    if (!current) throw new Error(`Phase "${phase}" has no polish round to pick from`);
    if (current.picked !== null) throw new Error(`Phase "${phase}" polish round was already picked`);
    const ids = new Set(current.suggestions.map((s) => s.id));
    const unknown = input.picked.filter((id) => !ids.has(id));
    if (unknown.length) throw new Error(`Unknown polish ids: ${unknown.join(", ")}`);
    current.picked = [...new Set(input.picked)];
    current.decidedAt = new Date().toISOString();
  }

  if (input.polishPhase !== undefined) {
    if (!current) throw new Error(`Phase "${phase}" has no polish round`);
    if (current.polishPhase !== null) throw new Error(`Phase "${phase}" polish phase is already set`);
    current.polishPhase = input.polishPhase;
  }

  await fs.writeFile(file, JSON.stringify(record, null, 2) + "\n", "utf8");
  return { path: file, round: toBacklog ? null : current, backlogged };
}
