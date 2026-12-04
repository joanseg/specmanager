// Phase 7.A smoke test — phase rollup, Fibonacci complexity validation,
// and legacy fallback for tasks.json that pre-dates the phase field.
//
// Usage: node dist/selftest-phases.js
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initProject, createFeature, createTask, updateTask, listPhases, getNextPhase, listTasks, setPhaseMeta, createDocument, getSpecSlice, matchPhaseHeading, } from "./core/index.js";
import { PolishFileSchema } from "./core/types.js";
// A plan whose first phase carries a full UI check block between its exit test
// and the next phase heading.
const UI_BLOCK_PLAN = [
    "# Plan",
    "",
    "## Phase screens — Pay screens",
    "",
    "| # | Task | Pts |",
    "|---|---|---|",
    "| 1.1 | Build the pay screen | 2 |",
    "",
    "**Exit test:** npm test",
    "",
    "**UI check:** web — npm run dev, open http://localhost:5173",
    "- **States:** `ready` (mockup 1) · `expired` (mockup 2; simulated: ?fixture=expired)",
    "- **Themes:** light, dark",
    "- **Widths:** 390, 320",
    "- **Narrowed:** no dark mockup — dark judged against DESIGN.md tokens",
    "",
    "## Phase api — Server",
    "",
    "**Exit test:** npm test",
    "",
].join("\n");
function assert(condition, message) {
    if (!condition)
        throw new Error(`FAIL: ${message}`);
    console.log(`ok — ${message}`);
}
async function main() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-phases-"));
    console.log(`tmp project: ${root}`);
    await initProject(root);
    const feature = await createFeature("Phased build", root);
    // 1. Create tasks across two phases.
    const a1 = await createTask({ featureId: feature.id, title: "A1", phase: "A", complexity: 2 }, root);
    const a2 = await createTask({ featureId: feature.id, title: "A2", phase: "A", complexity: 3, dependsOn: [a1.id] }, root);
    const b1 = await createTask({ featureId: feature.id, title: "B1", phase: "B", complexity: 1 }, root);
    assert(a1.phase === "A" && a1.complexity === 2, "task A1 persisted with phase + complexity");
    assert(b1.complexity === 1, "task B1 complexity stored");
    // 2. Reject complexity >= 5 with splitRequired.
    let rejected = false;
    try {
        await createTask({ featureId: feature.id, title: "too big", phase: "A", complexity: 5 }, root);
    }
    catch (err) {
        rejected = true;
        const e = err;
        assert(e.code === "splitRequired", "rejection carries splitRequired error code");
    }
    assert(rejected, "complexity 5 is rejected at create_task");
    // updateTask must reject too.
    let rejected2 = false;
    try {
        await updateTask({ id: a1.id, featureId: feature.id, complexity: 8 }, root);
    }
    catch {
        rejected2 = true;
    }
    assert(rejected2, "complexity 8 is rejected at update_task");
    // 3. Phase rollup in first-seen order.
    const phases = await listPhases(feature.id, root);
    assert(phases.length === 2, "two phases discovered");
    assert(phases[0].name === "A" && phases[0].order === 0, "phase A is first");
    assert(phases[1].name === "B" && phases[1].order === 1, "phase B is second");
    assert(phases[0].taskCount === 2 && phases[0].doneCount === 0, "phase A counts correct");
    // 4. getNextPhase returns A while A has open tasks.
    const next1 = await getNextPhase(feature.id, root);
    assert(next1?.name === "A", "next phase is A while A is incomplete");
    // 5. Complete phase A → next phase is B. (artifacts required for done transition.)
    await updateTask({ id: a1.id, featureId: feature.id, status: "done", artifacts: { files: ["src/a1.ts"] } }, root);
    await updateTask({ id: a2.id, featureId: feature.id, status: "done", artifacts: { files: ["src/a2.ts"] } }, root);
    const next2 = await getNextPhase(feature.id, root);
    assert(next2?.name === "B", "next phase advances to B once A is done");
    // 6. Complete B → no next phase.
    await updateTask({ id: b1.id, featureId: feature.id, status: "done", artifacts: { commits: ["b1abc"] } }, root);
    const next3 = await getNextPhase(feature.id, root);
    assert(next3 === null, "no next phase when all phases done");
    // 7. Legacy fallback: hand-write a tasks.json without phase/complexity fields and read it back.
    const legacy = await createFeature("Legacy feature", root);
    const legacyTasksPath = path.join(root, ".claude/specs/features", legacy.slug, "plan", "tasks.json");
    await fs.mkdir(path.dirname(legacyTasksPath), { recursive: true });
    const now = new Date().toISOString();
    await fs.writeFile(legacyTasksPath, JSON.stringify({
        tasks: [
            {
                id: "task-1",
                featureId: legacy.id,
                title: "Pre-phase task",
                status: "todo",
                dependsOn: [],
                artifacts: { commits: [], files: [], pr: null },
                createdAt: now,
                updatedAt: now,
            },
        ],
    }, null, 2), "utf8");
    const legacyTasks = await listTasks(legacy.id, root);
    assert(legacyTasks.length === 1, "legacy tasks.json reads back");
    assert(legacyTasks[0].phase === "default", "legacy task defaults to phase 'default'");
    assert(legacyTasks[0].complexity === null, "legacy task defaults to complexity null");
    const legacyPhases = await listPhases(legacy.id, root);
    assert(legacyPhases.length === 1 && legacyPhases[0].name === "default", "legacy task surfaces under 'default' phase");
    // 8. Blocked status rolls a phase up to `blocked` (R1 AC2 surfacing).
    const blk = await createFeature("Blocked rollup", root);
    const bt = await createTask({ featureId: blk.id, title: "BK1", phase: "core", complexity: 2 }, root);
    await updateTask({ id: bt.id, featureId: blk.id, status: "blocked" }, root);
    const blkPhases = await listPhases(blk.id, root);
    assert(blkPhases[0].status === "blocked", "a blocked task rolls the phase up to blocked");
    assert(blkPhases[0].blockedCount === 1, "phase blockedCount reflects the blocked task");
    // 9. Defaults without meta: kind "build", no prerequisites.
    assert(phases.every((p) => p.kind === "build" && p.prerequisites.length === 0), "phases without meta default to kind 'build' and no prerequisites");
    // 10. Meta-only placeholder phase: listed empty, last, kind placeholder; getNextPhase skips it.
    const spk = await createFeature("Spike then placeholder", root);
    await createTask({ featureId: spk.id, title: "S1", phase: "spike", complexity: 2 }, root);
    await setPhaseMeta(spk.id, "spike", { testCommand: "npm test", kind: "spike" }, root);
    await setPhaseMeta(spk.id, "build", { testCommand: "none", kind: "placeholder" }, root);
    await setPhaseMeta(spk.id, "renamed", { testCommand: "none" }, root);
    const spkPhases = await listPhases(spk.id, root);
    assert(spkPhases.length === 2, "placeholder listed; stale non-placeholder meta key ignored");
    assert(spkPhases[0].name === "spike" && spkPhases[0].kind === "spike", "spike phase first, kind spike");
    const ph = spkPhases[1];
    assert(ph.name === "build" && ph.order === 1, "placeholder appended last");
    assert(ph.kind === "placeholder" && ph.status === "empty", "placeholder has kind placeholder, status empty");
    assert(ph.taskCount === 0 && ph.prerequisites.length === 0, "placeholder has zero tasks, no prerequisites");
    const spkNext = await getNextPhase(spk.id, root);
    assert(spkNext?.name === "spike", "getNextPhase returns the spike while it is open");
    const s1 = (await listTasks(spk.id, root))[0];
    await updateTask({ id: s1.id, featureId: spk.id, status: "done", artifacts: { commits: ["s1abc"] } }, root);
    assert((await getNextPhase(spk.id, root)) === null, "getNextPhase skips the empty placeholder");
    // 11. A UI check block's bullets never read as phase headings, and never cut
    //     or leak a phase's plan section.
    const headings = UI_BLOCK_PLAN.split("\n").map(matchPhaseHeading).filter((h) => h !== null);
    assert(headings.join(",") === "screens,api", "a UI check block adds no phase headings");
    const uiPlan = await createFeature("UI check block", root);
    await createDocument({ featureId: uiPlan.id, stage: "plan", title: "UI plan", body: UI_BLOCK_PLAN }, root);
    await createTask({ featureId: uiPlan.id, title: "Pay screen", phase: "screens", complexity: 2 }, root);
    await createTask({ featureId: uiPlan.id, title: "Pay API", phase: "api", complexity: 1 }, root);
    const uiPhases = await listPhases(uiPlan.id, root);
    assert(uiPhases.map((p) => `${p.name}:${p.taskCount}`).join(",") === "screens:1,api:1", "phases and task counts are unchanged by the block");
    const screensSlice = (await getSpecSlice(uiPlan.id, "screens", root));
    assert(screensSlice.planSection.includes("**Exit test:** npm test"), "the phase section keeps its exit test");
    assert(screensSlice.planSection.endsWith("- **Narrowed:** no dark mockup — dark judged against DESIGN.md tokens"), "the phase section runs through the block's last bullet");
    assert(!screensSlice.planSection.includes("Phase api"), "the block does not leak into the next phase");
    assert(screensSlice.uiCheck.cells.length === 8, "the block parses to its full matrix");
    const apiSlice = (await getSpecSlice(uiPlan.id, "api", root));
    assert(apiSlice.planSection.startsWith("## Phase api") && apiSlice.uiCheck === null, "the next phase parses on its own, with no UI check");
    // 12. A polish phase carries kind "polish" and rolls up like a build phase;
    //     an empty or missing polish file parses to empty rounds and backlog.
    const pol = await createFeature("Polish kind", root);
    await createTask({ featureId: pol.id, title: "P1", phase: "polish-core", complexity: 1 }, root);
    await setPhaseMeta(pol.id, "polish-core", { testCommand: "none", kind: "polish" }, root);
    const polPhase = (await listPhases(pol.id, root))[0];
    assert(polPhase.kind === "polish" && polPhase.status === "todo", "a polish phase keeps kind polish and builds like build");
    assert((await getNextPhase(pol.id, root))?.name === "polish-core", "getNextPhase returns an open polish phase");
    const empty = PolishFileSchema.parse({});
    assert(empty.rounds.length === 0 && empty.backlog.length === 0, "{} parses as { rounds: [], backlog: [] }");
    const round = PolishFileSchema.parse({ rounds: [{ phase: "core", run: "r1", createdAt: "t", suggestions: [{ id: "p1", rank: 1, reason: "x", screenshots: ["a.png"] }] }] });
    assert(round.rounds[0].picked === null && round.rounds[0].polishPhase === null, "an undecided round defaults picked and polishPhase to null");
    // 13. A polish phase appended after build (create_task, then set_phase_meta)
    //     comes last and leaves the existing phase order unchanged (R13).
    const app = await createFeature("Polish appended", root);
    await createTask({ featureId: app.id, title: "Spike", phase: "spike", complexity: 1 }, root);
    await createTask({ featureId: app.id, title: "Screens", phase: "screens", complexity: 2 }, root);
    await createTask({ featureId: app.id, title: "API", phase: "api", complexity: 1 }, root);
    await setPhaseMeta(app.id, "spike", { testCommand: "npm test", kind: "spike" }, root);
    const before = (await listPhases(app.id, root)).map((p) => `${p.order}:${p.name}:${p.kind}`);
    await createTask({ featureId: app.id, title: "Tighten header", phase: "screens-polish", complexity: 1 }, root);
    await createTask({ featureId: app.id, title: "Trim copy", phase: "screens-polish", complexity: 1 }, root);
    await setPhaseMeta(app.id, "screens-polish", { testCommand: "npm test", kind: "polish" }, root);
    const after = await listPhases(app.id, root);
    assert(after.slice(0, before.length).map((p) => `${p.order}:${p.name}:${p.kind}`).join(",") === before.join(","), "appending a polish phase leaves the existing phases' order and kinds unchanged");
    const last = after[after.length - 1];
    assert(after.length === before.length + 1 && last.name === "screens-polish" && last.order === before.length, "the polish phase comes last");
    assert(last.kind === "polish" && last.taskCount === 2, "the appended phase has kind polish and its tasks");
    console.log("\nAll Phase 7.A assertions passed.");
    console.log(`Inspect the tmp project at: ${root}`);
}
main().catch((err) => {
    console.error(err);
    process.exit(1);
});
