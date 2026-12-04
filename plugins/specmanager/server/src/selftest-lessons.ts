// R16–R18 smoke test — project lessons parsed from walkthroughs (core/lessons.ts).
//
// Fixture walkthroughs are written through the documents API into a tmp project,
// then read back with `listLessons`. Matching runs against those parsed lessons:
// edge cases first, then a "zero misses" property check against an independent
// segment-wise oracle — every returned lesson has a path covering a query path,
// and every lesson that should match is returned.
//
// The upstream section (R22, R23) drafts a feature's SpecManager lessons as an
// issue: known names, paths, URLs and emails are scrubbed, an owner edit is only
// leak-checked, and the outcome is recorded once per feature.
//
// Usage: node dist/selftest-lessons.js

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  initProject,
  createFeature,
  createDocument,
  listLessons,
  matchLessons,
  parseLessonLine,
  projectLessonBullets,
  draftUpstream,
  recordUpstream,
  readUpstreamRecord,
  readTasksMeta,
  setPhaseMeta,
  setPhaseBlocked,
  reposDir,
  type Lesson,
  type LessonQuery,
} from "./core/index.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok — ${msg}`);
}

const titles = (ls: Lesson[]): string[] => ls.map((l) => l.title);
const same = (a: string[], b: string[]): boolean =>
  a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

/** A walkthrough body with lessons in every section the parser must ignore. */
function walkthroughBody(date: string, tag: string): string {
  return `# Walkthrough ${tag}

## Lessons learned

### Git strategy

- **Git bullet ${tag}** · 2026-01-01 · peso · \`x\` — git strategy bullets are not lessons.

### Project lessons

- **Two paths ${tag}** · ${date} · peso · \`src/app/page.tsx\`, \`src/lib/\` — two builders swept each other's edits.
  - **Indented ${tag}** · ${date} · peso · \`a\` — continuation lines are ignored.
- **Whole repo ${tag}** · ${date} · specmanager · \`.\` — a whole-repo lesson.
- **Dir without slash ${tag}** · ${date} · peso · \`src/hooks\` — a directory named without a trailing slash.
- missing tags entirely ${tag}
- **Bad date ${tag}** · 2026-1-3 · peso · \`a\` — a short date is malformed.

\`\`\`
- **Fenced ${tag}** · 2026-12-09 · peso · \`a\` — fenced bullets are ignored.
\`\`\`

### SpecManager lessons

- **Tool bullet ${tag}** · 2026-12-09 · specmanager · \`agents/\` — SpecManager lessons are not project lessons.

## Next steps

- **After section ${tag}** · 2026-12-09 · peso · \`a\` — bullets after the section are ignored.
`;
}

/** Independent oracle: segment-wise prefix, no string `startsWith`. */
function oracleCovers(lessonPath: string, file: string): boolean {
  const norm = (p: string) => p.trim().replace(/^(\.\/)+/, "") || ".";
  const lp = norm(lessonPath);
  if (lp === ".") return true;
  const ls = lp.split("/").filter(Boolean);
  const fs_ = norm(file).split("/").filter(Boolean);
  return ls.length <= fs_.length && ls.every((seg, i) => seg === fs_[i]);
}

function oracle(lessons: Lesson[], q: LessonQuery): Lesson[] {
  const paths = q.paths ?? [];
  if (paths.length > 0 && q.repo === undefined) return [];
  return lessons.filter(
    (l) =>
      (q.repo === undefined || l.repo === q.repo) &&
      (paths.length === 0 || l.paths.some((p) => paths.some((f) => oracleCovers(p, f))))
  );
}

