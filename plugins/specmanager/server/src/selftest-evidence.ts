// UI check evidence self-test (core/ui-evidence.ts).
//
// Pure cases first: `parseUiCheck` over block fixtures, `validateManifest`
// against a tmp run folder, `coverage` over hand-built manifests. Then the
// on-disk cases (record, get, resolve, the gitignore line) against a tmp project,
// in the style of `selftest-specslice.ts`. No case reads a real repo spec.
//
// Usage: node dist/selftest-evidence.js

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  parseUiCheck,
  validateManifest,
  coverage,
  initProject,
  ensureSpecsRoot,
  createFeature,
  createDocument,
  createTask,
  specsDir,
  evidenceDir,
  EVIDENCE_IGNORE_LINE,
  nextEvidenceRun,
  recordUiEvidence,
  getUiEvidence,
  resolveEvidenceFile,
} from "./core/index.js";
import type { UiEvidenceCell, UiEvidenceManifest } from "./core/index.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok — ${msg}`);
}

function throws(fn: () => unknown, pattern: RegExp, msg: string): void {
  try {
    fn();
  } catch (err) {
    const message = (err as Error).message;
    assert(pattern.test(message), `${msg} (${message.split("\n")[0]})`);
    return;
  }
  throw new Error(`FAIL: ${msg} — did not throw`);
}

const WEB_BLOCK = [
  "Exit test: something.",
  "",
  "**UI check:** web — npm run dev, open http://localhost:5173",
  "- **States:** `ready` (mockup 1) · `expired` (mockup 4; simulated: ?fixture=expired) · `empty` (mockup 5)",
  "- **Themes:** light, dark",
  "- **Widths:** 390, 320px",
  "- **Narrowed:** DESIGN.md names no third theme",
  "",
  "Trailing prose.",
].join("\n");

const IOS_BLOCK = [
  "**UI check:** iOS — xcodebuild, run on the simulator",
  "- **States:** `home` (mockup 2)",
  "- **Themes:** light",
  "- **Devices:** iPhone 17 Pro, iPhone SE (3rd generation)",
].join("\n");

const LEGACY_LINE = "**UI check:** web — open the app and drive the happy path\n\nMore prose.";

function cell(over: Partial<UiEvidenceCell> = {}): UiEvidenceCell {
  return {
    state: "ready",
    theme: "light",
    width: "390",
    screenshot: "ready--light--390.png",
    mockupScreen: 1,
    reached: { how: "real", detail: "opened the app" },
    uncaptured: null,
    issues: [],
    ...over,
  };
}

function manifest(cells: UiEvidenceCell[], over: Partial<UiEvidenceManifest> = {}): UiEvidenceManifest {
  return {
    featureId: "feat-x",
    phase: "ui",
    run: "r1",
    createdAt: "2026-12-01T00:00:00.000Z",
    verdict: "pass",
    platform: "web",
    tools: "chrome-devtools",
    mockups: [],
    cells,
    ...over,
  };
}

