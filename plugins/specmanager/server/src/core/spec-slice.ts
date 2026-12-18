// R6 — spec-slice assembly for the build pipeline's reviewer hand-off.
//
// This module owns the one parser for plan.md `## Phase <name>` headings.
// `core/active-card.ts` (and through it the Stop-gate) imports `matchPhaseHeading`
// from here rather than keeping a second copy — one parser, one place, so a fix
// to the heading grammar can never apply to only half the callers.

import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { designMdPath, projectRoot } from "./paths.js";
import { findFeatureById } from "./features.js";
import { carryBlock, evidenceReferences, previousRun } from "./evidence-carry.js";
import { listPhases } from "./phases.js";
import { listTasks, readTasksMeta } from "./tasks.js";
import { listDocuments } from "./documents.js";
import { nextEvidenceRun, parseUiCheck } from "./ui-evidence.js";
import { mockupWordBudget, screenWordCounts } from "./word-budget.js";
import type { UiCheck } from "./types.js";

/**
 * Match a plan.md phase heading and return the phase name it declares.
 *
 * Recognises `## Phase <name>`, case-insensitively, where `<name>` is the first
 * run of characters up to whitespace or an em dash, with any trailing hyphen
 * stripped — so `## Phase core — theme`, `## Phase core—theme` and
 * `## Phase core` yield `core`, and `## Phase loop-docs — theme` yields
 * `loop-docs` (inner hyphens are kept). Returns the name **as written**; callers
 * compare case-insensitively. Any other line, or an empty name ⇒ `null`.
 */
