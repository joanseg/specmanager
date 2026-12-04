// Phase 1 end-to-end smoke test — runs entirely against @specmanager/core
// in a throwaway temp directory. Exits non-zero on the first failure.
//
// Usage: node dist/selftest.js
//
// Validates the exit criteria for Phase 1:
//   init → feature → PRD → approve → reopen → dependent flagged stale.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  initProject,
  createFeature,
  createDocument,
  writeDocument,
  setStatus,
  readDocumentById,
  checkGate,
  listStale,
  syncClaudeMd,
  syncDesignMd,
  scanUiSources,
  sanitizeDesignBriefBody,
  manifestPath,
  writeManifest,
  furthestStage,
  createTask,
  listDocuments,
  stageDir,
} from "./core/index.js";
import { checkMockupBudget } from "./core/word-budget.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  console.log(`ok — ${message}`);
}

async function main(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-selftest-"));
  console.log(`tmp project: ${root}`);

  // Seed a UI source file so scanUiSources has something to find.
  await fs.mkdir(path.join(root, "src/ui"), { recursive: true });
  await fs.writeFile(
    path.join(root, "src/ui/Button.tsx"),
    "export const Button = () => null;\n",
    "utf8"
  );
  await fs.writeFile(
    path.join(root, "src/ui/tokens.css"),
    ":root { --primary: #1A1C1E; --neutral: #F7F5F2; }\n",
    "utf8"
  );

  // 1. init
  const initRes = await initProject(root);
  assert(initRes.projectDir === root, "init returns project dir");
  const claudeMd1 = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(claudeMd1.includes("<!-- specmanager:start -->"), "CLAUDE.md has start marker");
  assert(claudeMd1.includes("<!-- specmanager:end -->"), "CLAUDE.md has end marker");
  assert(claudeMd1.includes("No features yet"), "CLAUDE.md notes no features yet");

  // 1.5 DESIGN.md created by init with the design markers and scanned tokens.
  assert(initRes.createdDesignMd === true, "init reports it created DESIGN.md");
  assert(
    initRes.designMd.endsWith("docs/DESIGN.md"),
    "init returns DESIGN.md path under docs/"
  );
  const designMd1 = await fs.readFile(initRes.designMd, "utf8");
  assert(
    designMd1.includes("<!-- specmanager:design:start -->"),
    "DESIGN.md has design start marker"
  );
  assert(
    designMd1.includes("<!-- specmanager:design:end -->"),
    "DESIGN.md has design end marker"
  );
  assert(designMd1.includes("primary:"), "DESIGN.md frontmatter includes primary token");
  assert(
    designMd1.includes("Button.tsx"),
    "DESIGN.md components section names the scanned component"
  );

  // Hand-edit OUTSIDE the markers — survives a refresh.
  const handEdited = `# Hand-written preamble\n\nUser-owned content above the markers.\n\n${designMd1}`;
  await fs.writeFile(initRes.designMd, handEdited, "utf8");
  await syncDesignMd(root, { mode: "refresh" });
  const designMd2 = await fs.readFile(initRes.designMd, "utf8");
  assert(
    designMd2.startsWith("# Hand-written preamble"),
    "DESIGN.md preamble preserved across refresh"
  );
  assert(
    designMd2.includes("<!-- specmanager:design:start -->"),
    "DESIGN.md still has markers after refresh"
  );

  // Idempotent: running refresh twice with no source changes produces identical bytes.
  await syncDesignMd(root, { mode: "refresh" });
  const designMd3 = await fs.readFile(initRes.designMd, "utf8");
  assert(designMd3 === designMd2, "DESIGN.md refresh is idempotent (byte-identical)");

  // 1.6 Regression — scanUiSources must find UI nested in a monorepo / plugin
  // layout (plugins/<name>/ui/src), not only root-relative dirs, and must NOT
  // misclassify a sibling backend src/ as UI.
  const nestedRoot = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-selftest-nested-"));
  await fs.mkdir(path.join(nestedRoot, "plugins/acme/ui/src"), { recursive: true });
  await fs.writeFile(
    path.join(nestedRoot, "plugins/acme/ui/src/Widget.tsx"),
    "export const Widget = () => null;\n",
    "utf8"
  );
  await fs.writeFile(
    path.join(nestedRoot, "plugins/acme/ui/src/theme.css"),
    ":root {\n  --brand: #0af;\n}\n",
    "utf8"
  );
  // Decoy backend source that must NOT be picked up as a UI dir.
  await fs.mkdir(path.join(nestedRoot, "plugins/acme/server/src"), { recursive: true });
  await fs.writeFile(
    path.join(nestedRoot, "plugins/acme/server/src/index.ts"),
    "export const x = 1;\n",
    "utf8"
  );
  const nestedDigest = await scanUiSources(nestedRoot);
  assert(
    nestedDigest.uiDirs.includes("plugins/acme/ui"),
    "scanUiSources finds nested UI dir plugins/acme/ui"
  );
  assert(
    !nestedDigest.uiDirs.some((d) => d.includes("server")),
    "scanUiSources does not misclassify a backend server/src as UI"
  );
  assert(
    nestedDigest.componentSamples.some((s) => s.endsWith("Widget.tsx")),
    "scanUiSources counts the nested component file"
  );
  assert("brand" in nestedDigest.cssVars, "scanUiSources harvests CSS vars from the nested UI dir");

  // 2. create feature
  const feature = await createFeature("Checkout corridor", root);
  assert(feature.slug === "checkout-corridor", "feature slug is kebab-case");
  assert(feature.id === "feat-checkout-corridor", "feature id is feat-<slug>");
  const featureFile = path.join(root, ".claude/specs/features", feature.slug, "feature.json");
  await fs.access(featureFile);
  console.log(`ok — feature.json exists at ${featureFile}`);

  // 3. PRD doc (draft)
  const prd = await createDocument(
    {
      featureId: feature.id,
      stage: "prd",
      title: "Checkout corridor PRD",
      body: "# PRD\n\nDraft.",
    },
    root
  );
  assert(prd.frontmatter.status === "draft", "new PRD is draft");
  assert(prd.frontmatter.version === 1, "new PRD is v1");

  // 4. Architecture doc (draft) depending on the PRD
  const arch = await createDocument(
    {
      featureId: feature.id,
      stage: "architecture",
      title: "Checkout corridor architecture",
      body: "# Architecture\n\nDraft.",
      dependsOn: [prd.frontmatter.id],
      basedOn: { [prd.frontmatter.id]: prd.frontmatter.version },
    },
    root
  );
  assert(arch.frontmatter.dependsOn.includes(prd.frontmatter.id), "arch dependsOn PRD");
  assert(arch.frontmatter.stale === false, "arch starts not stale");

  // 5. Approve PRD
  const approved = await setStatus(prd.frontmatter.id, "approved", root);
  assert(approved.frontmatter.status === "approved", "PRD approved");

  // 6. Reopen PRD → architecture should be flagged stale
  await setStatus(prd.frontmatter.id, "draft", root);
  const archAfter = await readDocumentById(arch.frontmatter.id, root);
  assert(archAfter.frontmatter.stale === true, "arch flagged stale after PRD reopen");

  const stale = await listStale(root);
  assert(
    stale.some((d) => d.frontmatter.id === arch.frontmatter.id),
    "list_stale includes arch"
  );

  // 7. sync_claude_md after state changes
  await syncClaudeMd(root);
  const claudeMd2 = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(claudeMd2.includes("Checkout corridor"), "CLAUDE.md table lists the feature");

  // 8. Re-approve clears stale on the *upstream* (not on downstream — that needs reconcile).
  // For now, just confirm we can flip the arch back manually as a stand-in for reconciliation.
  await setStatus(arch.frontmatter.id, "approved", root);
  const archReconciled = await readDocumentById(arch.frontmatter.id, root);
  assert(archReconciled.frontmatter.stale === false, "approving arch clears its stale flag");

  // 9. Phase C — design mockups wiring (sanitize + createDocument path).
  // Fake the designer subagent: a single self-contained HTML doc of stacked
  // screen mockups + explanatory notes. A stray `---` at column 0 must be defanged.
  const mockupHtml = [
    `<!doctype html>`,
    `<html><head><style>.sm-screen{border:1px solid #ccc}</style></head><body>`,
    `<section class="sm-screen"><h1>List view</h1></section>`,
    `<section class="sm-note"><h2>List view</h2><p>user-content</p></section>`,
    `---`,
    `<section class="sm-screen"><h1>Detail view</h1></section>`,
    `</body></html>`,
  ].join("\n");
  const sanitized = sanitizeDesignBriefBody(mockupHtml);
  assert(
    !/\n---\n/.test(sanitized),
    "sanitizeDesignBriefBody defangs `---` at column 0"
  );
  assert(
    sanitized.includes("<!-- --- -->"),
    "sanitizeDesignBriefBody wraps `---` in an HTML comment"
  );

  // Drive a fake designer subagent: createDocument with stage="design" + sanitized body.
  // (Mirrors what create_design_brief does in the MCP wrapper.)
  const designDoc = await createDocument(
    {
      featureId: feature.id,
      stage: "design",
      title: "Checkout corridor mockups",
      body: sanitized,
      generatedBy: "agent",
      dependsOn: [prd.frontmatter.id],
      basedOn: { [prd.frontmatter.id]: prd.frontmatter.version },
    },
    root
  );
  assert(designDoc.frontmatter.stage === "design", "design doc stage is design");
  assert(designDoc.frontmatter.generatedBy === "agent", "design doc generatedBy is agent");
  assert(
    designDoc.frontmatter.dependsOn[0] === prd.frontmatter.id,
    "design doc depends on PRD"
  );
  assert(
    designDoc.filePath.endsWith("/design/mockups.html"),
    "design doc lands at design/mockups.html"
  );
  const mockupRoundTrip = await readDocumentById(designDoc.frontmatter.id, root);
  assert(
    mockupRoundTrip.body.includes('<section class="sm-screen">'),
    "design doc body round-trips stacked screen sections"
  );
  assert(
    mockupRoundTrip.body.includes("<style>"),
    "design doc body round-trips inline styles"
  );
  assert(
    mockupRoundTrip.body.includes("<!-- --- -->"),
    "design doc body preserves the sanitized escape on read"
  );

  // 10. Resilience — a malformed doc file (no frontmatter) must be skipped,
  // never crash listDocuments / buildManifest (regression: design brief written
  // as raw HTML without going through create_design_brief).
  const designDir = path.join(
    root,
    ".claude/specs/features/checkout-corridor/design"
  );
  await fs.mkdir(designDir, { recursive: true });
  await fs.writeFile(
    path.join(designDir, "rogue.html"),
    "<!doctype html><html><body>no frontmatter here</body></html>",
    "utf8"
  );
  const { buildManifest } = await import("./core/index.js");
  const manifestAfterRogue = await buildManifest(root);
  assert(
    manifestAfterRogue.features.length >= 1,
    "buildManifest survives a frontmatter-less doc file (skips it, no throw)"
  );

  // 11. Interview artifacts (kind: "interview") — pre-PRD interview stored in
  // the prd stage, excluded from gating, stage labels, and never load-bearing.
  const ivFeature = await createFeature("Session timeline", root);

  // 11.1 kind "interview" is prd-only — any other stage is rejected.
  let interviewRejected = false;
  try {
    await createDocument(
      {
        featureId: ivFeature.id,
        stage: "architecture",
        title: "bad interview",
        kind: "interview",
      },
      root
    );
  } catch {
    interviewRejected = true;
  }
  assert(interviewRejected, "kind interview with non-prd stage is rejected");

  // 11.2 Creation defaults: interview.md filename, kind stamped, draft, no deps.
  const interview = await createDocument(
    {
      featureId: ivFeature.id,
      stage: "prd",
      kind: "interview",
      title: "Session timeline interview",
      body: "## Extracted\n\n- post-build change blindness",
      generatedBy: "agent",
      dependsOn: [],
      basedOn: {},
    },
    root
  );
  assert(interview.frontmatter.kind === "interview", "interview kind stamped in frontmatter");
  assert(
    interview.filePath.endsWith("/prd/interview.md"),
    "interview lands at prd/interview.md by default"
  );
  assert(interview.frontmatter.status === "draft", "interview starts draft");
  assert(interview.frontmatter.dependsOn.length === 0, "interview has no dependsOn");

  // 11.3 Gate exclusion — the load-bearing rule. An approved interview must
  // neither satisfy the "a prd doc exists" check nor open the Architecture gate.
  await setStatus(interview.frontmatter.id, "approved", root);
  const gateNoPrd = await checkGate(ivFeature.id, "architecture", root);
  assert(
    gateNoPrd.ok === false,
    "approved interview alone does not open the architecture gate (no prd doc)"
  );
  const ivPrd = await createDocument(
    {
      featureId: ivFeature.id,
      stage: "prd",
      title: "Session timeline PRD",
      body: "# PRD\n\nDraft.",
    },
    root
  );
  const gateDraftPrd = await checkGate(ivFeature.id, "architecture", root);
  assert(
    gateDraftPrd.ok === false &&
      (gateDraftPrd.reason ?? "").includes("not approved"),
    "approved interview does not open the gate while the PRD is draft"
  );

  // 11.4 currentStageLabel skips the interview: readdir puts interview.md
  // before prd.md, so without the filter the (approved) interview would shadow
  // the draft PRD's status in the CLAUDE.md feature table.
  await syncClaudeMd(root);
  const claudeMd3 = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(
    claudeMd3.includes("| Session timeline | PRD (draft) |"),
    "CLAUDE.md stage label reflects the PRD, not the interview"
  );

  // 11.4a furthestStage: STAGE order, interview excluded, drafts count,
  // design counts, walkthroughs outrank plan (draft if any draft), null if none.
  const fs1 = (docs: Array<{ stage: string; status: string; kind?: string }>) =>
    JSON.stringify(furthestStage(docs));
  assert(fs1([]) === "null", "furthestStage: no docs → null");
  assert(
    fs1([{ stage: "prd", status: "approved", kind: "interview" }]) === "null",
    "furthestStage: interview-only → null"
  );
  assert(
    fs1([
      { stage: "prd", status: "approved" },
      { stage: "architecture", status: "approved" },
      { stage: "plan", status: "draft" },
    ]) === JSON.stringify({ stage: "plan", status: "draft" }),
    "furthestStage: a draft plan counts"
  );
  assert(
    fs1([
      { stage: "architecture", status: "approved" },
      { stage: "design", status: "draft" },
    ]) === JSON.stringify({ stage: "design", status: "draft" }),
    "furthestStage: design counts as a stage"
  );
  assert(
    fs1([
      { stage: "plan", status: "approved" },
      { stage: "walkthrough", status: "approved" },
      { stage: "walkthrough", status: "draft" },
    ]) === JSON.stringify({ stage: "walkthrough", status: "draft" }),
    "furthestStage: walkthroughs outrank plan; any draft walkthrough → draft"
  );
  assert(
    fs1([
      { stage: "plan", status: "approved" },
      { stage: "walkthrough", status: "approved" },
    ]) === JSON.stringify({ stage: "walkthrough", status: "approved" }),
    "furthestStage: all walkthroughs approved → approved"
  );

  // 11.4b The table label and Build note follow furthestStage, not the
  // never-advanced currentStage ("prd"): an approved Plan with tasks reads
  // `Plan (approved)` + Build note; a draft walkthrough keeps the note.
  const labelFeature = await createFeature("Label widget", root);
  const labelPlan = await createDocument(
    { featureId: labelFeature.id, stage: "plan", title: "Label widget plan", body: "# Plan" },
    root
  );
  await setStatus(labelPlan.frontmatter.id, "approved", root);
  await createTask({ featureId: labelFeature.id, title: "Do it", complexity: 1 }, root);
  await syncClaudeMd(root);
  const claudeMdLabel = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(
    claudeMdLabel.includes("| Label widget | Plan (approved) | Build (0/1 tasks done) |"),
    "approved Plan with tasks → `Plan (approved)` label and Build note"
  );
  await createDocument(
    {
      featureId: labelFeature.id,
      stage: "walkthrough",
      title: "Label widget walkthrough",
      body: "# Walkthrough",
      phase: "default",
    },
    root
  );
  await syncClaudeMd(root);
  const claudeMdWt = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(
    claudeMdWt.includes("| Label widget | Walkthroughs (draft) | Build (0/1 tasks done) |"),
    "draft walkthrough → `Walkthroughs (draft)` label keeps the Build note"
  );

  // 11.5 Re-interview updates in place with a version bump (optimistic concurrency).
  const interviewV2 = await writeDocument(
    {
      id: interview.frontmatter.id,
      body: "## Extracted\n\n- revised after re-interview",
      baseVersion: interview.frontmatter.version,
    },
    root
  );
  assert(
    interviewV2.frontmatter.version === interview.frontmatter.version + 1,
    "re-interview write bumps the interview version"
  );
  assert(interviewV2.frontmatter.kind === "interview", "kind survives writeDocument");

  // 11.6 Manifest delete + rebuild preserves kind (frontmatter is authoritative).
  await fs.rm(manifestPath(root), { force: true });
  const rebuilt = await writeManifest(root);
  const ivRow = rebuilt.features.find((f) => f.id === ivFeature.id);
  assert(ivRow !== undefined, "rebuilt manifest contains the interview feature");
  const ivEntry = ivRow!.documents.find((d) => d.id === interview.frontmatter.id);
  assert(ivEntry?.kind === "interview", "rebuilt manifest preserves kind on the interview");
  const prdEntry = ivRow!.documents.find((d) => d.id === ivPrd.frontmatter.id);
  assert(prdEntry !== undefined && prdEntry.kind === undefined, "prd entry carries no kind");

  // 12. CLAUDE.md growth cap — shipped features (approved final walkthrough)
  // collapse into one line; in-flight rows survive; reopening self-heals.
  const shippedFeature = await createFeature("Shipped widget", root);
  const finalWt = await createDocument(
    {
      featureId: shippedFeature.id,
      stage: "walkthrough",
      title: "Shipped widget walkthrough",
      body: "# Walkthrough\n\nDone.",
      phase: "final",
    },
    root
  );
  await setStatus(finalWt.frontmatter.id, "approved", root);
  await syncClaudeMd(root);
  const claudeMd4 = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(
    claudeMd4.includes("_1 feature shipped — full history on the board._"),
    "CLAUDE.md collapses shipped features into the shipped line"
  );
  assert(
    !claudeMd4.includes("| Shipped widget |"),
    "shipped feature has no table row"
  );
  assert(
    claudeMd4.includes("| Checkout corridor |") && claudeMd4.includes("| Session timeline |"),
    "in-flight features keep their table rows"
  );

  // Reopening the final walkthrough flips the feature back to in-flight on next sync.
  await setStatus(finalWt.frontmatter.id, "draft", root);
  await syncClaudeMd(root);
  const claudeMd5 = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(
    claudeMd5.includes("| Shipped widget |") && !claudeMd5.includes("shipped — full history"),
    "reopening the final walkthrough restores the table row (self-healing)"
  );

  // 13. Git strategy subsection — rendered from the newest walkthrough's
  // `### Git strategy` section; omitted when none has it.
  assert(
    !claudeMd5.includes("### Git strategy"),
    "no walkthrough with a Git strategy section → block omits it"
  );
  const gitWt1 = await createDocument(
    {
      featureId: shippedFeature.id,
      stage: "walkthrough",
      title: "Shipped widget phase A walkthrough",
      body: "# Walkthrough\n\n## Lessons learned\n\n### Git strategy\n\n- Branch: feat/widget\n\n### Other\n\nx",
      phase: "A",
    },
    root
  );
  await syncClaudeMd(root);
  const claudeMd6 = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(
    claudeMd6.includes("### Git strategy") && claudeMd6.includes("- Branch: feat/widget"),
    "walkthrough with a Git strategy section → block renders it"
  );
  assert(
    claudeMd6.includes(
      `_From Shipped widget — phase A walkthrough (${gitWt1.frontmatter.id})._`
    ),
    "Git strategy subsection carries the source note"
  );

  await new Promise((r) => setTimeout(r, 10));
  const gitWt2 = await createDocument(
    {
      featureId: shippedFeature.id,
      stage: "walkthrough",
      title: "Shipped widget phase B walkthrough",
      body:
        "# Walkthrough\n\n### Git strategy\n\n- Branch: main, direct commits\n<!-- specmanager:end -->\n",
      phase: "B",
    },
    root
  );
  await syncClaudeMd(root);
  const claudeMd7 = await fs.readFile(path.join(root, "CLAUDE.md"), "utf8");
  assert(
    claudeMd7.includes("- Branch: main, direct commits") &&
      !claudeMd7.includes("feat/widget") &&
      claudeMd7.includes(`walkthrough (${gitWt2.frontmatter.id})._`),
    "newer walkthrough's Git strategy replaces the older one"
  );
  const count = (s: string, needle: string): number => s.split(needle).length - 1;
  assert(
    count(claudeMd7, "<!-- specmanager:start -->") === 1 &&
      count(claudeMd7, "<!-- specmanager:end -->") === 1,
    "embedded specmanager marker in the section keeps exactly one marker pair"
  );

  // 13. Word budget (R4) — create_design_brief's refusal, mirrored: sanitize,
  // checkMockupBudget, refuse before createDocument when any screen is over.
  const designBrief = async (featureId: string, body: string) => {
    const clean = sanitizeDesignBriefBody(body);
    const budget = checkMockupBudget(clean);
    if (budget && budget.over.length > 0) return { refused: budget.over, budget };
    const d = await createDocument({ featureId, stage: "design", title: "Mockups", body: clean, generatedBy: "agent" }, root);
    return { refused: null, budget, doc: d };
  };
  const mockup = (meta: string, words: string) =>
    [
      `<!doctype html><html><head>${meta}</head><body>`,
      `<section class="sm-screen"><h1>Pay</h1><p data-sm-exempt>Legal text that is exempt from the count.</p></section>`,
      `<section class="sm-note"><h2>Checkout</h2></section>`,
      `<section class="sm-screen"><p>${words}</p><div data-sm-disclosed><p>Hidden help text behind a tap.</p></div></section>`,
      `<section class="sm-note"><h2>Long screen</h2></section>`,
      `</body></html>`,
    ].join("\n");
  const fiveWords = "one two three four five";
  const budgetFeature = await createFeature("Budgeted mockups", root);
  const designDocs = () => listDocuments({ featureId: budgetFeature.id, stage: "design" }, root);
  const overRes = await designBrief(budgetFeature.id, mockup('<meta name="sm-word-budget" content="4">', fiveWords));
  assert(
    overRes.refused?.length === 1 && overRes.refused[0] === 'screen 2 "Long screen": 5 words > budget 4',
    "an over-budget mockup is refused with one line per screen over budget (exempt and disclosed text not counted)"
  );
  assert((await designDocs()).length === 0, "a refused mockup writes no design doc");
  let mockupsOnDisk = true;
  await fs
    .access(path.join(stageDir(budgetFeature.slug, "design", root), "mockups.html"))
    .catch(() => (mockupsOnDisk = false));
  assert(!mockupsOnDisk, "a refused mockup leaves no mockups.html on disk");

  const noMetaRes = await designBrief(budgetFeature.id, mockup("", `${fiveWords} ${fiveWords} ${fiveWords}`));
  assert(noMetaRes.refused === null && noMetaRes.budget === null, "a mockup without the budget meta is not checked");
  assert((await designDocs()).length === 1, "a mockup without the budget meta is written unchanged");

  const withinFeature = await createFeature("Within budget", root);
  const withinRes = await designBrief(withinFeature.id, mockup('<meta name="sm-word-budget" content="5">', fiveWords));
  assert(
    withinRes.refused === null &&
      withinRes.budget!.wordBudget === 5 &&
      withinRes.budget!.screens.map((s) => `${s.n}:${s.title}:${s.words}`).join("|") === "1:Checkout:1|2:Long screen:5",
    "a mockup at its budget is accepted and reports per-screen words"
  );

  console.log("\nAll Phase 1 assertions passed.");
  console.log(`Inspect the tmp project at: ${root}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
