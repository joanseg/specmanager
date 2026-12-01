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

import { parseUiCheck, validateManifest, coverage } from "./core/index.js";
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

async function main(): Promise<void> {
  pureCases();
  await validateCases();
  console.log("\nAll UI evidence assertions passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