export function matchPhaseHeading(line: string): string | null {
  const m = line.match(/^##\s+Phase\s+([^\s—]+)/i);
  const name = m ? m[1]!.replace(/-+$/, "") : "";
  return name || null;
}

/** One Architecture section, resolved from a `meta.architectureRefs` anchor. */
export interface SpecSliceSection {
  /** The ref as written in meta.architectureRefs (or the matched heading token on fallback). */
  ref: string;
  /** The heading line, verbatim, without the leading #s. */
  heading: string;
  /** Heading through to the next same-or-shallower heading, exclusive. */
  body: string;
}

/** A markdown heading with both anchor keys and its position in the source. */
export interface HeadingEntry {
  level: number;
  /** Heading text, without the leading #s. */
  text: string;
  /** First token, trailing `—`/`-`/`:`/`.` stripped. `## R1 — Delete …` ⇒ `R1`. */
  id: string;
  /** Lowercased, non-alphanumeric runs collapsed to `-`. `## Sequence / flow` ⇒ `sequence-flow`. */
  slug: string;
  /** Offset of the heading line's first character. */
  start: number;
}

const HEADING_RE = /^(#{2,6})[ \t]+(.+)$/gm;

/** First whitespace-delimited token of a heading, trailing punctuation stripped. */
export function idToken(headingText: string): string {
  const first = headingText.trim().split(/\s+/)[0] ?? "";
  return first.replace(/[—:.-]+$/, "");
}

/** Heading text lowercased with every non-alphanumeric run collapsed to a single `-`. */
export function kebabSlug(headingText: string): string {
  return headingText
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Index every `##`…`######` heading, in document order. */
export function indexHeadings(markdown: string): HeadingEntry[] {
  const out: HeadingEntry[] = [];
  for (const m of markdown.matchAll(HEADING_RE)) {
    const text = m[2]!.trim();
    out.push({
      level: m[1]!.length,
      text,
      id: idToken(text),
      slug: kebabSlug(text),
      start: m.index!,
    });
  }
  return out;
}

/**
 * Slice from `headings[i]` through to the next heading of level ≤ its own,
 * exclusive — so a `##` section swallows its `###` children and stops at the
 * next `##`. Runs to EOF when no such heading follows.
 */
function sliceAt(markdown: string, headings: HeadingEntry[], i: number): string {
  const here = headings[i]!;
  const next = headings.slice(i + 1).find((h) => h.level <= here.level);
  return markdown.slice(here.start, next ? next.start : markdown.length).trimEnd();
}

/**
 * Resolve `meta.architectureRefs` anchors against an Architecture document.
 *
 * A ref matches a heading when it equals that heading's id-token or kebab-slug,
 * compared case-insensitively; id-token is tried first, then kebab-slug, and the
 * first matching heading wins silently (two headings sharing an anchor is an
 * authoring defect `core` does not arbitrate).
 *
 * A ref that matches nothing is returned in `unresolvedRefs` and produces no
 * section — so an anchor that resolved to nothing is always distinguishable
 * from one that resolved to a short section. Never throws, never guesses.
 */
export function resolveArchitectureRefs(
  markdown: string,
  refs: string[]
): { sections: SpecSliceSection[]; unresolvedRefs: string[] } {
  const headings = indexHeadings(markdown);
  const sections: SpecSliceSection[] = [];
  const unresolvedRefs: string[] = [];

  for (const ref of refs) {
    const key = ref.trim().toLowerCase();
    let i = headings.findIndex((h) => h.id.toLowerCase() === key);
    if (i === -1) i = headings.findIndex((h) => h.slug === key);
    if (i === -1) {
      unresolvedRefs.push(ref);
      continue;
    }
    sections.push({ ref, heading: headings[i]!.text, body: sliceAt(markdown, headings, i) });
  }

  return { sections, unresolvedRefs };
}

/**
 * Fallback anchor resolution, used when `architectureRefs` is empty/absent
 * **or** when every listed ref failed to resolve. Matches headings against the
 * phase name itself rather than an explicit anchor:
 *
 * - Tier 1: heading id-token or kebab-slug equals the phase name exactly,
 *   case-insensitively.
 * - Tier 2 (only when tier 1 finds nothing): heading kebab-slug contains the
 *   phase name as a whole hyphen-delimited segment — so phase `core` matches
 *   `## core-spec-slice` (slug `core-spec-slice`, segment `core`).
 *
 * Every heading at the winning tier is kept, in document order. Zero matches
 * ⇒ `[]`. Never throws.
 */
export function matchHeadingsByPhaseName(markdown: string, phase: string): SpecSliceSection[] {
  const headings = indexHeadings(markdown);
  const phaseKey = phase.trim().toLowerCase();
  const phaseSlug = kebabSlug(phase);

  const tier1: number[] = [];
  const tier2: number[] = [];
  headings.forEach((h, i) => {
    if (h.id.toLowerCase() === phaseKey || h.slug === phaseSlug) {
      tier1.push(i);
    } else if (h.slug.split("-").includes(phaseSlug)) {
      tier2.push(i);
    }
  });

  const indices = tier1.length > 0 ? tier1 : tier2;
  return indices.map((i) => ({
    ref: headings[i]!.id,
    heading: headings[i]!.text,
    body: sliceAt(markdown, headings, i),
  }));
}

/**
 * Slice plan.md down to one `## Phase <name>` section: from the matched
 * heading line through to the next `^##\s` heading, or a line that is exactly
 * `---`, whichever comes first (or EOF). Phase name matched via
 * `matchPhaseHeading` — the shared parser, not a second copy — and compared
 * case-insensitively, so it tolerates the `— <theme>` suffix. No match ⇒ null.
 */
export function planSectionFor(planBody: string, phase: string): string | null {
  const lines = planBody.split("\n");
  const key = phase.toLowerCase();
  let start = -1;
  let end = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (start === -1) {
      const heading = matchPhaseHeading(line);
      if (heading !== null && heading.toLowerCase() === key) start = i;
      continue;
    }
    if (/^##\s/.test(line) || line.trim() === "---") {
      end = i;
      break;
    }
  }

  if (start === -1) return null;
  return lines.slice(start, end).join("\n").trimEnd();
}

/** One task as it belongs in the reviewer's slice. */
export interface SpecSliceTask {
  id: string;
  title: string;
  // `Task` (core/types.ts) carries no notes field today — always null until
  // one is added upstream. Kept as its own field rather than dropped so the
  // envelope's shape doesn't have to change when that lands.
  notes: string | null;
  complexity: number | null;
}

/** The spec-compliance reviewer's assembled hand-off for one phase. */
export interface SpecSlice {
  featureId: string;
  phase: string;
  /** plan.md's `## Phase <name>` section, or null when the plan doc or heading is missing. */
  planSection: string | null;
  tasks: SpecSliceTask[];
  architecture: SpecSliceSection[];
  /** Refs named in meta.architectureRefs that matched no heading. Never throws. */
  unresolvedRefs: string[];
  /** True when architecture[] was assembled by name-matching rather than explicit refs. */
  fallbackUsed: boolean;
  /** The phase's parsed `**UI check:**` block, or null when the section has none. */
  uiCheck: UiCheck | null;
  /** The feature's Design doc and its screen index; null with no UI check or no Design doc. */
  design: SpecSliceDesign | null;
  /** The repo's `./docs/DESIGN.md` and whether it is on disk. */
  designMd: { path: string; exists: boolean };
  /** This review's evidence run folder, the run to compare with and the capture command; null when `uiCheck` is null. */
  evidence: SpecSliceEvidence | null;
}

/** Where a review's evidence goes, what it compares with, and how to start the capture helper. */
export interface SpecSliceEvidence {
  /** The next evidence run for this phase. */
  run: string;
  dir: string;
  /** Latest run of this phase with a manifest; null on a first review or a legacy check (R12, R22). */
  previous: { run: string; dir: string; carry: boolean; reason: string | null } | null;
  /** How to start the helper: this Node and the absolute `server/dist/capture.js` (R2). */
  capture: { node: string; script: string };
}

/** The capture helper this server ships: `dist/capture.js` beside `dist/core/`. */
export const CAPTURE_SCRIPT = fileURLToPath(new URL("../capture.js", import.meta.url));

/** The Design doc as the reviewer needs it: where to `Read` it and its numbered screens. */
export interface SpecSliceDesign {
  docId: string;
  filePath: string;
  status: "draft" | "approved";
  /** The mockup's `sm-word-budget` meta; null ⇒ no budget check (R4). */
  wordBudget: number | null;
  /** Per screen: visible words outside exempt/disclosed subtrees, and each exempt text. */
  screens: { n: number; title: string; words: number; exempt: string[] }[];
}

export const SCREEN_RE = /<section\b[^>]*\bclass\s*=\s*["'][^"']*\bsm-screen\b[^"']*["'][^>]*>/gi;
// An `sm-note` section, but never the trailing `sm-open-questions` note.
const NOTE_RE = /<section\b[^>]*\bclass\s*=\s*["'](?![^"']*\bsm-open-questions\b)[^"']*\bsm-note\b[^"']*["'][^>]*>/i;
const H2_RE = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i;

/** Inner HTML to plain text: tags dropped, common entities decoded, whitespace collapsed. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Index a mockups.html: the Nth `<section class="sm-screen">` is screen N, titled
 * by the `<h2>` of the first `sm-note` section after it and before the next
 * screen (`Screen N` when there is none; the `sm-open-questions` note never
 * counts). Regex only, no DOM. No screens ⇒ `[]`.
 */
export function indexDesignScreens(html: string): { n: number; title: string }[] {
  const starts = [...html.matchAll(SCREEN_RE)].map((m) => m.index! + m[0].length);
  return starts.map((start, i) => {
    const span = html.slice(start, starts[i + 1] ?? html.length);
    const note = span.match(NOTE_RE);
    const h2 = note ? span.slice(note.index! + note[0].length).match(H2_RE) : null;
    const title = h2 ? plainText(h2[1]!) : "";
    return { n: i + 1, title: title || `Screen ${i + 1}` };
  });
}

/** The feature's Design doc with its screen index, or null (no UI check, no doc). Never throws. */
async function designFor(
  uiCheck: UiCheck | null,
  featureId: string,
  root: string
): Promise<SpecSliceDesign | null> {
  if (uiCheck === null) return null;
  const [doc] = await listDocuments({ featureId, stage: "design" }, root);
  if (!doc) return null;
  const counts = screenWordCounts(doc.body);
  return {
    docId: doc.frontmatter.id,
    filePath: doc.filePath,
    status: doc.frontmatter.status,
    wordBudget: mockupWordBudget(doc.body),
    screens: indexDesignScreens(doc.body).map((s, i) => ({
      ...s,
      words: counts[i]?.words ?? 0,
      exempt: counts[i]?.exempt ?? [],
    })),
  };
}

/** True when `p` exists on disk. */
async function exists(p: string): Promise<boolean> {
  return fs.access(p).then(
    () => true,
    () => false
  );
}

/**
 * The next evidence run with the previous recorded run and the capture
 * command, or null when there is no UI check (or the feature is unknown).
 * A legacy one-line check never names a previous run.
 */
async function evidenceFor(
  uiCheck: UiCheck | null,
  featureId: string,
  phase: string,
  root: string
): Promise<SpecSliceEvidence | null> {
  if (uiCheck === null) return null;
  const next = await nextEvidenceRun(featureId, phase, root).catch(() => null);
  const feature = await findFeatureById(featureId, root);
  if (!next || !feature) return null;
  const prev = uiCheck.matrix === null ? null : await previousRun(feature.slug, phase, next.run, root);
  const reason = prev ? carryBlock(prev.manifest, await evidenceReferences(featureId, phase, root), uiCheck.platform) : null;
  return {
    ...next,
    previous: prev ? { run: prev.run, dir: prev.dir, carry: reason === null, reason } : null,
    capture: { node: process.execPath, script: CAPTURE_SCRIPT },
  };
}

/**
 * Assemble the reviewer's spec slice for one phase: its plan.md section, its
 * task titles/notes, and the Architecture sections its `meta.architectureRefs`
 * resolve to. Returns null for an unknown phase — mirroring
 * `getPhaseCompletion`, so the build command's existing phase-not-found branch
 * is reused unchanged. Never throws: a missing Architecture doc or plan doc
 * degrades the corresponding field rather than erroring. When the plan section
 * carries a `**UI check:**` block, the slice also names the Design doc (draft
 * status passed through), its screen index and the next evidence run folder.
 */
export async function getSpecSlice(
  featureId: string,
  phase: string,
  root = projectRoot()
): Promise<SpecSlice | null> {
  const phases = await listPhases(featureId, root);
  if (!phases.some((p) => p.name === phase)) return null;

  const allTasks = await listTasks(featureId, root);
  const tasks: SpecSliceTask[] = allTasks
    .filter((t) => t.phase === phase)
    .map((t) => ({ id: t.id, title: t.title, notes: null, complexity: t.complexity }));

  const meta = await readTasksMeta(featureId, root);
  const refs = meta.phases[phase]?.architectureRefs ?? [];

  let architecture: SpecSliceSection[] = [];
  let unresolvedRefs: string[] = [...refs];
  let fallbackUsed = refs.length === 0;
  const [archDoc] = await listDocuments({ featureId, stage: "architecture" }, root);
  if (archDoc) {
    try {
      const archMarkdown = await fs.readFile(archDoc.filePath, "utf8");
      if (refs.length === 0) {
        architecture = matchHeadingsByPhaseName(archMarkdown, phase);
      } else {
        // Resolve first, then fall back when *every* named ref missed. The
        // unresolved list stays populated either way, so a caller can tell an
        // all-drifted ref list (fallbackUsed + unresolvedRefs) from a phase that
        // named no refs at all (fallbackUsed, unresolvedRefs empty).
        const resolved = resolveArchitectureRefs(archMarkdown, refs);
        unresolvedRefs = resolved.unresolvedRefs;
        fallbackUsed = unresolvedRefs.length === refs.length;
        architecture = fallbackUsed
          ? matchHeadingsByPhaseName(archMarkdown, phase)
          : resolved.sections;
      }
    } catch {
      // Architecture doc unreadable ⇒ treat as absent: no sections, and the full
      // ref list stays unresolved (empty when the phase named no refs). There is
      // no markdown to name-match against, so this branch never sets
      // fallbackUsed on its own — Architecture step 1 specifies exactly this.
    }
  }

  let planSection: string | null = null;
  const [planDoc] = await listDocuments({ featureId, stage: "plan" }, root);
  if (planDoc) {
    try {
      const planMarkdown = await fs.readFile(planDoc.filePath, "utf8");
      planSection = planSectionFor(planMarkdown, phase);
    } catch {
      // Plan doc unreadable ⇒ no plan section.
    }
  }

  const uiCheck = parseUiCheck(planSection);
  const designMd = { path: designMdPath(root), exists: await exists(designMdPath(root)) };

  return {
    featureId,
    phase,
    planSection,
    tasks,
    architecture,
    unresolvedRefs,
    fallbackUsed,
    uiCheck,
    design: await designFor(uiCheck, featureId, root),
    designMd,
    evidence: await evidenceFor(uiCheck, featureId, phase, root),
  };
}
