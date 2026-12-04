// Round-trip self-test for the Markdown viewer (feat-markdown-viewer, Phase 1).
//
// The WYSIWYG surface (MarkdownEditor.tsx) parses markdown into ProseMirror and
// serializes it back through remark/remark-gfm on every change. The PRD's
// binding success metric is "round-trip integrity": editing a doc must not churn
// untouched markdown into a noisy diff on save.
//
// remark deliberately *normalizes* on its first pass (escapes literal `~`,
// renumbers ordered lists, unpads table pipes), so byte-equality against the raw
// on-disk corpus is not achievable — and is not the property that protects a
// real Save. The property that does is **idempotency**: once a doc has been
// opened and saved once, every subsequent save must be byte-identical. This
// script asserts that over the repo's real markdown docs, and reports first-pass
// normalization for visibility.
//
// The pipeline + stringify options below MUST stay in lockstep with
// MarkdownEditor.tsx's `remarkStringifyOptionsCtx`.
//
// It also runs the R14 amend sequence on a temp fixture feature: approved docs
// rewritten in place stay approved, nothing goes stale, every basedOn is current.
//
// Usage: node dist/selftest-roundtrip.js

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkStringify from "remark-stringify";
import type { Options as StringifyOptions } from "remark-stringify";
import {
  initProject,
  createFeature,
  createDocument,
  setStatus,
  writeDocument,
  listDocuments,
  readDocumentById,
} from "./core/index.js";
import { renderBlock, LESSON_INDEX_MAX } from "./core/claude-md.js";

// Mirror of MarkdownEditor.tsx's remarkStringifyOptionsCtx — keep in lockstep.
const STRINGIFY_OPTIONS: StringifyOptions = {
  bullet: "-",
  fences: true,
  listItemIndent: "one",
  rule: "-",
  ruleSpaces: false,
  emphasis: "*",
  strong: "*",
  incrementListMarker: false,
};

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm, { tablePipeAlign: false })
  .use(remarkStringify, STRINGIFY_OPTIONS);

function serialize(markdown: string): string {
  return String(processor.processSync(markdown));
}

/** Strip YAML frontmatter; only the markdown body flows through the editor. */
function stripFrontmatter(src: string): string {
  const m = src.match(/^---\n[\s\S]*?\n---\n?/);
  return m ? src.slice(m[0].length) : src;
}

async function walkMarkdown(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walkMarkdown(p)));
    else if (e.name.endsWith(".md")) out.push(p);
  }
  return out;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`ok — ${message}`);
}

/**
 * Locate the repo whose `.claude/specs/features` this suite reads.
 *
 * `process.cwd()` is wrong under `npm run`, which runs from `server/` — that
 * resolves to `server/.claude/specs/features`, which does not exist, so the
 * suite failed with "found 0 docs" unless the caller happened to export
 * CLAUDE_PROJECT_DIR. Walk up from this file instead so the suite is
 * self-sufficient; the env vars still win when set.
 */
async function findSpecsRoot(): Promise<string> {
  const explicit =
    process.env.SPECMANAGER_PROJECT_DIR ?? process.env.CLAUDE_PROJECT_DIR;
  if (explicit) return explicit;
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    try {
      await fs.access(path.join(dir, ".claude", "specs", "features"));
      return dir;
    } catch {
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return process.cwd();
}

/**
 * R14 amend sequence: rewrite an approved PRD → Architecture → Design → Plan in
 * place, each `basedOn` carrying the versions just written upstream. Nothing may
 * go stale, nothing may leave `approved`, and the design body is defanged.
 */
async function amendSequenceLeavesNothingStale(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-amend-"));
  await initProject(root);
  const feature = await createFeature("Amend sequence", root);
  const f = feature.id;

  const prd = await createDocument({ featureId: f, stage: "prd", title: "PRD", body: "# PRD\n" }, root);
  const prdId = prd.frontmatter.id;
  const arch = await createDocument(
    { featureId: f, stage: "architecture", title: "Arch", body: "# Arch\n", dependsOn: [prdId], basedOn: { [prdId]: 1 } },
    root
  );
  const archId = arch.frontmatter.id;
  const design = await createDocument(
    {
      featureId: f, stage: "design", title: "Design", body: "<p>v1</p>\n",
      dependsOn: [prdId, archId], basedOn: { [prdId]: 1, [archId]: 1 },
    },
    root
  );
  const designId = design.frontmatter.id;
  const plan = await createDocument(
    {
      featureId: f, stage: "plan", title: "Plan", body: "# Plan\n",
      dependsOn: [archId, designId], basedOn: { [archId]: 1, [designId]: 1 },
    },
    root
  );
  const planId = plan.frontmatter.id;
  for (const id of [prdId, archId, designId, planId]) await setStatus(id, "approved", root);

  const p = await writeDocument({ id: prdId, body: "# PRD\n\nAmended.\n", baseVersion: 1 }, root);
  const a = await writeDocument(
    { id: archId, body: "# Arch\n\nAmended.\n", baseVersion: 1, basedOn: { [prdId]: p.frontmatter.version } },
    root
  );
  const d = await writeDocument(
    {
      id: designId,
      body: "<p>above</p>\n---\n<p>below</p>\n",
      baseVersion: 1,
      basedOn: { [prdId]: p.frontmatter.version, [archId]: a.frontmatter.version },
    },
    root
  );
  await writeDocument(
    {
      id: planId, body: "# Plan\n\nAmended.\n", baseVersion: 1,
      basedOn: { [archId]: a.frontmatter.version, [designId]: d.frontmatter.version },
    },
    root
  );

  const docs = await listDocuments({ featureId: f }, root);
  const versions = new Map(docs.map((x) => [x.frontmatter.id, x.frontmatter.version]));
  assert(docs.length === 4, "amend fixture holds PRD, Architecture, Design and Plan");
  assert(docs.every((x) => x.frontmatter.status === "approved"), "after the amend sequence every doc is still approved");
  assert(docs.every((x) => !x.frontmatter.stale), "after the amend sequence no doc is stale");
  const drift = docs.flatMap((x) =>
    Object.entries(x.frontmatter.basedOn)
      .filter(([up, v]) => versions.get(up) !== v)
      .map(([up, v]) => `${x.frontmatter.id} basedOn ${up}@${v}, current ${versions.get(up)}`)
  );
  assert(drift.length === 0, `every basedOn equals its upstream's current version${drift.length ? ` — ${drift.join("; ")}` : ""}`);

  const reread = await readDocumentById(designId, root);
  assert(
    reread.body.includes("<!-- --- -->") && !/^---$/m.test(reread.body) && reread.body.includes("<p>below</p>"),
    "design body's column-0 --- comes back defanged, with the content below it intact"
  );
  await fs.rm(root, { recursive: true, force: true });
}

/** The rendered block's `### Project lessons` lines, up to the next heading or block end. */
function lessonSection(block: string): string[] | null {
  const lines = block.split("\n");
  const start = lines.indexOf("### Project lessons");
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && (l.startsWith("**Rules:**") || l.startsWith("#")));
  return lines.slice(start + 1, end);
}