async function main(): Promise<void> {
  // ── Pure parsing ────────────────────────────────────────────────────────────

  const one = parseLessonLine("- **T** · 2026-12-01 · peso · `src/a.ts` — fact.", "d", "f");
  assert(one !== null && same(one.paths, ["src/a.ts"]) && one.text === "fact.", "single path parses");
  const many = parseLessonLine("- **T** · 2026-12-01 · peso · `src/a.ts`, `src/lib/`, `.` — fact.", "d", "f");
  assert(many !== null && same(many.paths, ["src/a.ts", "src/lib/", "."]), "multiple paths, `.` and `dir/` parse");
  assert(parseLessonLine("- free text", "d", "f") === null, "a bullet with no tags is malformed");
  assert(parseLessonLine("- **T** · 2026-1-3 · peso · `a` — x", "d", "f") === null, "a bad date is malformed");
  assert(parseLessonLine("- **T** · 2026-12-01 · peso · a — x", "d", "f") === null, "an unquoted path is malformed");
  const bullets = projectLessonBullets(walkthroughBody("2026-12-01", "X"));
  assert(bullets.length === 5, "only top-level Project lessons bullets are collected");

  // ── Parsing through the documents API ───────────────────────────────────────

  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-lessons-"));
  await initProject(root);
  const f = await createFeature("Lessons selftest", root);
  const g = await createFeature("Lessons selftest other", root);
  const older = await createDocument(
    { featureId: f.id, stage: "walkthrough", title: "Older", phase: "a", body: walkthroughBody("2026-12-01", "old") },
    root
  );
  await createDocument(
    { featureId: f.id, stage: "walkthrough", title: "Newer", phase: "b", body: walkthroughBody("2026-12-03", "new") },
    root
  );
  await createDocument(
    { featureId: g.id, stage: "walkthrough", title: "Tie", phase: "a", body: walkthroughBody("2026-12-03", "tie") },
    root
  );

  const { lessons, malformed } = await listLessons(root);
  assert(lessons.length === 9, "three good lessons per walkthrough, nine in all");
  assert(malformed.length === 6, "two malformed bullets per walkthrough are listed");
  assert(
    malformed.some((m) => m.docId === older.frontmatter.id && m.line === "- missing tags entirely old"),
    "a malformed entry carries its doc id and the bullet text"
  );
  assert(!lessons.some((l) => /Bad date|missing tags/.test(l.title)), "malformed bullets are excluded from lessons");
  const ignored = /Git bullet|Indented|Fenced|Tool bullet|After section/;
  assert(!lessons.some((l) => ignored.test(l.title)), "Git strategy, indented, fenced, SpecManager and later bullets are ignored");
  assert(
    lessons.every((l, i) => i === 0 || l.date < lessons[i - 1]!.date || (l.date === lessons[i - 1]!.date && l.docId >= lessons[i - 1]!.docId)),
    "lessons come newest first, then by doc id"
  );
  assert(lessons.slice(-3).every((l) => l.docId === older.frontmatter.id), "the oldest walkthrough's lessons come last");
  assert(lessons.every((l) => l.featureId === f.id || l.featureId === g.id), "lessons carry their feature id");

  // ── Matching edge cases ─────────────────────────────────────────────────────

  const old = lessons.filter((l) => l.docId === older.frontmatter.id);
  const m = (q: LessonQuery) => titles(matchLessons(old, q));
  assert(same(m({ repo: "peso", paths: ["src/lib/money.ts"] }), ["Two paths old"]), "a dir/ path covers a file inside it");
  assert(m({ repo: "peso", paths: ["src/libx/money.ts"] }).length === 0, "`src/libx` is not matched by `src/lib/`");
  assert(m({ repo: "peso", paths: ["src/hooksy.ts"] }).length === 0, "`src/hooksy.ts` is not matched by `src/hooks`");
  assert(same(m({ repo: "peso", paths: ["src/hooks/use-x.ts"] }), ["Dir without slash old"]), "a directory without a slash covers files inside");
  assert(same(m({ repo: "peso", paths: ["src/app/page.tsx"] }), ["Two paths old"]), "an exact file path matches");
  assert(m({ repo: "peso", paths: ["src/app/page.tsx.bak"] }).length === 0, "a file path is not a prefix of a longer name");
  assert(same(m({ repo: "peso", paths: ["./src/app/page.tsx"] }), ["Two paths old"]), "a leading `./` on the query is stripped");
  assert(same(m({ repo: "specmanager", paths: ["anything/at/all.ts"] }), ["Whole repo old"]), "`.` covers every path in its repo");
  assert(m({ repo: "other", paths: ["src/app/page.tsx"] }).length === 0, "paths never match across repos");
  assert(m({ paths: ["src/app/page.tsx"] }).length === 0, "paths without a repo match nothing");
  assert(same(m({ repo: "peso" }), ["Two paths old", "Dir without slash old"]), "repo alone returns all of that repo's lessons");
  assert(same(m({ repo: "peso", paths: [] }), ["Two paths old", "Dir without slash old"]), "an empty paths list acts as repo alone");
  assert(m({}).length === old.length, "no query returns every lesson");
  // R18 queries are files being edited. A directory query without its slash is
  // outside that contract: `src/lib` neither equals nor starts with `src/lib/`.
  assert(m({ repo: "peso", paths: ["src/lib"] }).length === 0, "a slashless directory query does not match a `dir/` lesson (R18 rule as written)");
  assert(same(m({ repo: "peso", paths: ["src/lib/"] }), ["Two paths old"]), "a `dir/` query matches a `dir/` lesson exactly");

  // ── Zero misses (property) ──────────────────────────────────────────────────

  // File paths only — what the builder and planner pass (R18).
  const queries: LessonQuery[] = [];
  const files = [
    "src/lib/a.ts", "./src/lib/a.ts", "././src/lib/deep/b.ts", "src/libx/a.ts", "src/app/page.tsx",
    "src/app/page.tsx.bak", "src/app/other.tsx", "src/hooks", "src/hooksy.ts", "src/hooks/x/y.ts", "README.md",
  ];
  for (const repo of [undefined, "peso", "specmanager", "nope"]) {
    queries.push({ repo });
    for (const p of files) queries.push({ repo, paths: [p] });
    queries.push({ repo, paths: files.slice(0, 5) }, { repo, paths: files.slice(5) });
  }
  for (const q of queries) {
    const got = matchLessons(lessons, q);
    const want = oracle(lessons, q);
    const label = JSON.stringify(q);
    if (q.paths?.length) {
      const miss = got.find((l) => !l.paths.some((p) => q.paths!.some((f) => oracleCovers(p, f))));
      if (miss) throw new Error(`FAIL: ${label} returned "${miss.title}", which covers no query path`);
    }
    if (!same(titles(got), titles(want))) {
      throw new Error(`FAIL: ${label} returned [${titles(got)}], expected [${titles(want)}]`);
    }
  }
  assert(true, `zero misses across ${queries.length} queries: every returned lesson covers a query path, none left out`);

  // ── Upstream scrub (task-037 extends here) ──────────────────────────────────

  await upstreamChecks();

  await fs.rm(root, { recursive: true, force: true });
  console.log("\nAll R16–R18 and R22–R23 lessons assertions passed.");
}

