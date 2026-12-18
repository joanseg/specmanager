#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { startBoardServer, BoardServer } from "./board-server.js";
import { spawn } from "node:child_process";

import {
  type DocFrontmatter,
  STAGE,
  DOC_KIND,
  DOC_STATUS,
  TASK_STATUS,
  TASK_COMPLEXITY,
  GENERATED_BY,
  events,
  initProject,
  listFeatures,
  createFeature,
  listDocuments,
  readDocumentById,
  createDocument,
  sanitizeDesignBriefBody,
  DESIGN_BRIEF_MAX_BYTES,
  writeDocument,
  setStatus,
  checkGate,
  listStale,
  linkDocuments,
  listTasks,
  createTask,
  updateTask,
  listPhases,
  getNextPhase,
  getPhaseCompletion,
  getSpecSlice,
  recordUiEvidence,
  getUiEvidence,
  recordPolish,
  PolishSuggestionSchema,
  setPhaseMeta,
  PhaseKindSchema,
  PrerequisiteSchema,
  resolveActiveCard,
  setActiveBuild,
  clearActiveBuild,
  syncClaudeMd,
  syncDesignMd,
  mergeSynthesizedTokens,
  writeManifest,
  RESEARCH_KIND,
  createStudy,
  listStudySummaries,
  readResearchDocById,
  createResearchDoc,
  writeResearchDoc,
  handoffStudyItems,
  createProduct,
  growthOverview,
  writeGrowthProfile,
  createPlay,
  readPlayById,
  writePlay,
  confirmPlay,
  recordPublish,
  recordResult,
  playUsual,
  PlayRecord,
  isPlainTextChannel,
  PlayOriginSchema,
  createGrowthDoc,
  readGrowthDocById,
  writeGrowthDoc,
  setFeatureProduct,
  handoffGrowthGaps,
  GROWTH_DOC_KIND,
  AuditAreaSchema,
  ScorecardChannelSchema,
  SurfaceSchema,
  DataSourceEntrySchema,
  listLessons,
  matchLessons,
  draftUpstream,
  recordUpstream,
  UpstreamOutcomeSchema,
} from "./core/index.js";
import { checkMockupBudget, readStylePrefs, writeStylePrefs } from "./core/word-budget.js";

const PROJECT_DIR =
  process.env.SPECMANAGER_PROJECT_DIR ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const BOARD_PORT = Number(process.env.SPECMANAGER_BOARD_PORT ?? 4317);

function text(payload: unknown) {
  return {
    content: [
      { type: "text" as const, text: typeof payload === "string" ? payload : JSON.stringify(payload) },
    ],
  };
}

function ok<T>(data: T) {
  return text({ ok: true, data });
}

/** Slim list projection: full metadata stays on read_document. */
function docSummary(d: { frontmatter: DocFrontmatter; filePath: string }) {
  const { id, featureId, stage, kind, status, stale, title, version, phase } = d.frontmatter;
  return { id, featureId, stage, kind, status, stale, title, version, phase, filePath: d.filePath };
}

/** Slim mutation ack for document writes: the caller already holds the rest. */
function docAck(d: { frontmatter: DocFrontmatter; filePath: string }) {
  return { id: d.frontmatter.id, version: d.frontmatter.version, filePath: d.filePath };
}

function fail(message: string) {
  return text({ ok: false, error: message });
}

const server = new McpServer({ name: "specmanager", version: "0.1.0" });

server.registerTool(
  "specmanager_init",
  {
    title: "Initialise SpecManager in the project",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Scaffold .claude/specs/ in the project, write the manifest cache, and write/refresh the managed CLAUDE.md block.",
    inputSchema: z.object({ repoPaths: z.array(z.string()).optional() }),
  },
  async ({ repoPaths }) => ok(await initProject(PROJECT_DIR, { repoPaths }))
);

server.registerTool(
  "list_features",
  {
    title: "List features",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "List all features in the project.",
    inputSchema: z.object({}),
  },
  async () => ok(await listFeatures(PROJECT_DIR))
);

server.registerTool(
  "create_feature",
  {
    title: "Create a feature",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: "Create a new feature pipeline by title. Returns the feature record.",
    inputSchema: z.object({ title: z.string().min(1) }),
  },
  async ({ title }) => {
    const f = await createFeature(title, PROJECT_DIR);
    await writeManifest(PROJECT_DIR);
    await syncClaudeMd(PROJECT_DIR);
    return ok(f);
  }
);

server.registerTool(
  "list_documents",
  {
    title: "List documents",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "List documents, optionally filtered by featureId / stage / status / stale.",
    inputSchema: z.object({
      featureId: z.string().optional(),
      stage: STAGE.optional(),
      status: DOC_STATUS.optional(),
      stale: z.boolean().optional(),
    }),
  },
  async (filter) => {
    const docs = await listDocuments(filter, PROJECT_DIR);
    return ok(docs.map(docSummary));
  }
);