function pureCases(): void {
  // ── parseUiCheck ──────────────────────────────────────────────────────────

  assert(parseUiCheck(null) === null, "parseUiCheck(null) is null");
  assert(parseUiCheck("No check here.\n- **States:** `a`") === null, "a section with no UI check header parses to null");

  const web = parseUiCheck(WEB_BLOCK)!;
  assert(web.platform === "web", "header platform is the text before the dash, lower-cased");
  assert(web.launch === "npm run dev, open http://localhost:5173", "header launch is the text after the dash");
  assert(web.matrix !== null, "a block with bullets has a matrix");
  assert(web.matrix!.states.map((s) => s.id).join(",") === "ready,expired,empty", "States split on ` · ` into ids");
  assert(web.matrix!.states[0]!.mockupScreen === 1 && web.matrix!.states[0]!.reach === null, "`(mockup 1)` sets mockupScreen with no reach");
  assert(
    web.matrix!.states[1]!.mockupScreen === 4 && web.matrix!.states[1]!.reach === "simulated: ?fixture=expired",
    "`(mockup 4; simulated: …)` sets mockupScreen and reach"
  );
  assert(web.matrix!.themes.join(",") === "light,dark", "Themes is a comma list");
  assert(web.matrix!.widths.join(",") === "390,320", "Widths drop a trailing px");
  assert(web.matrix!.narrowed === "DESIGN.md names no third theme", "Narrowed carries its reason");
  assert(web.cells.length === 3 * 2 * 2, "cells are states × themes × widths (12)");
  assert(
    web.cells.some((c) => c.state === "expired" && c.theme === "dark" && c.width === "320"),
    "cells include expired/dark/320"
  );

  const ios = parseUiCheck(IOS_BLOCK)!;
  assert(ios.platform === "ios", "native header platform parses (iOS → ios)");
  assert(
    ios.matrix!.widths.join("|") === "iPhone 17 Pro|iPhone SE (3rd generation)",
    "a Devices bullet stands in for Widths"
  );
  assert(ios.matrix!.narrowed === null, "no Narrowed bullet ⇒ narrowed: null");
  assert(ios.cells.length === 2, "Devices × one theme × one state ⇒ 2 cells");

  const legacy = parseUiCheck(LEGACY_LINE)!;
  assert(legacy.matrix === null && legacy.cells.length === 0, "a legacy one-line check parses as matrix: null, cells: []");
  assert(legacy.launch === "open the app and drive the happy path", "a legacy line still keeps its launch text");

  // ── coverage ──────────────────────────────────────────────────────────────

  const one = parseUiCheck(
    "**UI check:** web — x\n- **States:** `ready` (mockup 1) · `empty`\n- **Themes:** light\n- **Widths:** 390"
  )!;
  const full = coverage(
    one,
    manifest([cell(), cell({ state: "empty", screenshot: "empty--light--390.png" })])
  );
  assert(full.complete && full.missingCells.length === 0 && full.uncaptured.length === 0, "every expected cell captured ⇒ complete");

  const missing = coverage(one, manifest([cell()]));
  assert(!missing.complete, "an expected cell absent from the manifest ⇒ not complete");
  assert(
    missing.missingCells.length === 1 && missing.missingCells[0]!.state === "empty",
    "the absent cell is listed in missingCells (a silent skip is caught)"
  );

  const unc = coverage(
    one,
    manifest([cell(), cell({ state: "empty", screenshot: null, reached: null, uncaptured: "state unreachable" })])
  );
  assert(!unc.complete && unc.missingCells.length === 0, "an uncaptured cell is present but not complete");
  assert(unc.uncaptured.length === 1 && unc.uncaptured[0]!.uncaptured === "state unreachable", "uncaptured cells are listed with their reason");

  const issues = coverage(
    one,
    manifest([
      cell({
        issues: [
          { severity: "high", kind: "mismatch", text: "old header" },
          { severity: "medium", kind: "mismatch", text: "spacing" },
          { severity: "low", kind: "mismatch", text: "minor" },
          { severity: "low", kind: "taste", text: "prefer bolder" },
          { severity: "medium", kind: "spec-conflict", text: "mockup vs R4" },
        ],
      }),
      cell({ state: "empty", screenshot: "empty--light--390.png" }),
    ])
  );
  assert(issues.complete, "issues do not affect completeness");
  assert(issues.blocking.map((i) => i.text).join(",") === "old header,spacing", "high and medium mismatches block; low and taste don't");
  assert(issues.conflicts.length === 1 && issues.conflicts[0]!.text === "mockup vs R4", "spec-conflict issues are listed as conflicts");

  const legacyNone = coverage(legacy, manifest([cell({ screenshot: null, reached: null, uncaptured: "no browser tool" })]));
  assert(!legacyNone.complete, "legacy check with no screenshot ⇒ not complete");
  const legacyOne = coverage(legacy, manifest([cell()]));
  assert(legacyOne.complete, "legacy check with at least one screenshot ⇒ complete");
  const legacyEmpty = coverage(legacy, manifest([]));
  assert(!legacyEmpty.complete, "legacy check with an empty manifest ⇒ not complete");
}

