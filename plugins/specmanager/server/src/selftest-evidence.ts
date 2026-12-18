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
  setPhaseMeta,
  recordPolish,
  readPolish,
  validateSuggestions,
  POLISH_FILE,
  fileSha256,
  cellStatus,
  lastLooked,
  UiEvidenceManifestSchema,
  UiCheckStateSchema,
  evidenceReferences,
  previousRun,
  carryBlock,
  fillCarried,
  carryProblems,
  lookProblems,
  writeDocument,
  designMdPath,
} from "./core/index.js";
import type { RecordPolishInput, UiEvidenceCell, UiEvidenceManifest } from "./core/index.js";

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

  assert(web.matrix!.states.every((s) => s.zoom === false), "a block with no `zoom` parses every state with zoom: false");
  const zoomed = parseUiCheck(
    "**UI check:** web — x\n- **States:** `a` (mockup 3; zoom) · `b` (Zoom; simulated: ?f=b) · `c` (mockup 1; zoomed in)\n- **Themes:** light\n- **Widths:** 390"
  )!;
  const [za, zb, zc] = zoomed.matrix!.states;
  assert(za!.zoom && za!.mockupScreen === 3 && za!.reach === null, "`(mockup 3; zoom)` sets zoom and keeps it out of reach");
  assert(zb!.zoom && zb!.reach === "simulated: ?f=b", "`Zoom` in any case sets zoom; the other parts stay reach");
  assert(!zc!.zoom && zc!.reach === "zoomed in", "a part that only contains zoom is reach, not the flag");
  assert(zoomed.cells.length === 3, "zoom adds no cells");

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

  // ── optional fields (zoom, look, carriedFrom, references) ────────────────

  const old = UiEvidenceManifestSchema.safeParse(manifest([cell()]));
  assert(old.success, "a manifest from before look/carriedFrom/references still parses");
  assert(
    old.success && old.data.references === undefined && old.data.cells[0]!.look === undefined && old.data.cells[0]!.carriedFrom === undefined,
    "an old manifest gets no look, carriedFrom or references"
  );
  const fresh = UiEvidenceManifestSchema.parse(
    manifest([cell({ look: "sheet" }), cell({ state: "b", carriedFrom: "r1" })], {
      references: { design: "a", designMd: null, uiCheck: "c" },
    })
  );
  assert(
    fresh.cells[0]!.look === "sheet" && fresh.cells[1]!.carriedFrom === "r1" && fresh.references?.uiCheck === "c",
    "look, carriedFrom and references survive a parse (not stripped)"
  );
  assert(!UiEvidenceManifestSchema.safeParse(manifest([cell({ look: "glance" as "sheet" })])).success, "look is sheet or full only");
  assert(!UiEvidenceManifestSchema.safeParse(manifest([cell({ carriedFrom: "1" })])).success, "carriedFrom must be r<n>");
  const oldState = UiCheckStateSchema.parse({ id: "a", label: "a", mockupScreen: null, reach: null });
  assert(oldState.zoom === false, "a UI check state without zoom defaults to zoom: false");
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
  const m2 = manifest([cell({ look: "sheet" })], {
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

type Suggestion = { id: string; rank: number; reason: string; screenshots: string[] };

function suggestion(n: number, over: Partial<Suggestion> = {}): Suggestion {
  return { id: `p${n}`, rank: n, reason: `tighten spacing ${n}`, screenshots: ["ready--light--390.png"], ...over };
}

async function writeRun(slug: string, phase: string, run: string, root: string, featureId: string): Promise<void> {
  const dir = path.join(evidenceDir(slug, phase, root), run);
  await fs.mkdir(dir, { recursive: true });
  const m = manifest([cell()], { featureId, phase, run, mockups: [{ screen: 1, title: "Ready", image: "mockup--1.png" }] });
  await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify(m), "utf8");
}

async function polishCases(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-polish-"));
  await initProject(root);
  const f = await createFeature("Polish feature", root);
  await createTask({ featureId: f.id, title: "UI", phase: "ui", complexity: 1 }, root);
  await createTask({ featureId: f.id, title: "Core", phase: "core", complexity: 1 }, root);
  await createTask({ featureId: f.id, title: "Polish", phase: "pol", complexity: 1 }, root);
  await setPhaseMeta(f.id, "pol", { testCommand: "none", kind: "polish" }, root);
  await writeRun(f.slug, "ui", "r1", root, f.id);
  await writeRun(f.slug, "pol", "r1", root, f.id);
  const badDir = path.join(evidenceDir(f.slug, "ui", root), "r3");
  await fs.mkdir(badDir, { recursive: true });
  await fs.writeFile(path.join(badDir, "manifest.json"), "{ not json", "utf8");

  const empty = await readPolish(f.id, root);
  assert(empty.rounds.length === 0 && empty.backlog.length === 0, "readPolish with no polish.json is empty");
  await rejects(() => readPolish("feat-nope", root), /Unknown feature/, "readPolish throws on an unknown feature");

  // ── refusals (nothing is written) ──────────────────────────────────────────

  const rec = (over: Partial<RecordPolishInput>) => recordPolish({ featureId: f.id, phase: "ui", run: "r1", ...over }, root);
  const refusals: [Partial<RecordPolishInput>, RegExp, string][] = [
    [{ featureId: "feat-nope", suggestions: [suggestion(1)] }, /Unknown feature/, "an unknown feature"],
    [{ phase: "nope", suggestions: [suggestion(1)] }, /Unknown phase/, "an unknown phase"],
    [{ run: "r0", suggestions: [suggestion(1)] }, /Invalid run/, "a malformed run (r0)"],
    [{ run: "../r1", suggestions: [suggestion(1)] }, /Invalid run/, "a traversal run"],
    [{}, /needs suggestions, picked or polishPhase/, "no optional input"],
    [{ run: "r2", suggestions: [suggestion(1)] }, /No evidence manifest for ui\/r2/, "a run with no manifest"],
    [{ run: "r3", suggestions: [suggestion(1)] }, /No evidence manifest for ui\/r3/, "a run with an invalid manifest"],
    [{ phase: "core", suggestions: [suggestion(1)] }, /No evidence manifest for core\/r1/, "a phase with no evidence run"],
    [{ suggestions: Array.from({ length: 9 }, (_, i) => suggestion(i + 1)) }, /9 suggestions, at most 8/, "more than 8 suggestions"],
    [{ suggestions: [{ id: "x1", rank: 1, reason: "r", screenshots: [] } as Suggestion] }, /suggestion 1:/, "a schema failure (bad id, no screenshots)"],
    [{ suggestions: [suggestion(1), suggestion(2, { id: "p1" })] }, /duplicate id p1/, "a duplicate id"],
    [{ suggestions: [suggestion(1), suggestion(2, { rank: 1 })] }, /duplicate rank 1/, "a duplicate rank"],
    [{ suggestions: [suggestion(1, { reason: "" })] }, /reason is empty/, "an empty reason"],
    [{ suggestions: [suggestion(1, { reason: "   " })] }, /reason is empty/, "a blank reason"],
    [{ suggestions: [suggestion(1, { reason: "one\ntwo" })] }, /reason must be one line/, "a reason with a newline"],
    [{ suggestions: [suggestion(1, { reason: "x".repeat(161) })] }, /161 chars, at most 160/, "a reason over 160 chars"],
    [{ suggestions: [suggestion(1, { screenshots: ["mockup--1.png"] })] }, /"mockup--1.png" is not a screenshot/, "a mockup PNG as screenshot"],
    [{ suggestions: [suggestion(1, { screenshots: ["absent--light--390.png"] })] }, /not a screenshot in the run's manifest/, "a PNG the manifest does not name"],
    [{ picked: ["p1"] }, /no polish round to pick from/, "picked without a round"],
    [{ polishPhase: "pol" }, /has no polish round/, "polishPhase without a round"],
  ];
  for (const [over, pattern, why] of refusals) {
    await rejects(() => rec(over), pattern, `recordPolish refuses ${why}`);
  }
  assert(
    !(await fs.stat(path.join(specsDir(root), "features", f.slug, POLISH_FILE)).catch(() => null)),
    "no refusal writes polish.json"
  );
  assert(
    validateSuggestions([suggestion(1, { reason: "x".repeat(160) })], new Set(["ready--light--390.png"])).length === 1,
    "a 160-char reason is allowed"
  );

  // ── first round, then the one-round rule ──────────────────────────────────

  const first = await rec({ suggestions: [suggestion(2), suggestion(1)] });
  assert(first.round !== null && first.backlogged === 0, "the first suggestions on a build phase make a round");
  assert(first.round!.suggestions.map((s) => s.id).join(",") === "p1,p2", "round suggestions are sorted by rank");
  assert(first.round!.picked === null && first.round!.polishPhase === null, "a new round is undecided");
  assert(first.path.endsWith(path.join(f.slug, POLISH_FILE)), "polishPath is features/<slug>/polish.json");

  const second = await rec({ suggestions: [suggestion(1, { reason: "later idea" })] });
  assert(second.round === null && second.backlogged === 1, "a second round on the same phase goes to the backlog");
  const onPolish = await recordPolish(
    { featureId: f.id, phase: "pol", run: "r1", suggestions: [suggestion(1), suggestion(2)] },
    root
  );
  assert(onPolish.round === null && onPolish.backlogged === 2, "suggestions on a polish-kind phase go to the backlog");

  const afterBacklog = await readPolish(f.id, root);
  assert(afterBacklog.rounds.length === 1, "backlogged suggestions add no round");
  assert(afterBacklog.backlog.length === 3, "the backlog holds every backlogged item");
  const b0 = afterBacklog.backlog[0]!;
  assert(b0.phase === "ui" && b0.run === "r1" && b0.reason === "later idea", "a backlog item keeps its phase, run and reason");
  assert(!Number.isNaN(Date.parse(b0.createdAt)), "a backlog item carries an ISO createdAt");
  assert(afterBacklog.backlog.slice(1).every((b) => b.phase === "pol" && b.run === "r1"), "polish-phase backlog items name the polish phase");

  // ── picked and polishPhase, once each ─────────────────────────────────────

  await rejects(() => rec({ picked: ["p9"] }), /Unknown polish ids: p9/, "recordPolish refuses a pick not in the round");
  const picked = await rec({ picked: ["p2", "p2"] });
  assert(picked.round!.picked!.join(",") === "p2" && picked.round!.decidedAt !== null, "picked dedupes ids and sets decidedAt");
  await rejects(() => rec({ picked: [] }), /already picked/, "recordPolish refuses a second picked");
  const withPhase = await rec({ polishPhase: "pol" });
  assert(withPhase.round!.polishPhase === "pol", "polishPhase is set on the round");
  await rejects(() => rec({ polishPhase: "other" }), /already set/, "recordPolish refuses polishPhase twice");

  const final = await readPolish(f.id, root);
  assert(final.rounds[0]!.picked!.join(",") === "p2" && final.rounds[0]!.polishPhase === "pol", "readPolish returns the decided round");
}

async function compareCases(): Promise<void> {
  // ── evidence-compare: fileSha256, cellStatus, lastLooked (R9) ────────────

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sm-compare-"));
  const prev = path.join(dir, "r1");
  const run = path.join(dir, "r2");
  await fs.mkdir(prev);
  await fs.mkdir(run);
  const put = (d: string, name: string, bytes: string): Promise<void> => fs.writeFile(path.join(d, name), bytes);
  await put(prev, "same.png", "A");
  await put(run, "same.png", "A");
  await put(prev, "diff.png", "A");
  await put(run, "diff.png", "B");
  await put(run, "fresh.png", "C");

  assert(fileSha256(path.join(dir, "absent.png")) === null, "fileSha256 is null for an absent file");
  assert(
    fileSha256(path.join(prev, "same.png")) === "559aead08264d5795d3909718cdd05abd49572e84fe55590eef31a88a08fdffd",
    "fileSha256 is the hex SHA-256 of the bytes"
  );

  const cell = (over: Partial<UiEvidenceCell> = {}): UiEvidenceCell => ({
    state: "a", theme: "light", width: "390", screenshot: "same.png", mockupScreen: null,
    reached: { how: "real", detail: "x" }, uncaptured: null, issues: [], ...over,
  });
  const clean = cell();
  assert(cellStatus("same.png", run, null, clean) === "new", "no previous run ⇒ new");
  assert(cellStatus("same.png", run, prev) === "new", "no previous cell ⇒ new");
  assert(cellStatus("fresh.png", run, prev, clean) === "new", "no previous file ⇒ new");
  assert(cellStatus("diff.png", run, prev, clean) === "changed", "different bytes ⇒ changed");
  assert(cellStatus("same.png", run, prev, clean) === "unchanged", "same bytes, clean earlier cell ⇒ unchanged");
  const issue = (severity: "high" | "medium" | "low", kind: "mismatch" | "spec-conflict" | "taste") => [{ severity, kind, text: "t" }];
  assert(cellStatus("same.png", run, prev, cell({ issues: issue("high", "mismatch") })) === "recheck", "same bytes, earlier high mismatch ⇒ recheck");
  assert(cellStatus("same.png", run, prev, cell({ issues: issue("medium", "mismatch") })) === "recheck", "same bytes, earlier medium mismatch ⇒ recheck");
  assert(cellStatus("same.png", run, prev, cell({ issues: issue("low", "spec-conflict") })) === "recheck", "same bytes, earlier spec-conflict ⇒ recheck");
  assert(cellStatus("same.png", run, prev, cell({ issues: issue("low", "mismatch") })) === "unchanged", "a low mismatch does not force a recheck");
  assert(cellStatus("same.png", run, prev, cell({ issues: issue("high", "taste") })) === "unchanged", "taste never forces a recheck");
  assert(cellStatus("diff.png", run, prev, cell({ issues: issue("high", "mismatch") })) === "changed", "changed wins over recheck");

  assert(lastLooked(clean, "r2") === "r2", "lastLooked is the previous run when the cell was looked at there");
  assert(lastLooked({ ...clean, carriedFrom: "r1" }, "r2") === "r1", "lastLooked follows carriedFrom back to the first run");

  await fs.rm(dir, { recursive: true, force: true });
}

const CARRY_MOCKUPS = '<section class="sm-screen"><p>Ready</p></section>';

/** A tmp project with one feature: a plan with a `ui` phase check and a Design doc. */
async function carryProject(): Promise<{ root: string; featureId: string; slug: string; designId: string; planId: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-carry-"));
  await initProject(root);
  const f = await createFeature("Carry feature", root);
  const plan = await createDocument({ featureId: f.id, stage: "plan", title: "Carry plan", body: PLAN }, root);
  const design = await createDocument({ featureId: f.id, stage: "design", title: "Carry design", body: CARRY_MOCKUPS }, root);
  await createTask({ featureId: f.id, title: "UI work", phase: "ui", complexity: 1 }, root);
  await createTask({ featureId: f.id, title: "Core work", phase: "core", complexity: 1 }, root);
  return { root, featureId: f.id, slug: f.slug, designId: design.frontmatter.id, planId: plan.frontmatter.id };
}

async function carryCases(): Promise<void> {
  // ── evidence-carry: evidenceReferences, previousRun, carryBlock (R12) ─────

  const p = await carryProject();
  const refs = await evidenceReferences(p.featureId, "ui", p.root);
  const hex = /^[0-9a-f]{64}$/;
  assert(hex.test(refs.design!) && hex.test(refs.designMd!) && hex.test(refs.uiCheck), "evidenceReferences hashes the Design doc, DESIGN.md and the UI check");
  assert(JSON.stringify(await evidenceReferences(p.featureId, "ui", p.root)) === JSON.stringify(refs), "evidenceReferences is stable when nothing changed");
  const coreRefs = await evidenceReferences(p.featureId, "core", p.root);
  assert(coreRefs.uiCheck !== refs.uiCheck && coreRefs.design === refs.design, "a phase with no UI check hashes differently from one with a check");

  await writeDocument({ id: p.planId, body: PLAN.replace("- **Themes:** light", "- **Themes:** light, dark") }, p.root);
  assert((await evidenceReferences(p.featureId, "ui", p.root)).uiCheck !== refs.uiCheck, "editing the UI check block changes its hash");
  await writeDocument({ id: p.planId, body: PLAN.replace("## Phase core\n\nNo UI here.", "## Phase core\n\nStill no UI.") }, p.root);
  assert((await evidenceReferences(p.featureId, "ui", p.root)).uiCheck === refs.uiCheck, "editing another phase leaves the UI check hash as it was");
  await writeDocument({ id: p.designId, body: CARRY_MOCKUPS.replace("Ready", "Ready now") }, p.root);
  const designChanged = await evidenceReferences(p.featureId, "ui", p.root);
  assert(designChanged.design !== refs.design && designChanged.designMd === refs.designMd, "editing the mockups changes only the design hash");
  const md = await fs.readFile(designMdPath(p.root), "utf8");
  await fs.writeFile(designMdPath(p.root), md + "\nA new line.\n", "utf8");
  assert((await evidenceReferences(p.featureId, "ui", p.root)).designMd !== refs.designMd, "editing DESIGN.md changes its hash");
  await fs.rm(designMdPath(p.root));
  assert((await evidenceReferences(p.featureId, "ui", p.root)).designMd === null, "no DESIGN.md ⇒ designMd: null");
  const bare = await createFeature("No design", p.root);
  assert((await evidenceReferences(bare.id, "ui", p.root)).design === null, "no Design doc ⇒ design: null");

  // previousRun
  const base = evidenceDir(p.slug, "ui", p.root);
  assert((await previousRun(p.slug, "ui", "r1", p.root)) === null, "no runs ⇒ previousRun is null");
  const put = async (run: string, m: UiEvidenceManifest | null): Promise<void> => {
    await fs.mkdir(path.join(base, run), { recursive: true });
    if (m) await fs.writeFile(path.join(base, run, "manifest.json"), JSON.stringify(m), "utf8");
  };
  await put("r1", manifest([cell()], { featureId: p.featureId, run: "r1" }));
  await put("r2", null);
  await put("r3", manifest([cell()], { featureId: p.featureId, run: "r3" }));
  await put("r10", manifest([cell()], { featureId: p.featureId, run: "r10" }));
  const before3 = await previousRun(p.slug, "ui", "r3", p.root);
  assert(before3?.run === "r1" && before3.dir === path.join(base, "r1"), "previousRun skips a crashed run (r2) and returns r1 before r3");
  assert((await previousRun(p.slug, "ui", "r4", p.root))?.run === "r3", "previousRun returns the latest manifest run below the given run");
  assert((await previousRun(p.slug, "ui", "r11", p.root))?.manifest.run === "r10", "previousRun orders runs by number, not by name (r10 after r3)");
  assert((await previousRun(p.slug, "ui", "r1", p.root)) === null, "nothing below r1 ⇒ null");

  // carryBlock: the reasons carry is off
  const stamped = manifest([cell()], { references: refs });
  assert(carryBlock(stamped, refs, "web") === null, "same references, no conflict, same platform ⇒ carry allowed");
  assert(/without references/.test(carryBlock(manifest([cell()]), refs, "web") ?? ""), "a previous run with no references blocks carry");
  assert(/mockups changed/.test(carryBlock(stamped, { ...refs, design: "x" }, "web") ?? ""), "changed mockups block carry");
  assert(/mockups changed/.test(carryBlock(stamped, { ...refs, design: null }, "web") ?? ""), "a Design doc that disappeared blocks carry");
  assert(/DESIGN\.md changed/.test(carryBlock(stamped, { ...refs, designMd: "x" }, "web") ?? ""), "a changed DESIGN.md blocks carry");
  assert(/UI check block changed/.test(carryBlock(stamped, { ...refs, uiCheck: "x" }, "web") ?? ""), "a changed UI check block blocks carry");
  const conflicted = manifest([cell({ issues: [{ severity: "low", kind: "spec-conflict", text: "mockup vs R2" }] })], { references: refs });
  assert(/spec-conflict/.test(carryBlock(conflicted, refs, "web") ?? ""), "any spec-conflict in the previous run blocks carry");
  assert(/platform changed/.test(carryBlock(stamped, refs, "ios") ?? ""), "a different platform blocks carry");

  await fs.rm(p.root, { recursive: true, force: true });
}

function fillCases(): void {
  // ── evidence-carry: fillCarried (R11) ─────────────────────────────────────

  const earlier = manifest([
    cell({ mockupScreen: 2, reached: { how: "simulated", detail: "?fixture=ready" }, issues: [{ severity: "low", kind: "taste", text: "tighter" }], words: 7, look: "sheet" }),
    cell({ theme: "dark", screenshot: "ready--dark--390.png" }),
  ]);
  const stub = { state: "ready", theme: "light", width: "390", screenshot: "ready--light--390.png", carriedFrom: "r1" };
  const looked = cell({ theme: "dark", screenshot: "ready--dark--390.png", look: "full" });
  const raw = { ...manifest([]), run: "r2", cells: [stub, looked] };
  const before = JSON.stringify(raw);
  const out = fillCarried(raw, earlier) as UiEvidenceManifest;
  const c = out.cells[0]!;
  assert(c.mockupScreen === 2 && c.reached?.detail === "?fixture=ready", "fillCarried copies mockupScreen and reached from the previous cell");
  assert(c.issues.length === 1 && c.issues[0]!.text === "tighter" && c.words === 7, "fillCarried copies issues and words");
  assert(c.uncaptured === null && c.carriedFrom === "r1" && c.screenshot === "ready--light--390.png", "fillCarried sets uncaptured: null and keeps the stub's screenshot and carriedFrom");
  assert(c.look === undefined, "fillCarried does not copy the earlier look");
  assert(out.cells[1] === raw.cells[1], "a cell without carriedFrom is left as sent");
  assert(JSON.stringify(raw) === before, "fillCarried never mutates its input");
  assert(UiEvidenceManifestSchema.safeParse(out).success, "a filled stub passes the manifest schema");
  const sent = fillCarried({ ...raw, cells: [{ ...stub, issues: [{ severity: "high", kind: "mismatch", text: "hid it" }] }] }, earlier) as UiEvidenceManifest;
  assert(sent.cells[0]!.issues[0]!.text === "tighter", "issues sent on a stub are replaced by the earlier result");
  const noWords = fillCarried({ ...raw, cells: [{ ...stub, theme: "dark", screenshot: "ready--dark--390.png", words: 99 }] }, earlier) as UiEvidenceManifest;
  assert(noWords.cells[0]!.words === undefined, "words follow the earlier cell, even when it had none");
  const orphan = { ...stub, state: "gone" };
  assert((fillCarried({ ...raw, cells: [orphan] }, earlier) as UiEvidenceManifest).cells[0] === orphan, "a stub with no previous cell is left for the checks to refuse");
  assert(fillCarried(raw, null) === raw, "no previous run ⇒ the manifest is returned as sent");
  assert(fillCarried("nope", earlier) === "nope", "a non-object is returned as sent");
}

async function carryProblemCases(): Promise<void> {
  // ── evidence-carry: carryProblems, the six refusals (R13) ─────────────────

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sm-carry-"));
  const prevDir = path.join(dir, "r2");
  const runDir = path.join(dir, "r3");
  await fs.mkdir(prevDir);
  await fs.mkdir(runDir);
  for (const name of ["a", "twice", "hi", "diff", "gone"]) await fs.writeFile(path.join(prevDir, `${name}.png`), "same");
  for (const name of ["a", "twice", "hi", "new"]) await fs.writeFile(path.join(runDir, `${name}.png`), "same");
  await fs.writeFile(path.join(runDir, "diff.png"), "other");

  const refs = { design: "d", designMd: "m", uiCheck: "u" };
  const at = (state: string, over: Partial<UiEvidenceCell> = {}): UiEvidenceCell =>
    cell({ state, screenshot: `${state}.png`, ...over });
  const prevManifest = manifest(
    [
      at("a"),
      at("twice", { carriedFrom: "r1" }),
      at("hi", { issues: [{ severity: "medium", kind: "mismatch", text: "spacing" }] }),
      at("unc", { screenshot: null, reached: null, uncaptured: "unreachable" }),
      at("diff"),
      at("gone"),
    ],
    { run: "r2", references: refs }
  );
  const prev = { run: "r2", dir: prevDir, manifest: prevManifest };
  const carry = (state: string, from = "r2") => at(state, { carriedFrom: from });
  const now = (cells: UiEvidenceCell[]) => manifest(cells, { run: "r3" });
  const problems = (cells: UiEvidenceCell[], p: typeof prev | null = prev, refsNow = refs) =>
    carryProblems(now(cells), p, runDir, refsNow);

  assert(problems([carry("a"), at("diff", { look: "full" })]).length === 0, "a clean, byte-identical cell carried from its last look is accepted");
  assert(problems([at("a", { look: "sheet" })]).length === 0, "a manifest with no carried cell has no carry problems");
  assert(problems([carry("twice", "r1")]).length === 0, "a cell carried twice still names the first run, and is accepted");

  const one = (cells: UiEvidenceCell[], re: RegExp, msg: string, p: typeof prev | null = prev, refsNow = refs): void => {
    const got = problems(cells, p, refsNow);
    assert(got.length >= 1 && got.every((g) => re.test(g)), `${msg} (${got[0]})`);
  };
  one([carry("a")], /no previous run/, "refusal 1: carried with no previous run", null);
  one([carry("a")], /carry is off: the mockups changed/, "refusal 2: carried while carryBlock says carry is off", prev, { ...refs, design: "x" });
  one([carry("unc")], /no captured cell/, "refusal 3: the previous cell is uncaptured");
  one([carry("new")], /no captured cell/, "refusal 3: the previous run has no such cell");
  one([carry("hi")], /mismatch or a spec-conflict/, "refusal 4: the previous cell had a medium mismatch");
  one([carry("diff")], /differs from r2/, "refusal 5: the two screenshots differ");
  one([carry("gone")], /screenshot is missing/, "refusal 5: this run's screenshot is missing");
  one([carry("twice", "r2")], /should name r1/, "refusal 6: carriedFrom must name the run of the last look (r1, not r2)");
  one([carry("a", "r1")], /should name r2/, "refusal 6: a cell looked at in r2 carries from r2");

  const all = problems([carry("hi"), carry("diff"), carry("a")]);
  assert(all.length === 2 && all.some((p) => p.includes("hi")) && all.some((p) => p.includes("diff")), "every refused cell is listed, the good one is not");
  await fs.rm(dir, { recursive: true, force: true });
}

function lookCases(): void {
  // ── evidence-carry: lookProblems (R16, R19, R22) ──────────────────────────

  const check = parseUiCheck(
    "**UI check:** web — x\n- **States:** `ready` (mockup 1) · `fees` (mockup 2; zoom)\n- **Themes:** light\n- **Widths:** 390"
  )!;
  const fees = (over: Partial<UiEvidenceCell> = {}) => cell({ state: "fees", screenshot: "fees--light--390.png", ...over });
  const looks = (cells: UiEvidenceCell[]) => lookProblems(check, manifest(cells));

  assert(looks([cell({ look: "sheet" }), fees({ look: "full" })]).length === 0, "sheet on a plain state and full on a zoom state are accepted");
  assert(looks([cell({ carriedFrom: "r1" }), fees({ carriedFrom: "r1" })]).length === 0, "carried cells need no look, zoom state included");
  assert(looks([cell({ screenshot: null, reached: null, uncaptured: "no browser" })]).length === 0, "an uncaptured cell needs no look");
  const missing = looks([cell()]);
  assert(missing.length === 1 && /look: "sheet" or "full"/.test(missing[0]!), "a captured cell with no look and no carry is refused");
  const zoom = looks([fees({ look: "sheet" })]);
  assert(zoom.length === 1 && /zoom, so look at it full size/.test(zoom[0]!), "look: sheet on a zoom state is refused");
  assert(/not both/.test(looks([cell({ look: "full", carriedFrom: "r1" })])[0] ?? ""), "a cell both looked at and carried is refused");
  assert(/uncaptured cell/.test(looks([cell({ screenshot: null, reached: null, uncaptured: "x", look: "sheet" })])[0] ?? ""), "an uncaptured cell with a look is refused");
  assert(looks([cell(), fees({ look: "sheet" })]).length === 2, "every look problem is listed");
  const legacy = parseUiCheck(LEGACY_LINE)!;
  assert(lookProblems(legacy, manifest([cell()])).length === 0, "a legacy check has no look rule (R22)");
}

async function recordCarryCases(): Promise<void> {
  // ── recordUiEvidence: fill, check, stamp, return carried (R11–R13, R19) ───

  const p = await carryProject();
  const base = evidenceDir(p.slug, "ui", p.root);
  const write = async (run: string, files: Record<string, string>): Promise<void> => {
    await fs.mkdir(path.join(base, run), { recursive: true });
    for (const [name, bytes] of Object.entries(files)) await fs.writeFile(path.join(base, run, name), bytes);
  };
  const ready = (over: Partial<UiEvidenceCell> = {}) => cell({ look: "sheet", ...over });
  const empty = (over: Partial<UiEvidenceCell> = {}) =>
    cell({ state: "empty", screenshot: "empty--light--390.png", mockupScreen: null, look: "full", ...over });
  const rec = (run: string, cells: unknown[]) =>
    recordUiEvidence({ featureId: p.featureId, phase: "ui", run, manifest: { ...manifest([], { featureId: p.featureId, run }), cells } }, p.root);

  await write("r1", { "ready--light--390.png": "R", "empty--light--390.png": "E" });
  const low = [{ severity: "low" as const, kind: "taste" as const, text: "softer shadow" }];
  const r1 = await rec("r1", [ready({ issues: low, words: 9 }), empty()]);
  const refs = await evidenceReferences(p.featureId, "ui", p.root);
  const w1 = JSON.parse(await readText(r1.path)) as UiEvidenceManifest;
  assert(JSON.stringify(w1.references) === JSON.stringify(refs), "recordUiEvidence stamps references on the written manifest");
  assert(r1.carried === 0 && r1.complete, "a first run carries nothing and is complete");

  await rejects(
    () => rec("r1", [ready(), { ...empty(), look: undefined }]),
    /look: "sheet" or "full"/,
    "a captured cell with no look is refused at record time"
  );

  // r2: ready unchanged (carried), empty changed (looked at).
  await write("r2", { "ready--light--390.png": "R", "empty--light--390.png": "E2" });
  const stub = { state: "ready", theme: "light", width: "390", screenshot: "ready--light--390.png", carriedFrom: "r1" };
  const r2 = await rec("r2", [stub, empty()]);
  assert(r2.carried === 1, "the result counts carried cells (carried: 1)");
  assert(r2.complete && r2.missingCells.length === 0 && r2.uncaptured.length === 0, "coverage counts a carried cell as captured");
  assert(r2.blocking.length === 0 && r2.conflicts.length === 0, "a carried cell's copied low issue does not block");
  const w2 = JSON.parse(await readText(r2.path)) as UiEvidenceManifest;
  const carried = w2.cells.find((c) => c.state === "ready")!;
  assert(
    carried.carriedFrom === "r1" && carried.issues[0]!.text === "softer shadow" && carried.words === 9 && carried.reached !== null && carried.uncaptured === null,
    "the written manifest holds the filled carried cell"
  );

  // r3: ready carried twice still names r1; empty carried from r2.
  await write("r3", { "ready--light--390.png": "R", "empty--light--390.png": "E2" });
  const r3 = await rec("r3", [stub, { ...stub, state: "empty", screenshot: "empty--light--390.png", carriedFrom: "r2" }]);
  assert(r3.carried === 2, "a cell carried twice is accepted naming the first run");

  // r4: refusals are listed together, and nothing is written.
  await write("r4", { "ready--light--390.png": "changed", "empty--light--390.png": "E2" });
  await rejects(
    () => rec("r4", [{ ...stub, carriedFrom: "r3" }, { ...empty(), look: undefined }]),
    /differs from r3.*should name r1.*look: "sheet" or "full"/s,
    "a refusal lists every carry and look problem in one message"
  );
  assert(!(await fs.stat(path.join(base, "r4", "manifest.json")).catch(() => null)), "a refused manifest is not written");

  // A changed UI check block turns carry off.
  await writeDocument({ id: p.planId, body: PLAN.replace("`empty`", "`empty` (mockup 1; zoom)") }, p.root);
  await rejects(
    () => rec("r4", [{ ...stub, carriedFrom: "r1" }, empty({ look: "sheet" })]),
    /carry is off: the UI check block changed.*zoom, so look at it full size/s,
    "after the UI check changes, carrying is refused and a sheet look on a zoom state too"
  );
  await fs.rm(p.root, { recursive: true, force: true });
}

async function main(): Promise<void> {
  pureCases();
  await compareCases();
  await carryCases();
  fillCases();
  await carryProblemCases();
  lookCases();
  await recordCarryCases();
  await validateCases();
  await diskCases();
  await polishCases();
  console.log("\nAll UI evidence assertions passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