server.registerTool(
  "read_document",
  {
    title: "Read a document",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "Return a document's frontmatter and body by id.",
    inputSchema: z.object({ id: z.string() }),
  },
  async ({ id }) => {
    try {
      const d = await readDocumentById(id, PROJECT_DIR);
      return ok({ ...d.frontmatter, body: d.body, filePath: d.filePath });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "create_document",
  {
    title: "Create a draft document",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a draft document in a feature+stage. For walkthrough docs, pass `phase` (e.g. \"Foundation\") so the manifest can link the doc to its phase; the filename is derived from `phase` (`phase-<name>.md`, or `feature.md` for `phase: \"final\"`). Pass `kind: \"interview\"` with stage `prd` to store a pre-PRD interview artifact; filename defaults to `interview.md`.",
    inputSchema: z.object({
      featureId: z.string(),
      stage: STAGE,
      title: z.string().min(1),
      body: z.string().optional(),
      filename: z.string().optional(),
      generatedBy: GENERATED_BY.optional(),
      dependsOn: z.array(z.string()).optional(),
      basedOn: z.record(z.string(), z.number()).optional(),
      phase: z.string().optional(),
      kind: DOC_KIND.optional(),
    }),
  },
  async (input) => {
    try {
      const d = await createDocument(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(docAck(d));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "design_style",
  {
    title: "Read or record design style references and word budget",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Read the owner's style references and the per-screen word budget from the style block in ./docs/DESIGN.md. With no `set`, reads only: `references` is null when the owner was never asked, \"none\" when they answered None, else a list of image paths or website URLs; `wordBudget` defaults to 40 (`budgetSource: \"default\"`). With `set`, records `references` and/or `wordBudget` (a positive integer); unspecified fields keep their current value. Creates DESIGN.md first when it is missing.",
    inputSchema: z.object({
      set: z
        .object({
          references: z.union([z.array(z.string().min(1)), z.literal("none")]).optional(),
          wordBudget: z.number().int().positive().optional(),
        })
        .optional(),
    }),
  },
  async ({ set }) => {
    try {
      return ok(set ? await writeStylePrefs(set, PROJECT_DIR) : await readStylePrefs(PROJECT_DIR));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "create_design_brief",
  {
    title: "Create a draft design brief",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a draft design doc (stacked high-fi screen mockups) in the design stage. Body is one self-contained HTML document — rendered screens + explanatory notes. Wraps create_document with stage=\"design\", defangs any `---` at column 0 (gray-matter collision), and rejects bodies larger than 5MB. When the body carries `<meta name=\"sm-word-budget\" content=\"<n>\">`, refuses it if any `sm-screen` has more than <n> visible words (text inside `[data-sm-exempt]` and `[data-sm-disclosed]` excluded), one line per screen: `screen <n> \"<title>\": <w> words > budget <b>`; on success the ack adds `wordBudget` and `screens` (n, title, words). No meta ⇒ no check. Writes to design/mockups.html.",
    inputSchema: z.object({
      featureId: z.string(),
      title: z.string().min(1),
      body: z.string(),
      dependsOn: z.array(z.string()).optional(),
      basedOn: z.record(z.string(), z.number()).optional(),
    }),
  },
  async ({ featureId, title, body, dependsOn, basedOn }) => {
    const bytes = Buffer.byteLength(body, "utf8");
    if (bytes > DESIGN_BRIEF_MAX_BYTES) {
      return fail(
        `design brief body is ${bytes} bytes — cap is ${DESIGN_BRIEF_MAX_BYTES}. Refer to large screenshots by repo-relative path instead of inlining as data: URIs.`
      );
    }
    const clean = sanitizeDesignBriefBody(body);
    const budget = checkMockupBudget(clean);
    if (budget && budget.over.length > 0) {
      return fail(`mockup over its word budget — cut text and call again:\n${budget.over.join("\n")}`);
    }
    try {
      const d = await createDocument(
        {
          featureId,
          stage: "design",
          title,
          body: clean,
          dependsOn,
          basedOn,
          generatedBy: "agent",
        },
        PROJECT_DIR
      );
      await writeManifest(PROJECT_DIR);
      const ack = docAck(d);
      return ok(budget ? { ...ack, wordBudget: budget.wordBudget, screens: budget.screens } : ack);
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "write_document",
  {
    title: "Replace a document body",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    description:
      "Replace a document's body / metadata; bumps version. Pass baseVersion for optimistic concurrency. A design doc's body gets the same treatment as create_design_brief: refused over 5MB, `---` at column 0 defanged.",
    inputSchema: z.object({
      id: z.string(),
      body: z.string().optional(),
      title: z.string().optional(),
      generatedBy: GENERATED_BY.optional(),
      baseVersion: z.number().int().nonnegative().optional(),
      dependsOn: z.array(z.string()).optional(),
      basedOn: z.record(z.string(), z.number()).optional(),
    }),
  },
  async (input) => {
    try {
      const d = await writeDocument(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(docAck(d));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "set_status",
  {
    title: "Approve or reopen a document",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Transition a document between draft and approved. Reopening (approved→draft) flags downstream docs stale.",
    inputSchema: z.object({ id: z.string(), status: DOC_STATUS }),
  },
  async ({ id, status }) => {
    try {
      const d = await setStatus(id, status, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      await syncClaudeMd(PROJECT_DIR);
      return ok({ id: d.frontmatter.id, status: d.frontmatter.status, stale: d.frontmatter.stale });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "check_gate",
  {
    title: "Check a stage gate",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Check whether the prerequisite for a feature's stage is met (prior stage approved, or — for walkthrough — all tasks in the named phase are done). `phase` defaults to 'default' and is only meaningful for the walkthrough stage.",
    inputSchema: z.object({
      featureId: z.string(),
      stage: STAGE,
      phase: z.string().optional(),
    }),
  },
  async ({ featureId, stage, phase }) =>
    ok(await checkGate(featureId, stage, PROJECT_DIR, { phase }))
);

server.registerTool(
  "list_stale",
  {
    title: "List stale documents",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "List documents currently flagged stale.",
    inputSchema: z.object({}),
  },
  async () => {
    const docs = await listStale(PROJECT_DIR);
    return ok(docs.map((d) => ({ ...d.frontmatter, filePath: d.filePath })));
  }
);

server.registerTool(
  "link_documents",
  {
    title: "Link two documents",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "Record a dependsOn edge from downstream to upstream and stamp the basedOn version.",
    inputSchema: z.object({ downstreamId: z.string(), upstreamId: z.string() }),
  },
  async ({ downstreamId, upstreamId }) => {
    try {
      const d = await linkDocuments(downstreamId, upstreamId, PROJECT_DIR);
      return ok({ ...d.frontmatter });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "list_tasks",
  {
    title: "List tasks",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "List tasks for a feature.",
    inputSchema: z.object({ featureId: z.string() }),
  },
  async ({ featureId }) => ok(await listTasks(featureId, PROJECT_DIR))
);

server.registerTool(
  "create_task",
  {
    title: "Create a task",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a task on a feature's plan. `phase` groups tasks into a working-software increment. `complexity` is Fibonacci (1|2|3|5|8|13); values ≥5 are rejected — split before persisting.",
    inputSchema: z.object({
      featureId: z.string(),
      title: z.string().min(1),
      stageRef: z.string().optional(),
      phase: z.string().optional(),
      complexity: TASK_COMPLEXITY.nullable().optional(),
      dependsOn: z.array(z.string()).optional(),
    }),
  },
  async (input) => {
    try {
      const t = await createTask(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok({ id: t.id, status: t.status, phase: t.phase, complexity: t.complexity });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "update_task",
  {
    title: "Update a task",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "Update a task's status, title, phase, complexity, or artifacts.",
    inputSchema: z.object({
      id: z.string(),
      featureId: z.string(),
      status: TASK_STATUS.optional(),
      title: z.string().optional(),
      phase: z.string().optional(),
      complexity: TASK_COMPLEXITY.nullable().optional(),
      artifacts: z
        .object({
          commits: z.array(z.string()).optional(),
          files: z.array(z.string()).optional(),
          pr: z.string().nullable().optional(),
        })
        .optional(),
    }),
  },
  async (input) => {
    try {
      const t = await updateTask(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok({ id: t.id, status: t.status, phase: t.phase, complexity: t.complexity });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "list_phases",
  {
    title: "List phases",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "List a feature's phases (groups of tasks that ladder up to a testable working-software increment), in first-seen order.",
    inputSchema: z.object({ featureId: z.string() }),
  },
  async ({ featureId }) => ok(await listPhases(featureId, PROJECT_DIR))
);

server.registerTool(
  "get_next_phase",
  {
    title: "Get the next phase to build",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Return the first phase whose tasks aren't all done, or null if every phase is complete. Used by /specmanager-build.",
    inputSchema: z.object({ featureId: z.string() }),
  },
  async ({ featureId }) => ok(await getNextPhase(featureId, PROJECT_DIR))
);

server.registerTool(
  "get_phase_completion",
  {
    title: "Get phase completion",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Deterministic 'is this phase done and does it still need a walkthrough?' predicate, queried by /specmanager-build after the builder returns OR errors so the post-phase pipeline never depends on the builder's exit path. Returns { complete, hasWalkthrough, needsWalkthrough, isSinglePhase, taskCount, doneCount }, or null for an unknown phase.",
    inputSchema: z.object({ featureId: z.string(), phase: z.string() }),
  },
  async ({ featureId, phase }) => ok(await getPhaseCompletion(featureId, phase, PROJECT_DIR))
);

server.registerTool(
  "get_spec_slice",
  {
    title: "Get the reviewer spec slice",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Assemble the spec-compliance reviewer's slice for one phase: the phase's plan.md section, its task titles/notes, and the Architecture sections named in meta.architectureRefs (resolved by leading id-token or kebab-slug; name-matching fallback when refs are absent). When the phase's plan section carries a **UI check:** line it also returns uiCheck (the parsed block: platform, launch, matrix of states/themes/widths or null for a legacy one-line check, and the full cell list), design (the feature's Design doc id, filePath, status and mockup screen index, or null), designMd ({ path, exists }) and evidence ({ run, dir, previous, capture }: the next run folder the reviewer saves PNGs into; previous, the latest recorded run of this phase { run, dir, carry, reason } to compare with — null on a first review or a legacy one-line check, carry false with a reason when the mockups, DESIGN.md or the UI check block changed, the run holds a spec-conflict or the platform differs; capture, the capture helper command { node, script } the reviewer runs as \"<node>\" \"<script>\" \"<dir>/capture-list.json\", adding --previous \"<previous.dir>\" only when previous.carry is true); all four are null when there is no UI check. Returns { planSection, tasks, architecture, unresolvedRefs, fallbackUsed, uiCheck, design, designMd, evidence }, or null for an unknown phase. Called by /specmanager-build before dispatching the reviewer; pass it to the reviewer verbatim.",
    inputSchema: z.object({ featureId: z.string(), phase: z.string() }),
  },
  async ({ featureId, phase }) => ok(await getSpecSlice(featureId, phase, PROJECT_DIR))
);

server.registerTool(
  "get_lessons",
  {
    title: "Get project lessons",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Project lessons parsed from every walkthrough's `### Project lessons`, newest first. `repo` keeps that repo's lessons only; `paths` (the files you will touch, repo-relative, leading `./` stripped) keeps lessons whose path is `.`, the exact file, or a directory prefix of one. Paths match only within the same repo: `paths` without `repo` returns no lessons. Repo alone ⇒ all of that repo's lessons; no query ⇒ all lessons. Returns { lessons, malformed } — malformed bullets are never matched.",
    inputSchema: z.object({ repo: z.string().optional(), paths: z.array(z.string()).optional() }),
  },
  async ({ repo, paths }) => {
    try {
      const { lessons, malformed } = await listLessons(PROJECT_DIR);
      return ok({ lessons: matchLessons(lessons, { repo, paths }), malformed });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "upstream_lessons",
  {
    title: "Draft or record upstream SpecManager lessons",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Without `record`: draft an issue for the plugin repo from the feature's walkthrough `### SpecManager lessons`, scrubbed of project names, paths, emails and URLs; `text` re-checks the owner's edited body. Returns { repo, already, title, body, count, leaks } — `repo` is plugin.json `repository`, `already` the recorded outcome or null, and a non-empty `leaks` blocks the send. With `record`: store the outcome once in tasks.json meta.upstreamLessons ({ outcome, at, issueUrl? }); `sent` requires the created issue's `issueUrl`, `declined` (owner said no) and `unavailable` (gh missing or not signed in) take none; a second record for the feature is refused. This tool never sends anything itself.",
    inputSchema: z.object({
      featureId: z.string(),
      text: z.string().optional(),
      record: z.object({ outcome: UpstreamOutcomeSchema, issueUrl: z.string().optional() }).optional(),
    }),
  },
  async ({ featureId, text: body, record }) => {
    try {
      if (record) return ok(await recordUpstream(featureId, record, PROJECT_DIR));
      return ok(await draftUpstream(featureId, body, PROJECT_DIR));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "record_ui_evidence",
  {
    title: "Record a reviewer's UI evidence",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Persist the reviewer's UI evidence manifest as walkthroughs/evidence/<phase>/<run>/manifest.json — the only writer of manifest.json — and hold it to the phase's parsed UI check. A carried cell may be a stub { state, theme, width, screenshot, carriedFrom }: core copies mockupScreen, reached, issues and words from the previous recorded run. Validates the manifest (bare PNG names present in the run folder, `reached` on every captured cell, `uncaptured` cells have no screenshot), then re-checks every carry against the files on disk — refused with no previous run, when carry is off, when the earlier cell is missing, uncaptured, or had a high/medium mismatch or a spec-conflict, when the two PNGs differ, or when carriedFrom is not the run of its last look — and, for a UI check with a matrix, every look: each captured cell that is not carried needs look \"sheet\" or \"full\", and a state flagged zoom needs \"full\". A refusal lists every problem. Stamps references (hashes of the Design doc, DESIGN.md and the UI check) on the written manifest. Returns { path, complete, missingCells, uncaptured, blocking, conflicts, carried }: complete is true only when every expected cell has a screenshot (a carried cell counts); blocking = high/medium mismatches; conflicts = spec-conflict issues; carried = the number of carried cells. Called by /specmanager-build after every reviewer return; a `pass` with complete=false is treated as needs_human. Idempotent per run.",
    inputSchema: z.object({
      featureId: z.string(),
      phase: z.string().min(1),
      run: z.string().regex(/^r[1-9]\d*$/),
      manifest: z.unknown(),
    }),
  },
  async ({ featureId, phase, run, manifest }) => {
    try {
      return ok(await recordUiEvidence({ featureId, phase, run, manifest }, PROJECT_DIR));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "get_ui_evidence",
  {
    title: "Get UI evidence runs",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "List the recorded UI evidence runs (oldest first, each with its manifest) for one phase, or for every phase that has runs when phase is omitted. Each entry carries boardPath `/#/evidence/<featureId>/<phase>` — append it to board_url's url for the board's Evidence view. Read-only; an unknown feature or phase yields [].",
    inputSchema: z.object({ featureId: z.string(), phase: z.string().optional() }),
  },
  async ({ featureId, phase }) => {
    const phases = await getUiEvidence(featureId, phase, PROJECT_DIR);
    return ok(
      phases.map((p) => ({
        ...p,
        boardPath: `/#/evidence/${encodeURIComponent(featureId)}/${encodeURIComponent(p.phase)}`,
      }))
    );
  }
);

server.registerTool(
  "record_polish",
  {
    title: "Record a polish step",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Record one polish step for a source phase in features/<slug>/polish.json — the only writer of polish.json. Pass at least one of: `suggestions` (the polisher's ranked list from evidence run `run`: ≤8 items, ids p1–p8, unique ranks, a one-line reason ≤160 chars, every screenshot a cell PNG in that run's manifest), `picked` (the owner's chosen ids from the round), `polishPhase` (the phase the planner appended for the picks). One round per phase: suggestions for a phase that already has a round, or for a `kind: \"polish\"` phase, go to the backlog. Returns { path, round, backlogged }.",
    inputSchema: z.object({
      featureId: z.string(),
      phase: z.string().min(1),
      run: z.string().regex(/^r[1-9]\d*$/),
      suggestions: z.array(PolishSuggestionSchema).optional(),
      picked: z.array(z.string()).optional(),
      polishPhase: z.string().min(1).optional(),
    }),
  },
  async (input) => {
    try {
      return ok(await recordPolish(input, PROJECT_DIR));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "set_phase_meta",
  {
    title: "Set phase metadata",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Set a phase's planner metadata in tasks.json: `testCommand` (a runnable shell command, or the literal \"none\" for an intentionally test-less phase — never omit it) and `architectureRefs` (the Architecture anchors that phase implements, e.g. [\"R1\",\"core-active-card\"]). Optional `kind`: \"build\" (default), \"spike\" (a time-boxed prototype that de-risks the rest), \"placeholder\" (meta-only, zero tasks, filled after the spike — call this for it even though it has no create_task), or \"polish\" (the planner's polish-mode phase, built like \"build\"). Optional `prerequisites`: human setup the phase needs ({ id, title, kind: account|credential|access|test-account|other, neededBy: task ids, [] = from the first task, grantVia: how to grant it, e.g. an MCP server, CLI login or token env var}) — never a secret value. The call replaces the phase's whole meta entry. The Stop-gate reads testCommand as its primary verification source; the reviewer slice resolves architectureRefs. Call once per phase after create_task.",
    inputSchema: z.object({
      featureId: z.string(),
      phase: z.string().min(1),
      testCommand: z.string().min(1),
      architectureRefs: z.array(z.string()).optional(),
      kind: PhaseKindSchema.optional(),
      prerequisites: z.array(PrerequisiteSchema).optional(),
    }),
  },
  async ({ featureId, phase, testCommand, architectureRefs, kind, prerequisites }) => {
    try {
      await setPhaseMeta(featureId, phase, { testCommand, architectureRefs, kind, prerequisites }, PROJECT_DIR);
      return ok({
        phase,
        testCommand,
        architectureRefs: architectureRefs ?? [],
        kind: kind ?? "build",
        prerequisites: prerequisites ?? [],
      });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "resolve_active_card",
  {
    title: "Resolve the active build card",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Resolve the active card deterministically: the feature with open plan tasks, its active phase (first phase not all-done), and that phase's verification target (meta.testCommand primary, plan.md **Exit test:** line fallback) + architectureRefs + open task ids. Returns null when nothing is in flight. A read-only view of the pinned phase; the Stop-gate itself judges a finishing `specmanager:builder` (SubagentStop) by the `Dispatch:` line of that builder's prompt, via the resolve-active-card CLI.",
    inputSchema: z.object({}),
  },
  async () => ok(await resolveActiveCard(PROJECT_DIR))
);

server.registerTool(
  "set_active_build",
  {
    title: "Mark a build as active",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Arm the builder gate: write the active-build marker (.cache/active-build.json) pinning the Stop-gate to one {featureId, phase}, and reset that phase's retry budget (deletes its stop-gate counters). The gate then judges each `specmanager:builder` when it completes (SubagentStop), using the `Dispatch:` line of that builder's prompt; the chat's own stops are never gated. Called by /specmanager-build when a phase starts. sessionId is filled from the env (CLAUDE_CODE_SESSION_ID) so the gate only fires for this session.",
    inputSchema: z.object({ featureId: z.string(), phase: z.string() }),
  },
  async ({ featureId, phase }) => {
    try {
      const sessionId = process.env.CLAUDE_CODE_SESSION_ID ?? null;
      await setActiveBuild({ featureId, phase, sessionId }, PROJECT_DIR);
      return ok({ featureId, phase, sessionId });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "clear_active_build",
  {
    title: "Clear the active build marker",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Delete the active-build marker (idempotent). Called by /specmanager-build on every terminal path (phase done or blocked) so the next builder stop is a no-op.",
    inputSchema: z.object({}),
  },
  async () => {
    try {
      await clearActiveBuild(PROJECT_DIR);
      return ok({ cleared: true });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "sync_claude_md",
  {
    title: "Refresh the managed CLAUDE.md block",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "Rewrite the managed SpecManager block in the project CLAUDE.md.",
    inputSchema: z.object({}),
  },
  async () => ok(await syncClaudeMd(PROJECT_DIR))
);

server.registerTool(
  "sync_design_md",
  {
    title: "Generate or refresh docs/DESIGN.md",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Generate or refresh ./docs/DESIGN.md from the project's UI sources. Idempotent. mode=init creates if missing; mode=refresh updates only the managed block.",
    inputSchema: z.object({ mode: z.enum(["init", "refresh"]).optional() }),
  },
  async ({ mode }) => ok(await syncDesignMd(PROJECT_DIR, { mode: mode ?? "refresh" }))
);

server.registerTool(
  "bootstrap_design_tokens",
  {
    title: "Seed starter design tokens",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Seed synthesized starter design tokens back into ./docs/DESIGN.md's managed block (R5/AC8). Fills ONLY placeholder/TODO or absent fields — never clobbers harvested real values — and rewrites only the region between the design markers. The single AC8 write path: the designer persists synthesized tokens through this tool, never via raw Write. Pass partial maps; e.g. { colors: { primary: \"#FF5733\" }, rounded: { md: \"10px\" } }.",
    inputSchema: z.object({
      tokens: z.object({
        colors: z.record(z.string(), z.string()).optional(),
        rounded: z.record(z.string(), z.string()).optional(),
        spacing: z.record(z.string(), z.string()).optional(),
        typography: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number()]))).optional(),
        components: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number()]))).optional(),
      }),
    }),
  },
  async ({ tokens }) => {
    try {
      return ok(await mergeSynthesizedTokens(PROJECT_DIR, tokens));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

let board: BoardServer | null = null;

server.registerTool(
  "board_url",
  {
    title: "Get the board URL",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Return the localhost URL of the kanban board server, and whether it is currently running.",
    inputSchema: z.object({}),
  },
  async () =>
    ok({
      url: board?.url ?? null,
      available: board !== null,
      preferredPort: BOARD_PORT,
    })
);

server.registerTool(
  "open_board",
  {
    title: "Open the board in the browser",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Open the SpecManager kanban board in the user's default browser. Returns the URL it tried to open.",
    inputSchema: z.object({}),
  },
  async () => {
    if (!board) {
      return fail("board server is not running — restart the Claude Code session");
    }
    const url = board.url;
    const cmd =
      process.platform === "darwin" ? "open" :
      process.platform === "win32" ? "cmd" :
      "xdg-open";
    const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
    try {
      const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
      child.unref();
      return ok({ url, opened: true });
    } catch (err) {
      return fail(`could not open browser (${(err as Error).message}); URL: ${url}`);
    }
  }
);

// ---- Research studies (researcher mode) ----

/** Slim mutation ack for research doc writes. */
function researchAck(d: { frontmatter: { id: string; version: number }; filePath: string }) {
  return { id: d.frontmatter.id, version: d.frontmatter.version, filePath: d.filePath };
}

server.registerTool(
  "create_study",
  {
    title: "Create a research study",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a research study (research/<slug>/study.json plus an empty notes/ folder). Returns the study record.",
    inputSchema: z.object({ title: z.string().min(1), idea: z.string().min(1) }),
  },
  async ({ title, idea }) => {
    try {
      const s = await createStudy({ title, idea }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(s);
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "list_studies",
  {
    title: "List research studies",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "List research studies (or one, by studyId) with doc summaries (id, kind, docType on doc, version, outdated[]; the brief is listed as kind brief), newNotes[], nextStep, steps[] (per-step done/next/flag/open/locked + gate reason), buildList[], handedOff[] feature ids and handoffs[] ({ itemId, featureId, slug }).",
    inputSchema: z.object({ studyId: z.string().optional() }),
  },
  async ({ studyId }) => {
    try {
      return ok(await listStudySummaries(studyId, PROJECT_DIR));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "read_research_doc",
  {
    title: "Read a research doc",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "Return a research doc's frontmatter, body and filePath by id.",
    inputSchema: z.object({ id: z.string() }),
  },
  async ({ id }) => {
    try {
      const d = await readResearchDocById(id, PROJECT_DIR);
      return ok({ ...d.frontmatter, body: d.body, filePath: d.filePath });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "create_research_doc",
  {
    title: "Create a research doc",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a research doc. Single kinds (brief, market, user-research, marketing, strategy) are one per study and fail with \"use write_research_doc\" if the kind already exists. kind doc is many per study and requires docType (wireframes, client-presentation, partner-presentation, investor-deck, one-pager, or any custom string); its id is doc-<study-slug>-<doc-slug>. docType is rejected on other kinds. Enforces the research ordering gate (the brief is always open; doc needs market research). doc bodies are HTML, sanitised and capped at 5MB.",
    inputSchema: z.object({
      studyId: z.string(),
      kind: RESEARCH_KIND,
      docType: z.string().min(1).optional(),
      title: z.string().min(1),
      body: z.string(),
      dependsOn: z.array(z.string()).optional(),
      basedOn: z.record(z.string(), z.number()).optional(),
    }),
  },
  async (input) => {
    try {
      const d = await createResearchDoc({ ...input, generatedBy: "agent" }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(researchAck(d));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "write_research_doc",
  {
    title: "Replace a research doc body",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    description:
      "Replace a research doc's body / metadata; bumps version. Pass baseVersion for optimistic concurrency. findings (ingested note filenames) is valid only on user-research.",
    inputSchema: z.object({
      id: z.string(),
      body: z.string().optional(),
      title: z.string().optional(),
      baseVersion: z.number().int().nonnegative().optional(),
      dependsOn: z.array(z.string()).optional(),
      basedOn: z.record(z.string(), z.number()).optional(),
      findings: z.array(z.string()).optional(),
    }),
  },
  async (input) => {
    try {
      const d = await writeResearchDoc({ ...input, generatedBy: "agent" }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(researchAck(d));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "handoff_study_items",
  {
    title: "Hand off study build items to Builder",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Create one Builder feature per strategy build item id (S<n>), recording origin on each. Idempotent per item: already handed-off items are returned as skipped. Unknown item ids fail the whole call.",
    inputSchema: z.object({ studyId: z.string(), itemIds: z.array(z.string()).min(1) }),
  },
  async ({ studyId, itemIds }) => {
    try {
      const result = await handoffStudyItems({ studyId, itemIds }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(result);
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

// ---- Growth mode (products) ----

server.registerTool(
  "create_product",
  {
    title: "Create a growth product",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a growth product (growth/<slug>/profile.json, unaudited, plus an empty scorecard.json). repos are paths, absolute or relative to the project root; code is 2–4 capital letters, derived from the title when omitted. The name \"init\" is refused. No growth tool posts or approves anything.",
    inputSchema: z.object({
      title: z.string().min(1),
      site: z.string().min(1),
      repos: z.array(z.string()),
      code: z.string().optional(),
    }),
  },
  async (input) => {
    try {
      const p = await createProduct(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(p);
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "list_products",
  {
    title: "List growth products",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "List growth products (or one, by productId): each profile with channels[] (scorecard channel plus computed state missing|present|connected|active and recommended), dataSources[] (each source in table order with id, label, surface, tool, evidence, where — the hint or a default pointer — and state connected|connected-no-access|missing|not-needed|unknown; [] until an audit records sources), plays, docs, gaps, steps, nextStep and waiting counts, plus pendingShips[]. The seo channel counts as connected only through a connected search source. A missing data source is never a gap. No growth tool posts or approves anything.",
    inputSchema: z.object({ productId: z.string().optional() }),
  },
  async ({ productId }) => {
    try {
      return ok(await growthOverview(productId, PROJECT_DIR));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "write_growth_profile",
  {
    title: "Write a growth audit or scorecard",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description:
      "Write an audit (profile patch) and/or a scorecard refresh for a product; bumps version. A profile patch that sets areas or recommendations is an audit: it needs two or three recommendations, each with a reason, and stamps auditedAt. surfaces (present true, false or null when the audit cannot tell) and dataSources (tool is the connected server or null, access true only when one read through it saw this product, hint names where to connect) are set together, each listing every id exactly once; a data-source id in areas is refused. Core computes each source's state: connected, connected-no-access, missing, not-needed or unknown. A missing data source is never a gap. A scorecard patch keeps the previous metric values in history. Pass baseVersion (the profile's version) for optimistic concurrency. Plays, notes and digests are untouched. No growth tool posts or approves anything.",
    inputSchema: z.object({
      productId: z.string(),
      profile: z
        .object({
          title: z.string().min(1),
          site: z.string(),
          audience: z.string(),
          pitch: z.string(),
          areas: z
            .object({
              analytics: AuditAreaSchema,
              seo: AuditAreaSchema,
              channels: AuditAreaSchema,
              connected: AuditAreaSchema,
              positioning: AuditAreaSchema,
            })
            .partial(),
          recommendations: z.array(z.object({ channel: z.string().min(1), reason: z.string() })),
          competitors: z.array(z.object({ name: z.string(), url: z.string() })),
          surfaces: z.array(SurfaceSchema),
          dataSources: z.array(DataSourceEntrySchema),
        })
        .partial()
        .optional(),
      scorecard: z
        .object({
          channels: z.array(ScorecardChannelSchema),
          analytics: z.array(z.object({ tool: z.string(), connector: z.string().nullable() })),
          checkedAt: z.string().nullable(),
        })
        .partial()
        .optional(),
      baseVersion: z.number().int().nonnegative().optional(),
    }),
  },
  async (input) => {
    try {
      const result = await writeGrowthProfile(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(result);
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

// ---- Growth mode (plays) ----

/** A play as the tools return it: frontmatter, the exact body, and whether it is plain text. */
async function playPayload(p: PlayRecord) {
  return {
    ...p.frontmatter,
    body: p.body,
    plainText: isPlainTextChannel(p.frontmatter.channel),
    usual: await playUsual(p, PROJECT_DIR),
    filePath: p.filePath,
  };
}

server.registerTool(
  "create_play",
  {
    title: "Create a growth play",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a play (growth/<product>/plays/<slug>.md) for an audited product. channel is required, and hook too except on a ship-to-content card (origin kind ship). An empty body makes an idea; any text makes a draft, stored exactly as given. No input sets a status: no tool approves or posts a play.",
    inputSchema: z.object({
      productId: z.string(),
      title: z.string().min(1),
      channel: z.string().min(1),
      hook: z.string().optional(),
      format: z.string().optional(),
      body: z.string().optional(),
      origin: PlayOriginSchema.optional(),
      scheduledFor: z.string().optional(),
    }),
  },
  async (input) => {
    try {
      const p = await createPlay({ ...input, generatedBy: "agent" }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(await playPayload(p));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "read_play",
  {
    title: "Read a growth play",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Read one play by id: frontmatter (status idea|drafted|approved|published|measured, version, origin, approval, confirmation, publication, result), the exact body, and plainText (true unless the channel is seo, docs, blog, changelog or github).",
    inputSchema: z.object({ id: z.string() }),
  },
  async ({ id }) => {
    try {
      return ok(await playPayload(await readPlayById(id, PROJECT_DIR)));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "write_play",
  {
    title: "Write a growth play",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description:
      "Save a play's body, title, hook or channel; bumps version. Pass baseVersion (the version you read) for optimistic concurrency. A non-empty body moves an idea to drafted; changing an approved play returns it to drafted. A published or measured play's text cannot change. No input sets a status: no tool approves or posts a play.",
    inputSchema: z.object({
      id: z.string(),
      body: z.string().optional(),
      title: z.string().min(1).optional(),
      hook: z.string().optional(),
      channel: z.string().min(1).optional(),
      baseVersion: z.number().int().nonnegative().optional(),
    }),
  },
  async (input) => {
    try {
      const p = await writePlay({ ...input, generatedBy: "agent" }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(await playPayload(p));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "confirm_play",
  {
    title: "Confirm a play for posting",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Call only after the owner, shown the exact text, said to post this play. Needs an approved play, baseVersion equal to its current version, and a body still matching the approved text; if the text changed the play returns to drafted and the call fails. Stamps a confirmation (good for one hour) and returns the exact body: post that body, never your own copy, then call record_publish. This tool posts nothing.",
    inputSchema: z.object({ id: z.string(), baseVersion: z.number().int().nonnegative() }),
  },
  async (input) => {
    try {
      const p = await confirmPlay(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(await playPayload(p));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "record_publish",
  {
    title: "Record a play as published",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Record that a confirmed play was posted: via connector (posted through a session connector, name it in connector) or manual (the owner posted it and pasted the link). Needs a confirm_play confirmation of the current text under one hour old and the post's url. The play moves to published and its text is frozen. This tool posts nothing.",
    inputSchema: z.object({
      id: z.string(),
      via: z.enum(["connector", "manual"]),
      url: z.string().min(1),
      connector: z.string().optional(),
    }),
  },
  async (input) => {
    try {
      const p = await recordPublish(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(await playPayload(p));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "record_result",
  {
    title: "Record a play's result",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Record a published play's result after the owner confirmed it: metrics (name → number, at least one), the source of the figures (n/a (unsourced) when none), worked (the owner's mark) and an optional note. Needs a published play; it moves to measured. The next research job reads the marks.",
    inputSchema: z.object({
      id: z.string(),
      metrics: z.record(z.string(), z.number()),
      source: z.string().min(1),
      worked: z.boolean(),
      note: z.string().optional(),
    }),
  },
  async (input) => {
    try {
      const p = await recordResult(input, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(await playPayload(p));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

// ---- Growth mode (docs) ----

/** A growth doc as the tools return it: frontmatter, body and file path. */
function growthDocPayload(d: { frontmatter: object; body: string; filePath: string }) {
  return { ...d.frontmatter, body: d.body, filePath: d.filePath };
}

server.registerTool(
  "create_growth_doc",
  {
    title: "Create a growth doc",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description:
      "Create a growth doc for an audited product: kind research, competitors or ai-visibility writes growth/<product>/notes/<yyyy-mm-dd>-<kind>.md; kind digest writes digests/<yyyy-mm-dd>.md; the id is gdoc-<product-slug>-<file-stem>. Kind voice writes the product's one growth/<product>/voice.md (id voice-<product-slug>), rewritten in place when it exists. Growth docs have no status and are never approved. No growth tool posts or approves anything.",
    inputSchema: z.object({
      productId: z.string(),
      kind: GROWTH_DOC_KIND,
      title: z.string().min(1),
      body: z.string().optional(),
    }),
  },
  async (input) => {
    try {
      const d = await createGrowthDoc({ ...input, generatedBy: "agent" }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(growthDocPayload(d));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "read_growth_doc",
  {
    title: "Read a growth doc",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: "Read one growth doc by id (gdoc-<product-slug>-<file-stem>, or voice-<product-slug> for the voice file): frontmatter (kind, title, version) and body.",
    inputSchema: z.object({ id: z.string() }),
  },
  async ({ id }) => {
    try {
      return ok(growthDocPayload(await readGrowthDocById(id, PROJECT_DIR)));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "write_growth_doc",
  {
    title: "Write a growth doc",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description:
      "Update a growth doc's body or title in place; bumps version. Pass baseVersion (the version you read) for optimistic concurrency. No growth tool posts or approves anything.",
    inputSchema: z.object({
      id: z.string(),
      body: z.string().optional(),
      title: z.string().min(1).optional(),
      baseVersion: z.number().int().nonnegative().optional(),
    }),
  },
  async (input) => {
    try {
      const d = await writeGrowthDoc({ ...input, generatedBy: "agent" }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(growthDocPayload(d));
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "set_feature_product",
  {
    title: "Set a feature's growth product",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Set which growth product a feature's ship-to-content ideas go to: productId (an audited product) or null for none. When the feature has shipped, a product adds its three empty ideas (changelog, launch-post, demo-script), at most once per feature and template; null skips it. Either clears the feature's pending ship. No growth tool posts or approves anything.",
    inputSchema: z.object({ featureId: z.string(), productId: z.string().nullable() }),
  },
  async ({ featureId, productId }) => {
    try {
      const { created } = await setFeatureProduct(featureId, productId, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok({ featureId, productId, created: created.map(playPayload) });
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

server.registerTool(
  "handoff_growth_gaps",
  {
    title: "Hand off growth tracking gaps to Builder",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      "Create one draft Builder feature per picked tracking gap of a product (a profile check with result gap; its id is the check id), recording origin { productId, gapId, item, profileVersion } on each. Idempotent per product and gap: an already handed-off gap is returned as skipped with its feature. An id that is not a current gap fails the whole call. The feature then follows /specmanager-prd. No growth tool posts or approves anything.",
    inputSchema: z.object({ productId: z.string(), gapIds: z.array(z.string()).min(1) }),
  },
  async ({ productId, gapIds }) => {
    try {
      const result = await handoffGrowthGaps({ productId, gapIds }, PROJECT_DIR);
      await writeManifest(PROJECT_DIR);
      return ok(result);
    } catch (err) {
      return fail((err as Error).message);
    }
  }
);

// Refresh the CLAUDE.md managed block whenever any mutation flows through core —
// covers MCP tool calls AND board-server REST writes, since both emit the same events.
function startClaudeMdAutoSync(root: string): void {
  let pending: NodeJS.Timeout | null = null;
  const schedule = (): void => {
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      pending = null;
      syncClaudeMd(root).catch((err) => {
        // eslint-disable-next-line no-console
        console.error("specmanager: sync_claude_md failed:", (err as Error).message);
      });
    }, 150);
  };
  events.on((e) => {
    switch (e.type) {
      case "feature.created":
      case "document.created":
      case "document.updated":
      case "status.changed":
      case "stale.flagged":
      case "stale.cleared":
      case "study.created":
      case "research.created":
      case "product.created":
        schedule();
        break;
      default:
        // file.changed, task.updated, feature.shipped, design.synced — manifest
        // covers these, no CLAUDE.md row impact
        break;
    }
  });
}

// Refresh ./docs/DESIGN.md whenever a feature ships (final-phase walkthrough
// approved). Best-effort — failures log to stderr but never block.
function startDesignMdAutoSync(root: string): void {
  let pending: NodeJS.Timeout | null = null;
  const schedule = (): void => {
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      pending = null;
      syncDesignMd(root, { mode: "refresh" }).catch((err) => {
        // eslint-disable-next-line no-console
        console.error("specmanager: sync_design_md failed:", (err as Error).message);
      });
    }, 250);
  };
  events.on((e) => {
    if (e.type === "feature.shipped") schedule();
  });
}

async function main(): Promise<void> {
  // Boot the board server first so the URL is ready by the time any tool is called.
  // Failure (e.g. port in use) is non-fatal — MCP keeps working without the UI.
  try {
    board = await startBoardServer({ root: PROJECT_DIR, port: BOARD_PORT });
    if (board) {
      // eslint-disable-next-line no-console
      console.error(`specmanager: board server up at ${board.url}`);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("specmanager: board server failed to start:", (err as Error).message);
  }

  startClaudeMdAutoSync(PROJECT_DIR);
  startDesignMdAutoSync(PROJECT_DIR);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Watch stdin for EOF so we self-terminate when the parent `claude` goes away.
  // Attached AFTER server.connect so it's purely additive to the transport's
  // established `data` consumer — we don't read data or resume the stream ourselves.
  process.stdin.on("end", shutdown);
  process.stdin.on("close", shutdown);
}

let shuttingDown = false;

/** Idempotent teardown: stop the board (frees the port + removes board.pid) and exit. */
const shutdown = async (): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (board) await board.stop().catch(() => undefined);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("SIGHUP", shutdown);

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("specmanager mcp failed to start:", err);
  process.exit(1);
});