/** A walkthrough whose SpecManager lessons are full of names, paths, URLs and emails. */
function upstreamBody(featureTitle: string, slug: string, id: string, base: string): string {
  return `# Walkthrough

## Lessons learned

### Project lessons

- **Tagged** · 2026-12-01 · widgetco · \`src/a.ts\` — a project lesson whose repo tag is a known name.

### SpecManager lessons

- **Gate cwd** · 2026-12-01 · acme-api · \`src/app/page.tsx\` — ${featureTitle} in acme-api failed at /Users/bob/work/acme-api/src/x.ts and widgetco/lib/y.ts; see https://github.com/bob/acme-api/issues/3 or mail bob@acme.io.
- **Ids leak** · 2026-12-02 · specmanager · \`agents/builder.md\` — ${id} (${slug}) ran in ${base} beside config.json and the WidgetCo dashboard.

\`\`\`
- **Fenced bullet** · 2026-12-03 · specmanager · \`a\` — fenced bullets are skipped.
\`\`\`

## Next steps

- **After section** · 2026-12-03 · specmanager · \`a\` — not a lesson.
`;
}

async function upstreamChecks(): Promise<void> {
  delete process.env.CLAUDE_PLUGIN_ROOT; // read this checkout's plugin.json
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-upstream-"));
  await initProject(root);
  await fs.mkdir(path.join(reposDir(root), "acme-api"), { recursive: true });
  const f = await createFeature("Zephyrine checkout corridor", root);
  const empty = await createFeature("Quiet feature", root);
  const base = path.basename(root);
  await createDocument(
    { featureId: f.id, stage: "walkthrough", title: "Phase a", phase: "a",
      body: upstreamBody(f.title, f.slug, f.id, base) },
    root
  );

  const d = await draftUpstream(f.id, undefined, root);
  const secrets = [
    f.title, f.slug, f.id, base, "acme-api", "widgetco", "/Users/bob", "github.com",
    "bob@acme.io", "src/app/page.tsx", "agents/builder.md", "config.json", "Zephyrine",
  ];
  const kept = secrets.filter((s) => d.body.toLowerCase().includes(s.toLowerCase()));
  assert(kept.length === 0, `draft body names no fixture name, path, URL or email (kept: ${kept.join(", ") || "none"})`);
  assert(d.leaks.length === 0, `a scrubbed draft has no leaks (got: ${d.leaks.join(", ") || "none"})`);
  assert(d.body.includes("<path>") && d.body.includes("<name>"), "scrubbed text carries <path> and <name> placeholders");
  assert(d.count === 2 && d.body.split("\n").length === 2, "two SpecManager lessons drafted; fenced, project and later bullets skipped");
  assert(!/Fenced bullet|After section|Tagged/.test(d.body), "fenced, project-lesson and after-section bullets are absent");
  assert(d.title === "Lessons from a SpecManager build (2 items)", "title counts the items");
  assert(d.body.includes("SpecManager") || d.body.includes("specmanager"), "the plugin's own name survives the scrub");

  const none = await draftUpstream(empty.id, undefined, root);
  assert(none.count === 0 && none.body === "" && none.leaks.length === 0, "a feature with no SpecManager lessons drafts nothing");
  assert(none.title === "Lessons from a SpecManager build (0 items)", "the empty draft's title says 0 items");

  const edited = await draftUpstream(f.id, "The builder in acme-api stalled; Zephyrine waited.", root);
  assert(edited.body === "The builder in acme-api stalled; Zephyrine waited.", "edited text is used as-is");
  assert(edited.leaks.includes("acme-api") && edited.leaks.includes("Zephyrine"), "a known name and a title word in edited text are leaks");
  const mailed = await draftUpstream(f.id, "Ask bob@acme.io at https://example.com/x.", root);
  assert(mailed.leaks.includes("bob@acme.io") && mailed.leaks.some((l) => l.startsWith("https://example.com")), "an email and a URL in edited text are leaks");
  const clean = await draftUpstream(f.id, "The builder stalled on a shared index.", root);
  assert(clean.leaks.length === 0, "clean edited text has no leaks");

  const pluginJson = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.claude-plugin/plugin.json");
  const repo = JSON.parse(await fs.readFile(pluginJson, "utf8")).repository;
  assert(typeof repo === "string" && d.repo === repo, `repo is read from plugin.json (${d.repo})`);

  // ── Record once (R23) ───────────────────────────────────────────────────────

  assert(d.already === null && (await readUpstreamRecord(f.id, root)) === null, "nothing recorded before the first offer");
  await setPhaseMeta(f.id, "a", { testCommand: "none" }, root);
  const refused = async (input: Parameters<typeof recordUpstream>[1]): Promise<boolean> =>
    recordUpstream(f.id, input, root).then(() => false, () => true);
  assert(await refused({ outcome: "sent" }), "sent without an issueUrl is refused");
  assert(await refused({ outcome: "declined", issueUrl: "https://x/1" }), "declined with an issueUrl is refused");
  assert(await refused({ outcome: "unavailable", issueUrl: "https://x/1" }), "unavailable with an issueUrl is refused");
  const url = "https://github.com/joanseg/specmanager/issues/1";
  const rec = await recordUpstream(f.id, { outcome: "sent", issueUrl: url }, root);
  assert(rec.outcome === "sent" && rec.issueUrl === url && !!rec.at, "a sent record keeps its issueUrl and time");
  assert(await refused({ outcome: "declined" }), "a second record is refused");
  const after = await draftUpstream(f.id, undefined, root);
  assert(after.already?.outcome === "sent" && after.already.issueUrl === url, "the draft reports the record as already");

  await setPhaseBlocked(f.id, "a", "later write", root);
  const meta = await readTasksMeta(f.id, root);
  assert(meta.upstreamLessons?.issueUrl === url && meta.blocked.a === "later write", "the record survives a later tasks.json write");

  const dec = await recordUpstream(empty.id, { outcome: "declined" }, root);
  assert(dec.outcome === "declined" && dec.issueUrl === undefined, "declined records without an issueUrl");

  await fs.rm(root, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