/** R19: CLAUDE.md indexes the newest 20 lessons, counts the rest, and omits the section when there are none. */
async function lessonIndexIsCapped(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-lessons-"));
  await initProject(root);
  const feature = await createFeature("Lesson index", root);

  assert(lessonSection(await renderBlock(root)) === null, "with 0 lessons the block has no Project lessons section");

  const day = (n: number) => `2026-01-${String(n).padStart(2, "0")}`;
  const bullets = Array.from(
    { length: LESSON_INDEX_MAX + 2 },
    (_, i) => `- **Lesson ${i + 1}** · ${day(i + 1)} · repo-a · \`src/f${i + 1}.ts\` — Fact ${i + 1}.`
  );
  const body = ["# Walkthrough", "", "## Lessons learned", "", "### Project lessons", "", ...bullets, "- not a lesson", ""].join("\n");
  const wt = await createDocument(
    { featureId: feature.id, stage: "walkthrough", phase: "default", title: "Walkthrough", body },
    root
  );
  const id = wt.frontmatter.id;

  const section = lessonSection(await renderBlock(root));
  assert(section !== null, "with 22 lessons the block has a Project lessons section");
  const entries = section.filter((l) => l.startsWith("- ") && !l.startsWith("- +"));
  assert(entries.length === LESSON_INDEX_MAX, `the index lists exactly ${LESSON_INDEX_MAX} lessons (${entries.length})`);
  assert(
    entries[0] === `- Lesson 22 — repo-a \`src/f22.ts\` (${id})` && entries[19] === `- Lesson 3 — repo-a \`src/f3.ts\` (${id})`,
    "index lines are newest first, in the `- <title> — <repo> `<paths>` (<docId>)` format"
  );
  assert(section.includes("- +2 more — get_lessons"), "the 2 lessons past the cap become one `- +2 more — get_lessons` line");
  assert(!section.some((l) => l.includes("not a lesson")), "malformed entries are skipped");
  assert(section.filter((l) => l.trim()).at(-1) === "_Full text: get_lessons._", "the section ends with `_Full text: get_lessons._`");
  await fs.rm(root, { recursive: true, force: true });
}

async function main(): Promise<void> {
  await amendSequenceLeavesNothingStale();
  await lessonIndexIsCapped();
  const projectRoot = await findSpecsRoot();
  const specsDir = path.join(projectRoot, ".claude", "specs", "features");
  const files = await walkMarkdown(specsDir);

  assert(files.length > 0, `found markdown docs under ${specsDir} (${files.length})`);

  let normalized = 0;
  const driftFiles: string[] = [];

  for (const file of files) {
    const body = stripFrontmatter(await fs.readFile(file, "utf8"));
    const first = serialize(body);
    const second = serialize(first);
    if (second !== first) driftFiles.push(path.relative(projectRoot, file));
    if (first.trimEnd() !== body.trimEnd()) normalized++;
  }

  assert(
    driftFiles.length === 0,
    `parse→serialize is idempotent (byte-clean re-save) over all ${files.length} docs` +
      (driftFiles.length ? ` — drift in: ${driftFiles.join(", ")}` : "")
  );

  console.log(
    `info — ${normalized}/${files.length} docs would be normalized on their first WYSIWYG save (expected; remark tidies on first pass, then converges).`
  );
  console.log("PASS — selftest-roundtrip");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
