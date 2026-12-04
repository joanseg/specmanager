// R16–R18 smoke test — project lessons parsed from walkthroughs (core/lessons.ts).
//
// Fixture walkthroughs are written through the documents API into a tmp project,
// then read back with `listLessons`. Matching runs against those parsed lessons:
// edge cases first, then a "zero misses" property check against an independent
// segment-wise oracle — every returned lesson has a path covering a query path,
// and every lesson that should match is returned.
//
// Usage: node dist/selftest-lessons.js

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  initProject,
  createFeature,
  createDocument,
  listLessons,
  matchLessons,
  parseLessonLine,
  projectLessonBullets,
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

  await fs.rm(root, { recursive: true, force: true });
  console.log("\nAll R16–R18 lessons assertions passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
