// R6 smoke test — spec-slice assembly (core/spec-slice.ts).
//
// Two halves. The anchor-resolution rules are exercised directly against an
// in-memory Architecture fixture (`resolveArchitectureRefs` / `indexHeadings` /
// `matchHeadingsByPhaseName` are exported and pure); everything that depends on
// docs, tasks and meta on disk runs through `getSpecSlice` against a tmp project,
// in the style of `selftest-stopgate.ts`. No case reads a real repo spec, so
// editing a live architecture doc can never turn this suite red.
//
// Usage: node dist/selftest-specslice.js
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initProject, createFeature, createDocument, createTask, setPhaseMeta, readTasksMeta, getSpecSlice, resolveArchitectureRefs, matchHeadingsByPhaseName, matchPhaseHeading, indexHeadings, indexDesignScreens, syncDesignMd, recordUiEvidence, writeDocument, } from "./core/index.js";
import { readStylePrefs, writeStylePrefs } from "./core/word-budget.js";
function assert(cond, msg) {
    if (!cond)
        throw new Error(`FAIL: ${msg}`);
    console.log(`ok — ${msg}`);
}
// Architecture fixture. Shaped like a real architecture doc: `R<n> —` id-token
// headings, a prose heading addressed by kebab-slug, a `##` with `###` children,
// and a fenced block containing a `##` line (see case 12).
const ARCH = [
    "# Architecture",
    "",
    "## R6 — Spec-slice assembly moves to core",
    "",
    "R6 body: the parent assembles the slice.",
    "",
    "## R7 — Stop-gate probe branch",
    "",
    "R7 body: delete rung 3.",
    "",
    "## Core active-card resolver",
    "",
    "Resolver body.",
    "",
    "## core-spec-slice",
    "",
    "Module intro.",
    "",
    "### Anchor resolution rules (exact)",
    "",
    "Rules body.",
    "",
    "### Fallback behaviour",
    "",
    "Fallback body.",
    "",
    "## Conventions used",
    "",
    "```md",
    "## Fenced pseudo-heading",
    "```",
    "",
    "Conventions body.",
    "",
].join("\n");
// Plan fixture for case 10 — one phase terminated by `---`, one by the next
// `## Phase`, one by an ordinary `##`.
const PLAN = [
    "# Plan",
    "",
    "## Overview",
    "",
    "Overview body.",
    "",
    "## Phase core — Anchors",
    "",
    "Core phase body.",
    "",
    "---",
    "",
    "## Phase spec — Fallback tier two",
    "",
    "Spec phase body.",
    "## Phase loop-docs — Hyphenated name",
    "",
    "Loop-docs phase body.",
    "",
    "## Phase orphan — No name match",
    "",
    "Orphan phase body.",
    "",
    "## Risk & sequencing notes",
    "",
    "Tail body.",
    "",
].join("\n");
// Architecture fixture for case 13 — a `###` subheading that merely *mentions* a
// single-letter phase in prose.
const ARCH_SINGLE_LETTER = [
    "# Architecture",
    "",
    "## Sequence / flow",
    "",
    "Flow body.",
    "",
    "### Unverified — heading indexing is untested (Phase A task 1)",
    "",
    "Unverified body.",
    "",
].join("\n");
// Plan fixture for the UI check cases — one phase with the block, one with a
// legacy one-line check, one with none.
const UI_PLAN = [
    "# Plan",
    "",
    "## Phase ui — Screens",
    "",
    "**Exit test:** npm test",
    "",
    "**UI check:** web — npm run dev, open http://localhost:5173",
    "- **States:** `ready` (mockup 1) · `expired` (mockup 2; simulated: ?fixture=expired)",
    "- **Themes:** light, dark",
    "- **Widths:** 390, 320",
    "",
    "## Phase legacy — One line",
    "",
    "**UI check:** web — open the page and click Pay",
    "",
    "## Phase server — No UI",
    "",
    "**Exit test:** npm test",
    "",
].join("\n");
// Mockups fixture shaped like the designer's output: a note per screen (one
// with inline markup and entities), a screen with no note, and a trailing
// open-questions note that must not title any screen.
const MOCKUPS = [
    "<!doctype html><html><body>",
    '<section class="sm-screen"><div class="frame"><h2>Inside the frame</h2></div></section>',
    '<section class="sm-note">',
    "  <h2>Ready to <em>pay</em> &amp; go</h2>",
    "  <p>Body.</p>",
    "</section>",
    '<section class="sm-screen wide" data-n="2"><p>Expired.</p></section>',
    '<section class="sm-note"><h2>Link expired</h2></section>',
    '<section class="sm-screen"><p>No note follows.</p></section>',
    '<section class="sm-note sm-open-questions"><h2>Open questions</h2></section>',
    "</body></html>",
].join("\n");
// Mockups fixture with a word budget: screen 1 has 4 counted words, an exempt
// paragraph and a <style>; screen 2 has 2 counted words, a disclosed panel with
// an exempt span nested inside it, and a <script>.
const BUDGET_MOCKUPS = [
    "<!doctype html><html><head><meta name=\"sm-word-budget\" content=\"12\"></head><body>",
    '<section class="sm-screen"><style>.x { color: red }</style><h1>Pay now</h1><p>Total ten</p>',
    "  <p data-sm-exempt>Terms apply to <b>every</b> payment.</p></section>",
    '<section class="sm-note"><h2>Pay</h2></section>',
    '<section class="sm-screen"><p>Done here</p><script>var a = "x y z";</script>',
    "  <div data-sm-disclosed><p>More help</p><span data-sm-exempt>Nested exempt</span></div></section>",
    '<section class="sm-note"><h2>Done</h2></section>',
    "</body></html>",
].join("\n");
const STYLE_START = "<!-- specmanager:style:start -->";
const STYLE_END = "<!-- specmanager:style:end -->";
async function main() {
    // ── Anchor resolution (pure, in-memory) ─────────────────────────────────────
    // 1. Explicit `R1`-style id-token ref resolves; body stops at the next `##`.
    const r6 = resolveArchitectureRefs(ARCH, ["R6"]);
    assert(r6.sections.length === 1 && r6.unresolvedRefs.length === 0, "id-token ref R6 resolves to one section");
    assert(r6.sections[0].heading === "R6 — Spec-slice assembly moves to core", "section carries the verbatim heading text");
    assert(r6.sections[0].body.includes("R6 body"), "id-token section body starts at its own heading");
    assert(!r6.sections[0].body.includes("R7 body"), "id-token section body stops before the next `##`");
    // 2. Kebab-slug ref resolves (the heading's id-token is `Core`, not the slug).
    const slug = resolveArchitectureRefs(ARCH, ["core-active-card-resolver"]);
    assert(slug.sections.length === 1, "kebab-slug ref resolves when no id-token matches");
    assert(slug.sections[0].heading === "Core active-card resolver", "kebab-slug ref lands on the right heading");
    assert(slug.sections[0].body.includes("Resolver body."), "kebab-slug section body is sliced");
    // 3. A `##` section swallows its `###` children and stops at the next `##`.
    const nested = resolveArchitectureRefs(ARCH, ["core-spec-slice"]);
    const nestedBody = nested.sections[0].body;
    assert(nestedBody.includes("### Anchor resolution rules"), "`##` body swallows its first `###` child");
    assert(nestedBody.includes("Fallback body."), "`##` body swallows its later `###` children");
    assert(!nestedBody.includes("## Conventions used"), "`##` body stops at the next same-level heading");
    // 4. Case-insensitive on both key kinds.
    const ci = resolveArchitectureRefs(ARCH, ["r6", "CORE-ACTIVE-CARD-RESOLVER"]);
    assert(ci.sections.length === 2 && ci.unresolvedRefs.length === 0, "both key kinds match case-insensitively");
    assert(ci.sections[0].ref === "r6", "the section echoes the ref as written, not the heading token");
    // 5. Unknown ref lands in `unresolvedRefs`; the others still resolve; no throw.
    const mixed = resolveArchitectureRefs(ARCH, ["R6", "R99", "core-spec-slice"]);
    assert(mixed.sections.map((s) => s.ref).join(",") === "R6,core-spec-slice", "resolvable refs survive alongside an unknown one");
    assert(mixed.unresolvedRefs.join(",") === "R99", "the unknown ref is reported in unresolvedRefs");
    // Shared `## Phase` matcher — one parser, used by both plan slicing and the
    // Stop-gate's active-card resolver.
    assert(matchPhaseHeading("## Phase core — Anchors") === "core", "matchPhaseHeading tolerates the `— <theme>` suffix");
    assert(matchPhaseHeading("## Phase A") === "A", "matchPhaseHeading returns the name as written");
    assert(matchPhaseHeading("### Phase core") === null, "matchPhaseHeading ignores non-`##` lines");
    assert(matchPhaseHeading("## Phase loop-docs — X") === "loop-docs", "matchPhaseHeading keeps inner hyphens in the name");
    assert(matchPhaseHeading("## Phase core — X") === "core", "matchPhaseHeading stops at the spaced em dash");
    assert(matchPhaseHeading("## Phase core - X") === "core", "matchPhaseHeading stops at whitespace before a spaced hyphen");
    assert(matchPhaseHeading("## Phase core—X") === "core", "matchPhaseHeading stops at an unspaced em dash");
    assert(matchPhaseHeading("## Phase - X") === null, "matchPhaseHeading returns null for an empty name");
    // 12. Heading indexing is deliberately NOT fence-aware. The Architecture's
    //     rule 2 specifies a bare `/^(#{2,6})\s+(.+)$/m` index, so a `##` line
    //     inside a fenced code block is indexed as a real heading — and therefore
    //     truncates the section that contains the fence. Pinned on purpose: no
    //     architecture doc in this repo hits it, and "fixing" it would be a
    //     deviation from the spec, not a bug fix.
    assert(indexHeadings(ARCH).some((h) => h.text === "Fenced pseudo-heading"), "a `##` line inside a fenced block is indexed as a heading (spec rule 2: not fence-aware)");
    const fenced = resolveArchitectureRefs(ARCH, ["Conventions"]);
    assert(!fenced.sections[0].body.includes("Conventions body."), "a fenced `##` line truncates its enclosing section — the documented consequence of rule 2");
    // ── Fallback name-matching (pure, in-memory) ────────────────────────────────
    // Tier 1: a heading whose id-token equals the phase name wins outright, and
    // suppresses the tier-2 segment matches entirely.
    const tier1 = matchHeadingsByPhaseName(ARCH, "core");
    assert(tier1.length === 1 && tier1[0].heading === "Core active-card resolver", "fallback tier 1 (exact key match) wins alone");
    // Tier 2: no exact key match, so every heading whose slug carries the phase
    // name as a whole segment matches — including ones that only mention it.
    const tier2 = matchHeadingsByPhaseName(ARCH, "spec");
    assert(tier2.map((s) => s.ref).join(",") === "R6,core-spec-slice", "fallback tier 2 matches every whole-segment slug hit");
    // 13. Single-letter phase names match noisily. `A` is a whole kebab segment of
    //     any heading that mentions "(Phase A task 1)", so a `###` subheading is
    //     pulled into the slice. This follows the spec's literal segment rule — a
    //     sharp edge to know about, not a bug.
    const single = matchHeadingsByPhaseName(ARCH_SINGLE_LETTER, "A");
    assert(single.length === 1 && single[0].heading.startsWith("Unverified —"), "a single-letter phase name matches any heading whose slug has it as a segment");
    // ── getSpecSlice against a tmp project ──────────────────────────────────────
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-specslice-"));
    console.log(`tmp project: ${root}`);
    await initProject(root);
    // Feature 1 — explicit refs, one good and one mistyped.
    const refs = await createFeature("Refs feature", root);
    await createDocument({ featureId: refs.id, stage: "architecture", title: "Refs arch", body: ARCH }, root);
    const t1 = await createTask({ featureId: refs.id, title: "Resolve anchors", phase: "core", complexity: 2 }, root);
    await setPhaseMeta(refs.id, "core", { testCommand: "none", architectureRefs: ["R6", "R99"] }, root);
    const slice = (await getSpecSlice(refs.id, "core", root));
    assert(slice.featureId === refs.id && slice.phase === "core", "slice echoes the featureId and phase it was asked for");
    assert(slice.architecture.map((s) => s.ref).join(",") === "R6", "explicit refs resolve end-to-end through getSpecSlice");
    assert(slice.unresolvedRefs.join(",") === "R99", "an unresolved ref reaches the caller through the slice");
    assert(slice.fallbackUsed === false, "named refs never set fallbackUsed");
    assert(slice.tasks.length === 1 && slice.tasks[0].id === t1.id && slice.tasks[0].complexity === 2, "tasks[] carries the phase's tasks with their complexity");
    assert(slice.tasks[0].notes === null, "notes is null until core/types.ts Task grows a notes field");
    // The Architecture's `### Fallback behaviour` fires the fallback when
    // `architectureRefs` is empty/absent **or** when every listed ref is
    // unresolved. Both signals survive that second clause: the drifted ref still
    // lands in `unresolvedRefs` (edge-case row "heading renamed since planning"),
    // and `fallbackUsed: true` marks the returned sections as name-matched rather
    // than explicitly named — so the caller can tell all three states apart.
    // Phase `typo` name-matches nothing in ARCH, so the fallback degrades to [].
    await createTask({ featureId: refs.id, title: "Mistyped ref", phase: "typo", complexity: 1 }, root);
    await setPhaseMeta(refs.id, "typo", { testCommand: "none", architectureRefs: ["core-spec-slyce"] }, root);
    const typo = (await getSpecSlice(refs.id, "typo", root));
    assert(typo.fallbackUsed === true, "all-refs-unresolved triggers the fallback (spec: `### Fallback behaviour`)");
    assert(typo.architecture.length === 0, "an all-unresolved fallback with no name match degrades to architecture: []");
    assert(typo.unresolvedRefs.join(",") === "core-spec-slyce", "the mistyped ref is still surfaced when the fallback fires");
    // Same trigger, but the phase name *does* name-match: every ref unresolved ⇒
    // fallbackUsed, sections assembled by name-match, AND every failed ref still
    // listed. Losing `unresolvedRefs` here would hide the anchor drift the
    // fallback is standing in for.
    await createTask({ featureId: refs.id, title: "All drifted", phase: "core-active-card-resolver", complexity: 1 }, root);
    await setPhaseMeta(refs.id, "core-active-card-resolver", { testCommand: "none", architectureRefs: ["R98", "R99"] }, root);
    const drifted = (await getSpecSlice(refs.id, "core-active-card-resolver", root));
    assert(drifted.fallbackUsed === true, "every named ref unresolved ⇒ fallbackUsed, even with a live Architecture doc");
    assert(drifted.architecture.length === 1 && drifted.architecture[0].heading === "Core active-card resolver", "the all-unresolved fallback reaches matchHeadingsByPhaseName and returns its match");
    assert(drifted.unresolvedRefs.join(",") === "R98,R99", "the fallback keeps every failed ref in unresolvedRefs");
    // Partial-unresolved is unchanged: one ref resolving means no fallback, and
    // the ref that missed still surfaces (already asserted on `slice` above).
    assert(slice.fallbackUsed === false && slice.unresolvedRefs.join(",") === "R99", "a partially-resolved ref list never falls back");
    // Feature 2 — no explicit refs anywhere: the fallback + plan-slicing feature.
    const fb = await createFeature("Fallback feature", root);
    await createDocument({ featureId: fb.id, stage: "architecture", title: "Fallback arch", body: ARCH }, root);
    await createDocument({ featureId: fb.id, stage: "plan", title: "Fallback plan", body: PLAN }, root);
    await createTask({ featureId: fb.id, title: "Core work", phase: "core", complexity: 3 }, root);
    await createTask({ featureId: fb.id, title: "Spec work", phase: "spec", complexity: 2 }, root);
    await createTask({ featureId: fb.id, title: "Orphan work", phase: "orphan", complexity: 1 }, root);
    await createTask({ featureId: fb.id, title: "Loop-docs work", phase: "loop-docs", complexity: 1 }, root);
    // `core` gets no meta at all (case 11); the other two get an explicit empty list.
    await setPhaseMeta(fb.id, "spec", { testCommand: "none", architectureRefs: [] }, root);
    await setPhaseMeta(fb.id, "orphan", { testCommand: "none", architectureRefs: [] }, root);
    // 11. Legacy plan with no `meta.phases` entry → tasks populated, refs empty,
    //     fallback path — the shape 12 of 16 plans in this repo are still in.
    const fbMeta = await readTasksMeta(fb.id, root);
    assert(fbMeta.phases["core"] === undefined, "the legacy-shaped phase has no meta.phases entry");
    const legacy = (await getSpecSlice(fb.id, "core", root));
    assert(legacy.tasks.length === 1 && legacy.tasks[0].title === "Core work", "legacy phase still gets its tasks");
    assert(legacy.unresolvedRefs.length === 0, "absent meta.phases means no refs to leave unresolved");
    // 6. Empty `architectureRefs` → fallbackUsed, name-match hit.
    assert(legacy.fallbackUsed === true, "absent architectureRefs takes the fallback path");
    assert(legacy.architecture.length === 1 && legacy.architecture[0].heading === "Core active-card resolver", "the fallback name-match reaches the caller through the slice");
    const spec = (await getSpecSlice(fb.id, "spec", root));
    assert(spec.fallbackUsed === true, "an explicitly empty architectureRefs list also takes the fallback path");
    assert(spec.architecture.length === 2, "tier-2 segment matches reach the caller through the slice");
    // 7. Empty refs, no name match → `architecture: []`, `fallbackUsed: true`, no throw.
    const orphan = (await getSpecSlice(fb.id, "orphan", root));
    assert(orphan.architecture.length === 0, "a fallback with zero matches degrades to an empty architecture[]");
    assert(orphan.fallbackUsed === true, "a zero-match fallback still reports fallbackUsed");
    assert(orphan.planSection !== null, "a zero-match fallback is still a valid slice (plan section intact)");
    // 10. planSection slices at `---` and at the next `## Phase`.
    assert(legacy.planSection.startsWith("## Phase core — Anchors"), "planSection starts at the matched `## Phase` line");
    assert(legacy.planSection.includes("Core phase body."), "planSection carries its own body");
    assert(!legacy.planSection.includes("---"), "planSection stops at a bare `---` rule");
    assert(spec.planSection.includes("Spec phase body."), "planSection resolves a phase that follows a `---`");
    assert(!spec.planSection.includes("Orphan phase body."), "planSection stops at the next `## Phase` heading");
    assert(!orphan.planSection.includes("Tail body."), "planSection stops at an ordinary `##` heading too");
    const hyphenated = (await getSpecSlice(fb.id, "loop-docs", root));
    assert(hyphenated.planSection !== null && hyphenated.planSection.includes("Loop-docs phase body."), "planSection resolves a hyphenated phase name");
    assert(!hyphenated.planSection.includes("Orphan phase body."), "a hyphenated phase's planSection stops at the next `## Phase`");
    // 9. Unknown phase → null (mirrors getPhaseCompletion's phase-not-found branch).
    assert((await getSpecSlice(fb.id, "nope", root)) === null, "an unknown phase returns null, not an empty slice");
    assert((await getSpecSlice(fb.id, "Core", root)) === null, "phase lookup is exact — `Core` is not the `core` phase");
    // 8. Missing Architecture doc → `architecture: []`, refs all unresolved, no throw.
    const bare = await createFeature("No architecture feature", root);
    await createTask({ featureId: bare.id, title: "Bare work", phase: "core", complexity: 1 }, root);
    await setPhaseMeta(bare.id, "core", { testCommand: "none", architectureRefs: ["R6", "core-spec-slice"] }, root);
    const bareSlice = (await getSpecSlice(bare.id, "core", root));
    assert(bareSlice.architecture.length === 0, "a missing Architecture doc yields architecture: [] rather than throwing");
    assert(bareSlice.unresolvedRefs.join(",") === "R6,core-spec-slice", "a missing Architecture doc leaves the full ref list unresolved");
    // Architecture step 1 specifies this branch as `architecture: []` + full ref
    // list, with no name-matching pass — there is no markdown to match against, so
    // the all-unresolved fallback trigger does not reach here.
    assert(bareSlice.fallbackUsed === false, "a missing Architecture doc does not set fallbackUsed (nothing to name-match)");
    assert(bareSlice.planSection === null, "a missing plan doc yields planSection: null");
    assert(bareSlice.tasks.length === 1, "tasks[] survives a missing Architecture doc");
    // ── UI check fields ─────────────────────────────────────────────────────────
    // Screen index (pure): Nth sm-screen ⇒ screen N, titled by the next sm-note's <h2>.
    const screens = indexDesignScreens(MOCKUPS);
    assert(screens.length === 3, "every sm-screen section is indexed");
    assert(screens[0].n === 1 && screens[0].title === "Ready to pay & go", "a screen takes the following note's <h2>, tags stripped and entities decoded");
    assert(screens[1].title === "Link expired", "a screen section with extra classes and attributes still counts");
    assert(screens[2].title === "Screen 3", "a screen with no note of its own gets `Screen N`, never the open-questions note");
    assert(indexDesignScreens("<html><body><h2>No screens</h2></body></html>").length === 0, "HTML with no sm-screen sections ⇒ screens: []");
    const ui = await createFeature("UI feature", root);
    await createDocument({ featureId: ui.id, stage: "plan", title: "UI plan", body: UI_PLAN }, root);
    await createDocument({ featureId: ui.id, stage: "design", title: "UI design", body: MOCKUPS }, root);
    for (const phase of ["ui", "legacy", "server"]) {
        await createTask({ featureId: ui.id, title: `${phase} work`, phase, complexity: 1 }, root);
    }
    // Block phase: parsed check, design with screens (draft passed through), next run.
    const uiSlice = (await getSpecSlice(ui.id, "ui", root));
    assert(uiSlice.uiCheck !== null && uiSlice.uiCheck.platform === "web", "a UI check block reaches the slice parsed");
    assert(uiSlice.uiCheck.matrix.states.map((s) => s.id).join(",") === "ready,expired", "the slice carries the block's states");
    assert(uiSlice.uiCheck.cells.length === 8, "the slice carries the full states × themes × widths product");
    assert(uiSlice.design !== null && uiSlice.design.status === "draft", "a draft Design doc is returned with its status");
    assert(uiSlice.design.filePath.endsWith(path.join("design", "mockups.html")), "design.filePath points at the mockups HTML");
    assert(uiSlice.design.docId.length > 0, "design.docId names the Design doc");
    assert(uiSlice.design.screens.map((s) => s.title).join("|") === "Ready to pay & go|Link expired|Screen 3", "design.screens is the mockups' screen index");
    // initProject generates ./docs/DESIGN.md, so it starts present.
    assert(uiSlice.designMd.path === path.join(root, "docs", "DESIGN.md") && uiSlice.designMd.exists === true, "designMd names ./docs/DESIGN.md and reports it present");
    assert(uiSlice.evidence !== null && uiSlice.evidence.run === "r1", "the first evidence run is r1");
    assert(uiSlice.evidence.dir.endsWith(path.join("walkthroughs", "evidence", "ui", "r1")), "evidence.dir is walkthroughs/evidence/<phase>/r1");
    await fs.mkdir(uiSlice.evidence.dir, { recursive: true });
    const designMd = await fs.readFile(uiSlice.designMd.path, "utf8");
    await fs.rm(uiSlice.designMd.path);
    const uiAgain = (await getSpecSlice(ui.id, "ui", root));
    assert(uiAgain.evidence.run === "r2", "an existing r1 folder moves the next run to r2");
    assert(uiAgain.designMd.exists === false, "designMd.exists is false once DESIGN.md is gone");
    await fs.writeFile(uiSlice.designMd.path, designMd, "utf8");
    // Legacy one-line check: matrix null, no cells, design and run still named.
    const legacyUi = (await getSpecSlice(ui.id, "legacy", root));
    assert(legacyUi.uiCheck !== null && legacyUi.uiCheck.matrix === null, "a one-line UI check parses as matrix: null");
    assert(legacyUi.uiCheck.cells.length === 0, "a one-line UI check expects no cells");
    assert(legacyUi.design !== null && legacyUi.evidence !== null, "a one-line UI check still gets the design and a run folder");
    // No UI check: design and evidence are null; designMd is always reported.
    const serverUi = (await getSpecSlice(ui.id, "server", root));
    assert(serverUi.uiCheck === null, "a phase without a UI check has uiCheck: null");
    assert(serverUi.design === null && serverUi.evidence === null, "no UI check ⇒ design and evidence are null");
    assert(serverUi.designMd.exists === true, "designMd is reported even without a UI check");
    // UI check but no Design doc ⇒ design: null; no plan doc at all ⇒ uiCheck: null.
    const noDesign = await createFeature("UI without design", root);
    await createDocument({ featureId: noDesign.id, stage: "plan", title: "UI plan", body: UI_PLAN }, root);
    await createTask({ featureId: noDesign.id, title: "ui work", phase: "ui", complexity: 1 }, root);
    const noDesignSlice = (await getSpecSlice(noDesign.id, "ui", root));
    assert(noDesignSlice.uiCheck !== null && noDesignSlice.design === null, "a UI check with no Design doc ⇒ design: null");
    assert(bareSlice.uiCheck === null && bareSlice.evidence === null, "no plan doc ⇒ uiCheck and evidence null, no throw");
    // A Design doc with no sm-screen sections ⇒ screens: [].
    const plainDesign = await createFeature("Plain design", root);
    await createDocument({ featureId: plainDesign.id, stage: "plan", title: "UI plan", body: UI_PLAN }, root);
    await createDocument({ featureId: plainDesign.id, stage: "design", title: "Brief", body: "<p>A prose brief.</p>" }, root);
    await createTask({ featureId: plainDesign.id, title: "ui work", phase: "ui", complexity: 1 }, root);
    const plainSlice = (await getSpecSlice(plainDesign.id, "ui", root));
    assert(plainSlice.design !== null && plainSlice.design.screens.length === 0, "a Design doc with no sm-screen sections ⇒ screens: []");
    // ── Word budget (R4, R5) ────────────────────────────────────────────────────
    assert(uiSlice.design.wordBudget === null, "a mockup without the sm-word-budget meta ⇒ design.wordBudget: null");
    assert(uiSlice.design.screens[1].words === 1 && uiSlice.design.screens[1].exempt.length === 0, "screens still carry words and exempt without the meta");
    const budgeted = await createFeature("Budgeted design", root);
    await createDocument({ featureId: budgeted.id, stage: "plan", title: "UI plan", body: UI_PLAN }, root);
    await createDocument({ featureId: budgeted.id, stage: "design", title: "UI design", body: BUDGET_MOCKUPS }, root);
    await createTask({ featureId: budgeted.id, title: "ui work", phase: "ui", complexity: 1 }, root);
    const budgetSlice = (await getSpecSlice(budgeted.id, "ui", root));
    assert(budgetSlice.design.wordBudget === 12, "design.wordBudget is the mockup's sm-word-budget meta");
    assert(budgetSlice.design.screens.map((s) => s.words).join(",") === "4,2", "words exclude exempt, disclosed (nested too), script and style text");
    assert(budgetSlice.design.screens[0].exempt.join("|") === "Terms apply to every payment." &&
        budgetSlice.design.screens[1].exempt.length === 0, "exempt lists each outermost exempt element's text; disclosed text is not listed");
    // The style block lives outside the managed design block: a refresh leaves it byte-identical.
    await writeStylePrefs({ references: ["linear.app", "stripe.com/checkout"], wordBudget: 25 }, root);
    const styleBlock = (md) => md.slice(md.indexOf(STYLE_START), md.indexOf(STYLE_END) + STYLE_END.length);
    const beforeRefresh = styleBlock(await fs.readFile(uiSlice.designMd.path, "utf8"));
    await syncDesignMd(root, { mode: "refresh" });
    const afterRefresh = await fs.readFile(uiSlice.designMd.path, "utf8");
    assert(beforeRefresh.length > STYLE_START.length && styleBlock(afterRefresh) === beforeRefresh, "the style block survives sync_design_md refresh untouched");
    const prefs = await readStylePrefs(root);
    assert(prefs.wordBudget === 25 && prefs.budgetSource === "design-md" && Array.isArray(prefs.references) && prefs.references.length === 2, "style prefs read back the same after a refresh");
    await previousCases();
    console.log("\nAll R6 spec-slice assertions passed.");
    console.log(`Inspect the tmp project at: ${root}`);
}
const CARRY_PLAN = [
    "# Plan",
    "",
    "## Phase ui",
    "",
    "**UI check:** web — npm run dev",
    "- **States:** `ready` (mockup 1)",
    "- **Themes:** light",
    "- **Widths:** 390",
    "",
    "## Phase legacy",
    "",
    "**UI check:** web — open the app and drive the happy path",
    "",
].join("\n");
/** evidence.previous and evidence.capture (R9, R12, R22). */
async function previousCases() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-specslice-previous-"));
    await initProject(root);
    const f = await createFeature("Previous run", root);
    await createDocument({ featureId: f.id, stage: "plan", title: "Plan", body: CARRY_PLAN }, root);
    const design = await createDocument({ featureId: f.id, stage: "design", title: "Design", body: MOCKUPS }, root);
    for (const phase of ["ui", "legacy"])
        await createTask({ featureId: f.id, title: `${phase} work`, phase, complexity: 1 }, root);
    const record = async (issues = []) => {
        const { evidence } = (await getSpecSlice(f.id, "ui", root));
        const { run, dir } = evidence;
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, "ready--light--390.png"), "png");
        const cell = {
            state: "ready", theme: "light", width: "390", screenshot: "ready--light--390.png", mockupScreen: 1,
            reached: { how: "real", detail: "opened it" }, uncaptured: null, issues, look: "sheet",
        };
        const manifest = {
            featureId: f.id, phase: "ui", run, createdAt: "2026-12-18T00:00:00.000Z", verdict: "pass",
            platform: "web", tools: "capture helper", mockups: [], cells: [cell],
        };
        await recordUiEvidence({ featureId: f.id, phase: "ui", run, manifest }, root);
        return run;
    };
    const first = (await getSpecSlice(f.id, "ui", root)).evidence;
    assert(first.previous === null, "a first review has evidence.previous: null");
    const script = first.capture.script;
    assert(script.endsWith(path.join("server", "dist", "capture.js")) && path.isAbsolute(script) && (await fs.stat(script)).isFile(), "evidence.capture.script is the absolute server/dist/capture.js and exists");
    assert(first.capture.node === process.execPath, "evidence.capture.node is this Node");
    await record();
    const second = (await getSpecSlice(f.id, "ui", root)).evidence;
    assert(second.run === "r2" && second.previous?.run === "r1" && second.previous.dir.endsWith(path.join("ui", "r1")), "after a record the slice names r1 as the previous run");
    assert(second.previous.carry === true && second.previous.reason === null, "with nothing changed, carry is allowed");
    // A crashed r2 (no manifest) is skipped: previous stays r1, next is r3.
    await fs.mkdir(second.dir, { recursive: true });
    const crashed = (await getSpecSlice(f.id, "ui", root)).evidence;
    assert(crashed.run === "r3" && crashed.previous?.run === "r1", "a crashed run is skipped as previous");
    await fs.rm(second.dir, { recursive: true });
    const legacy = (await getSpecSlice(f.id, "legacy", root)).evidence;
    assert(legacy.previous === null && legacy.capture.script === script, "a legacy one-line check gets previous: null and still the capture command");
    await writeDocument({ id: design.frontmatter.id, body: MOCKUPS.replace("Link expired", "Link gone") }, root);
    const changed = (await getSpecSlice(f.id, "ui", root)).evidence;
    assert(changed.previous?.run === "r1" && changed.previous.carry === false && /mockups changed/.test(changed.previous.reason ?? ""), `after the mockups change, carry is false with a reason (${changed.previous?.reason})`);
    await record([{ severity: "low", kind: "spec-conflict", text: "mockup vs R2" }]);
    const conflict = (await getSpecSlice(f.id, "ui", root)).evidence;
    assert(conflict.previous?.run === "r2" && conflict.previous.carry === false && /spec-conflict/.test(conflict.previous.reason ?? ""), `after a spec-conflict, carry is false with a reason (${conflict.previous?.reason})`);
    await fs.rm(root, { recursive: true, force: true });
}
main().catch((err) => {
    console.error(err);
    process.exit(1);
});