async function validateCases(): Promise<void> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-evidence-validate-"));
  const runDir = path.join(tmp, "r1");
  await fs.mkdir(runDir);
  await fs.writeFile(path.join(runDir, "ready--light--390.png"), "png");
  await fs.writeFile(path.join(runDir, "mockup--1.png"), "png");

  const good = manifest([cell()], { mockups: [{ screen: 1, title: "Ready", image: "mockup--1.png" }] });
  const ok = validateManifest(good, runDir);
  assert(ok.cells.length === 1 && ok.mockups[0]!.image === "mockup--1.png", "a well-formed manifest validates");

  const noIssues = { ...manifest([cell()]), cells: [{ ...cell(), issues: undefined }] };
  assert(validateManifest(noIssues, runDir).cells[0]!.issues.length === 0, "issues default to []");

  assert(validateManifest(manifest([cell({ words: 23 })]), runDir).cells[0]!.words === 23, "a cell with words parses and keeps the count");
  assert(validateManifest(manifest([cell()]), runDir).cells[0]!.words === undefined, "a cell without words still parses (words optional)");
  assert(validateManifest(manifest([cell({ words: null })]), runDir).cells[0]!.words === null, "a cell with words: null parses");
  throws(() => validateManifest(manifest([cell({ words: -1 })]), runDir), /Invalid UI evidence manifest/, "a negative word count throws");

  throws(() => validateManifest({ run: "r1" }, runDir), /Invalid UI evidence manifest/, "a schema error throws");
  throws(() => validateManifest(manifest([cell()], { run: "r2" }), runDir), /does not match the run folder/, "a run name other than the folder's throws");
  throws(
    () => validateManifest(manifest([cell({ reached: null })]), runDir),
    /must say how it was reached/,
    "a captured cell with no `reached` throws (R5)"
  );
  throws(
    () => validateManifest(manifest([cell({ screenshot: null, reached: null })]), runDir),
    /needs a screenshot or an uncaptured reason/,
    "a cell with neither screenshot nor uncaptured throws"
  );
  throws(
    () => validateManifest(manifest([cell({ uncaptured: "why" })]), runDir),
    /uncaptured cells must have screenshot null/,
    "a cell with both screenshot and uncaptured throws"
  );
  assert(
    validateManifest(manifest([cell({ screenshot: null, reached: null, uncaptured: "login failed" })]), runDir).cells.length === 1,
    "an uncaptured cell with screenshot null validates"
  );

  for (const bad of ["../r1/ready--light--390.png", "/etc/passwd.png", "Ready.png", "ready.jpg", "sub/ready.png", ".hidden.png"]) {
    throws(
      () => validateManifest(manifest([cell({ screenshot: bad })]), runDir),
      /not a bare lower-case \.png file name/,
      `bad PNG name refused: ${bad}`
    );
  }
  throws(
    () => validateManifest(manifest([cell({ screenshot: "absent--light--390.png" })]), runDir),
    /is not in the run folder/,
    "a PNG name not on disk throws"
  );
  throws(
    () => validateManifest(manifest([cell()], { mockups: [{ screen: 2, title: "x", image: "../mockup--1.png" }] }), runDir),
    /mockup 2: .*not a bare/,
    "a mockup image outside the run folder throws"
  );
  assert(
    validateManifest(manifest([cell()], { mockups: [{ screen: 3, title: "x", image: null }] }), runDir).mockups[0]!.image === null,
    "a mockup with image null validates"
  );
}

const PLAN = [
  "# Plan",
  "",
  "## Phase ui",
  "",
  "**UI check:** web — npm run dev",
  "- **States:** `ready` (mockup 1) · `empty`",
  "- **Themes:** light",
  "- **Widths:** 390",
  "",
  "## Phase core",
  "",
  "No UI here.",
  "",
].join("\n");

async function readText(file: string): Promise<string> {
  return fs.readFile(file, "utf8");
}

async function rejects(fn: () => Promise<unknown>, pattern: RegExp, msg: string): Promise<void> {
  try {
    await fn();
  } catch (err) {
    const message = (err as Error).message;
    assert(pattern.test(message), `${msg} (${message.split("\n")[0]})`);
    return;
  }
  throw new Error(`FAIL: ${msg} — did not throw`);
}

