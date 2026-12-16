import fs from "node:fs/promises";
import { claudeMdPath, projectRoot } from "./paths.js";
import { buildManifest } from "./manifest.js";
import { isFeatureShipped } from "./shipped.js";
import { scanDeclaredRepos } from "./repos.js";
import { listDocuments } from "./documents.js";
import { indexHeadings, resolveArchitectureRefs } from "./spec-slice.js";
import { listLessons } from "./lessons.js";
import { STAGE, Stage } from "./types.js";

const START = "<!-- specmanager:start -->";
const END = "<!-- specmanager:end -->";

/** Match a marker only when it stands alone on its own line, so markers
 * mentioned inline in prose (e.g. this project's own docs) are ignored. */
function lineMarkerRe(marker: string): RegExp {
  const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^[ \\t]*${escaped}[ \\t\\r]*$`, "m");
}

function stageLabel(stage: string): string {
  switch (stage) {
    case "prd":
      return "PRD";
    case "architecture":
      return "Architecture";
    case "design":
      return "Design";
    case "plan":
      return "Plan";
    case "walkthrough":
      return "Walkthroughs";
    default:
      return stage;
  }
}

/**
 * The furthest lifecycle stage a feature's documents reach, in `STAGE` order.
 * Interview docs are excluded and drafts count. With several docs at that
 * stage (e.g. walkthroughs) the status is `draft` if any is draft. Null when
 * there is no non-interview doc.
 */
export function furthestStage(
  documents: Array<{ stage: string; status: string; kind?: string }>
): { stage: Stage; status: "draft" | "approved" } | null {
  const docs = documents.filter((d) => d.kind !== "interview");
  const stage = [...STAGE.options].reverse().find((s) => docs.some((d) => d.stage === s));
  if (!stage) return null;
  const atTop = docs.filter((d) => d.stage === stage);
  const status = atTop.some((d) => d.status === "draft") ? "draft" : "approved";
  return { stage, status };
}

function notesFor(f: {
  documents: Array<{ stage: string; status: string; stale: boolean; kind?: string }>;
  tasks: { todo: number; in_progress: number; done: number; blocked?: number; total: number };
  phases?: Array<{ name: string; status: string }>;
}): string {
  const stale = f.documents.filter((d) => d.stale).map((d) => stageLabel(d.stage));
  const stage = furthestStage(f.documents)?.stage;
  if ((stage === "plan" || stage === "walkthrough") && f.tasks.total > 0) {
    const phaseSummary =
      f.phases && f.phases.length > 1
        ? ` · phases ${f.phases.filter((p) => p.status === "done").length}/${f.phases.length}`
        : "";
    const blockedPhases = (f.phases ?? []).filter((p) => p.status === "blocked").map((p) => p.name);
    const blockedNote = blockedPhases.length ? ` · 🚫 blocked: ${blockedPhases.join(", ")}` : "";
    const note = `Build (${f.tasks.done}/${f.tasks.total} tasks done)${phaseSummary}${blockedNote}`;
    return stale.length ? `${note} · ${stale.join(", ")} ⚠️ stale` : note;
  }
  if (stale.length) return `${stale.join(", ")} ⚠️ stale`;
  return "—";
}

/** Table label from the furthest stage the docs reach; `PRD` with no doc. */
function currentStageLabel(f: {
  documents: Array<{ stage: string; status: string; kind?: string }>;
}): string {
  const top = furthestStage(f.documents);
  if (!top) return stageLabel("prd");
  return `${stageLabel(top.stage)} (${top.status})`;
}

/** Shipped = the feature's terminal walkthrough is approved (same signal as
 * feature.shipped): a "final" roll-up, or a single-phase feature's only phase. */
function isShipped(f: {
  documents: Array<{ stage: string; status: string; phase?: string }>;
  phases: Array<{ name: string }>;
}): boolean {
  return isFeatureShipped(f.documents, f.phases);
}

const GIT_STRATEGY_SLUG = "git-strategy";

/** True when a body has a `### Git strategy` heading (via the spec-slice indexer). */
function hasGitStrategy(body: string): boolean {
  return indexHeadings(body).some((h) => h.level === 3 && h.slug === GIT_STRATEGY_SLUG);
}

/**
 * The newest walkthrough's (any feature, any status, by `updatedAt`) `### Git
 * strategy` section, rendered for the managed block: own heading dropped and
 * any line carrying a `specmanager:` marker removed so it cannot break the
 * block. Sub-headings are already `####`+ because the slice stops at `###`.
 * Null when no walkthrough has the section.
 */
async function gitStrategySection(
  root: string,
  titles: Map<string, string>
): Promise<string[] | null> {
  const docs = (await listDocuments({ stage: "walkthrough" }, root))
    .filter((d) => hasGitStrategy(d.body))
    .sort((a, b) => b.frontmatter.updatedAt.localeCompare(a.frontmatter.updatedAt));
  const doc = docs[0];
  if (!doc) return null;
  const { sections } = resolveArchitectureRefs(doc.body, [GIT_STRATEGY_SLUG]);
  const body = (sections[0]?.body ?? "")
    .split("\n")
    .slice(1)
    .filter((l) => !l.includes("<!-- specmanager:"))
    .join("\n")
    .trim();
  const fm = doc.frontmatter;
  const feature = titles.get(fm.featureId) ?? fm.featureId;
  const note = `_From ${feature} — phase ${fm.phase ?? "default"} walkthrough (${fm.id})._`;
  return body ? [note, "", body] : [note];
}

export const LESSON_INDEX_MAX = 20;

/**
 * The `### Project lessons` index (R19): newest `LESSON_INDEX_MAX` lessons, one
 * line each, then a `+N more` count line. Malformed entries never appear, and a
 * line carrying a `specmanager:` marker is dropped so it cannot break the block.
 * Null when there are no lessons.
 */
async function lessonIndexSection(root: string): Promise<string[] | null> {
  const { lessons } = await listLessons(root);
  if (lessons.length === 0) return null;
  const lines = lessons
    .slice(0, LESSON_INDEX_MAX)
    .map((l) => `- ${l.title} — ${l.repo} ${l.paths.map((p) => `\`${p}\``).join(", ")} (${l.docId})`)
    .filter((l) => !l.includes("specmanager:"));
  const more = lessons.length - LESSON_INDEX_MAX;
  if (more > 0) lines.push(`- +${more} more — get_lessons`);
  return [...lines, "", "_Full text: get_lessons._"];
}

export async function renderBlock(root = projectRoot()): Promise<string> {
  const m = await buildManifest(root);
  const lines: string[] = [];
  lines.push(START);
  lines.push("## Project lifecycle (managed by SpecManager — do not edit by hand)");
  lines.push("");
  lines.push(
    "Specs live in `.claude/specs/features/`. Read the approved doc for a feature's stage before implementing it."
  );
  lines.push("");
  if (m.features.length === 0) {
    lines.push("_No features yet. Run `/specmanager-prd \"<title>\"` to create one._");
  } else {
    // Growth cap: shipped features collapse into one line; only in-flight rows render.
    const inFlight = m.features.filter((f) => !isShipped(f));
    const shippedCount = m.features.length - inFlight.length;
    if (inFlight.length > 0) {
      lines.push("| Feature | Current stage | Notes |");
      lines.push("|---------|---------------|-------|");
      for (const f of inFlight) {
        lines.push(`| ${f.title} | ${currentStageLabel(f)} | ${notesFor(f)} |`);
      }
    }
    if (shippedCount > 0) {
      if (inFlight.length > 0) lines.push("");
      lines.push(
        `_${shippedCount} feature${shippedCount === 1 ? "" : "s"} shipped — full history on the board._`
      );
    }
  }
  if (m.studies?.length) {
    const links = m.studies.map((s) => `[${s.title}](./.claude/specs/research/${s.slug}/)`);
    lines.push("");
    lines.push(`**Research studies:** ${links.join(" · ")}`);
  }
  if (m.products?.length) {
    const links = m.products.map((p) => `[${p.title}](./.claude/specs/growth/${p.slug}/)`);
    lines.push("");
    lines.push(`**Growth products:** ${links.join(" · ")}`);
  }
  const repos = await scanDeclaredRepos(root);
  if (repos.length > 0) {
    lines.push("");
    lines.push("### Declared repos");
    lines.push("");
    for (const r of repos) {
      const placeholder = r.hasUi ? "" : " _(placeholder)_";
      lines.push(
        `- **${r.name}** — [CLAUDE.md](./repos/${r.name}/CLAUDE.md) · [DESIGN.md](./repos/${r.name}/DESIGN.md)${placeholder}`
      );
    }
  }
  const git = await gitStrategySection(root, new Map(m.features.map((f) => [f.id, f.title])));
  if (git) {
    lines.push("");
    lines.push("### Git strategy");
    lines.push("");
    lines.push(...git);
  }
  const lessonIndex = await lessonIndexSection(root);
  if (lessonIndex) {
    lines.push("");
    lines.push("### Project lessons");
    lines.push("");
    lines.push(...lessonIndex);
  }
  lines.push("");
  lines.push(
    "**Rules:** don't start a feature's tasks until its Plan is approved; treat ⚠️ stale docs as needing reconciliation."
  );
  lines.push("");
  lines.push("**Commands:**");
  lines.push(
    "`/specmanager-prd` · `/specmanager-architecture` · `/specmanager-design` (optional) · `/specmanager-plan` · `/specmanager-build` · `/specmanager-walkthrough` · `/specmanager-board` · `/specmanager-interview` (optional, pre-PRD) · `/specmanager-loop` (auto-approves, stops before Build) · `/specmanager-research` · `/specmanager-research-loop` (approves nothing, stops before findings) · `/specmanager-growth` · `/specmanager-growth-loop` (approves nothing, stops at drafts)"
  );
  lines.push("");
  lines.push(`_Last synced: ${m.generatedAt}_`);
  lines.push(END);
  return lines.join("\n");
}

export async function syncClaudeMd(root = projectRoot()): Promise<{ path: string; created: boolean }> {
  const file = claudeMdPath(root);
  const block = await renderBlock(root);
  let existing = "";
  let created = false;
  try {
    existing = await fs.readFile(file, "utf8");
  } catch {
    created = true;
  }
  let next: string;
  const startMatch = lineMarkerRe(START).exec(existing);
  const endMatch = lineMarkerRe(END).exec(existing);
  if (startMatch && endMatch && endMatch.index > startMatch.index) {
    const before = existing.slice(0, startMatch.index);
    const after = existing.slice(endMatch.index + endMatch[0].length);
    next = `${before}${block}${after}`;
  } else if (existing.trim().length === 0) {
    next = `${block}\n`;
  } else {
    next = `${block}\n\n${existing}`;
  }
  if (next !== existing) {
    await fs.writeFile(file, next, "utf8");
  }
  return { path: file, created };
}