async function diskCases(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-evidence-"));
  console.log(`tmp project: ${root}`);
  await initProject(root);

  // ── the gitignore line ────────────────────────────────────────────────────

  const ignore = path.join(specsDir(root), ".gitignore");
  const count = (s: string) => s.split("\n").filter((l) => l.trim() === EVIDENCE_IGNORE_LINE).length;
  assert(count(await readText(ignore)) === 1, "a fresh specs root ignores the evidence folder");
  await ensureSpecsRoot(root);
  assert(count(await readText(ignore)) === 1, "ensureSpecsRoot is idempotent — no duplicate ignore line");
  await fs.writeFile(ignore, ".cache/\nmy-own-line", "utf8");
  await ensureSpecsRoot(root);
  const edited = await readText(ignore);
  assert(
    edited === `.cache/\nmy-own-line\n${EVIDENCE_IGNORE_LINE}\n`,
    "a hand-edited .gitignore gets the line appended, other lines untouched"
  );

  // ── feature fixture ───────────────────────────────────────────────────────

  const f = await createFeature("Evidence feature", root);
  await createDocument({ featureId: f.id, stage: "plan", title: "Evidence plan", body: PLAN }, root);
  await createTask({ featureId: f.id, title: "UI work", phase: "ui", complexity: 1 }, root);
  await createTask({ featureId: f.id, title: "Core work", phase: "core", complexity: 1 }, root);
  const base = evidenceDir(f.slug, "ui", root);

  const first = await nextEvidenceRun(f.id, "ui", root);
  assert(first.run === "r1" && first.dir === path.join(base, "r1"), "the first run is r1 under the phase's evidence folder");
  await rejects(() => nextEvidenceRun("feat-nope", "ui", root), /Unknown feature/, "nextEvidenceRun throws on an unknown feature");

  // A crashed run: PNGs, no manifest.
  await fs.mkdir(first.dir, { recursive: true });
  await fs.writeFile(path.join(first.dir, "ready--light--390.png"), "png");
  assert((await getUiEvidence(f.id, undefined, root)).length === 0, "a crashed run without a manifest is not listed");
  const second = await nextEvidenceRun(f.id, "ui", root);
  assert(second.run === "r2", "a crashed run still takes its number — the next run is r2");

  // ── recordUiEvidence ──────────────────────────────────────────────────────

  await fs.mkdir(second.dir, { recursive: true });
  await fs.writeFile(path.join(second.dir, "ready--light--390.png"), "png");
  await fs.writeFile(path.join(second.dir, "mockup--1.png"), "png");
  await fs.writeFile(path.join(second.dir, "stray.png"), "png");
  const m2 = manifest([cell()], {
    featureId: f.id,
    phase: "ui",
    run: "r2",
    mockups: [{ screen: 1, title: "Ready", image: "mockup--1.png" }],
  });

  const rec = await recordUiEvidence({ featureId: f.id, phase: "ui", run: "r2", manifest: m2 }, root);
  assert(rec.path === path.join(second.dir, "manifest.json"), "recordUiEvidence writes <run>/manifest.json");
  const written = JSON.parse(await readText(rec.path));
  assert(written.run === "r2" && written.cells.length === 1, "the written manifest is the validated manifest");
  assert(!rec.complete, "the result holds the manifest to the plan's UI check (one state missing)");
  assert(rec.missingCells.map((c) => c.state).join(",") === "empty", "missingCells names the expected cell the manifest skipped");
  const again = await recordUiEvidence({ featureId: f.id, phase: "ui", run: "r2", manifest: m2 }, root);
  assert(again.path === rec.path, "recording the same run twice is idempotent");
  assert((await nextEvidenceRun(f.id, "ui", root)).run === "r3", "after r2 the next run is r3");

  const coreRun = (await nextEvidenceRun(f.id, "core", root)).dir;
  await fs.mkdir(coreRun, { recursive: true });
  await fs.writeFile(path.join(coreRun, "home--light--390.png"), "png");
  const legacy = await recordUiEvidence(
    {
      featureId: f.id,
      phase: "core",
      run: "r1",
      manifest: manifest([cell({ state: "home", screenshot: "home--light--390.png" })], { featureId: f.id, phase: "core" }),
    },
    root
  );
  assert(legacy.complete && legacy.missingCells.length === 0, "a phase with no UI check block falls back to the legacy rule");

  await rejects(
    () => recordUiEvidence({ featureId: "feat-nope", phase: "ui", run: "r2", manifest: m2 }, root),
    /Unknown feature/,
    "recordUiEvidence throws on an unknown feature"
  );
  await rejects(
    () => recordUiEvidence({ featureId: f.id, phase: "nope", run: "r2", manifest: m2 }, root),
    /Unknown phase/,
    "recordUiEvidence throws on an unknown phase"
  );
  for (const run of ["r0", "../r2", "R2", "r2/.."]) {
    await rejects(
      () => recordUiEvidence({ featureId: f.id, phase: "ui", run, manifest: m2 }, root),
      /Invalid run/,
      `recordUiEvidence refuses run "${run}"`
    );
  }
  await rejects(
    () => recordUiEvidence({ featureId: f.id, phase: "ui", run: "r2", manifest: { ...m2, phase: "core" } }, root),
    /names .*expected/,
    "a manifest naming another phase is refused"
  );
  await rejects(
    () => recordUiEvidence({ featureId: f.id, phase: "ui", run: "r3", manifest: { ...m2, run: "r3" } }, root),
    /not in the run folder/,
    "a manifest whose PNGs are not in its run folder is refused"
  );
  await fs.mkdir(path.join(base, "r4"), { recursive: true });
  await fs.writeFile(path.join(base, "r4", "manifest.json"), "{ not json", "utf8");

  // ── getUiEvidence ─────────────────────────────────────────────────────────

  const all = await getUiEvidence(f.id, undefined, root);
  assert(all.map((p) => p.phase).join(",") === "ui,core", "without a phase, every phase with runs is listed");
  assert(
    all[0]!.runs.map((r) => r.run).join(",") === "r2",
    "only runs with a valid manifest are listed (r1 crashed, r4 unreadable)"
  );
  const ui = await getUiEvidence(f.id, "ui", root);
  assert(ui.length === 1 && ui[0]!.runs[0]!.manifest.cells.length === 1, "a named phase returns its runs and manifests");
  await createTask({ featureId: f.id, title: "Later work", phase: "later", complexity: 1 }, root);
  const later = await getUiEvidence(f.id, "later", root);
  assert(later.length === 1 && later[0]!.runs.length === 0, "a named phase with no runs returns an empty run list");
  assert((await getUiEvidence(f.id, "nope", root)).length === 0, "an unknown phase yields []");
  assert((await getUiEvidence("feat-nope", undefined, root)).length === 0, "an unknown feature yields []");

  // ── resolveEvidenceFile ───────────────────────────────────────────────────

  const good = await resolveEvidenceFile(f.id, "ui", "r2", "ready--light--390.png", root);
  assert(good === path.join(second.dir, "ready--light--390.png"), "a screenshot named in the manifest resolves");
  assert(
    (await resolveEvidenceFile(f.id, "ui", "r2", "mockup--1.png", root)) === path.join(second.dir, "mockup--1.png"),
    "a mockup image named in the manifest resolves"
  );
  const nulls: [string, string, string, string, string][] = [
    ["feat-nope", "ui", "r2", "ready--light--390.png", "an unknown feature"],
    [f.id, "nope", "r2", "ready--light--390.png", "an unknown phase"],
    [f.id, "../ui", "r2", "ready--light--390.png", "a traversal phase"],
    [f.id, "ui", "../r2", "ready--light--390.png", "a traversal run"],
    [f.id, "ui", "r0", "ready--light--390.png", "a malformed run"],
    [f.id, "ui", "r1", "ready--light--390.png", "a crashed run (no manifest), file on disk"],
    [f.id, "ui", "r2", "../r1/ready--light--390.png", "a traversal file"],
    [f.id, "ui", "r2", "%2e%2e/manifest.json", "an encoded traversal file"],
    [f.id, "ui", "r2", "manifest.json", "the manifest itself"],
    [f.id, "ui", "r2", "stray.png", "a PNG on disk the manifest does not name"],
    [f.id, "core", "r2", "ready--light--390.png", "another phase's run"],
  ];
  for (const [fid, phase, run, file, why] of nulls) {
    assert((await resolveEvidenceFile(fid, phase, run, file, root)) === null, `resolveEvidenceFile → null for ${why}`);
  }
  await fs.rm(path.join(second.dir, "mockup--1.png"));
  assert(
    (await resolveEvidenceFile(f.id, "ui", "r2", "mockup--1.png", root)) === null,
    "a file named in the manifest but gone from disk → null"
  );
}

async function main(): Promise<void> {
  pureCases();
  await validateCases();
  await diskCases();
  console.log("\nAll UI evidence assertions passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
