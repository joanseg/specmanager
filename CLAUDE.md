<!-- specmanager:start -->
## Project lifecycle (managed by SpecManager — do not edit by hand)

Specs live in `.claude/specs/features/`. Read the approved doc for a feature's stage before implementing it.

| Feature | Current stage | Notes |
|---------|---------------|-------|
| Redesign | PRD (approved) | — |
| Dummy feature | PRD | — |
| Post-phase design conformance check | PRD (draft) | — |
| Markdown viewer | PRD (approved) | — |
| Reinstall refactor | PRD (approved) | — |
| Interview command | PRD (approved) | — |
| Antigravity plugin | PRD (approved) | — |
| Share docs on public URL | PRD (approved) | — |
| Cursor plugin | PRD (approved) | — |
| Codex plugin | PRD (approved) | — |
| User adoption acceleration | PRD (draft) | — |
| Token usage optimisation | PRD (approved) | — |
| Viral loop feature | PRD (approved) | — |
| Feature demo recording | PRD | — |
| Spec-stage tier dispatch | PRD (approved) | — |
| GitHub spec sync (issues/PRs) | PRD | — |
| Security review stage | PRD (approved) | — |
| Multi-repo nested docs (CLAUDE.md / DESIGN.md) | PRD (approved) | — |
| Multi-session boards (auto-port) | PRD (approved) | — |
| Website agent readiness | PRD | — |
| Landing page redesign (ethskills style) | PRD (approved) | — |
| Marketing phase | PRD (approved) | Plan ⚠️ stale |
| Fly.io deployment | PRD (approved) | — |
| SpecManager simplification cleanup | PRD (approved) | — |
| Company-brain grounding | PRD | — |
| Cowork support | PRD (draft) | — |
| Loop command (/specmanager-loop) | PRD (approved) | — |
| Agent prompt simplification (Opus 5.5) | PRD (approved) | — |

_12 features shipped — full history on the board._

### Git strategy

_From Init onboarding: plugins & repos — phase onboarding walkthrough (wt-init-onboarding-plugins-repos-027)._

- **Proposed (build step 6a):** base `feat/agent-prompt-simplification`, because `main` is under directory review and 1.2.0 lives on the stack. New branch `feat/init-onboarding-plugins-repos`. Spec docs went first as a spec-only commit (`7d16c45`), then one commit per task, staging only that task's files. Message style: `Init onboarding: <summary> (task-0NN, plan 1.N)` plus the `Co-Authored-By` trailer. Never push. Leave unrelated uncommitted work untouched (marketing-phase, cowork-support, `manifest.json`, the owner's `CLAUDE.md` hunks, the planner-rewrite walkthrough, `docs/install-from-branch.md`).
- **User change:** none. The owner accepted it unchanged.
- **Result:** 11 task commits, `8e6c938..1a1ab24` plus `305fcfb` (task-011, same strategy and message style), one per task, none pushed. task-010 staged only its own `CLAUDE.md` hunk, through `git hash-object` / `update-index --cacheinfo`, so the owner's managed-block hunks stayed uncommitted.

**Rules:** don't start a feature's tasks until its Plan is approved; treat ⚠️ stale docs as needing reconciliation.

**Commands:**
`/specmanager-prd` · `/specmanager-architecture` · `/specmanager-design` (optional) · `/specmanager-plan` · `/specmanager-build` · `/specmanager-walkthrough` · `/specmanager-board` · `/specmanager-interview` (optional, pre-PRD) · `/specmanager-loop` (auto-approves, stops before Build)

_Last synced: 2026-10-21T11:12:21.135Z_
<!-- specmanager:end -->

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

This repo **is** the SpecManager plugin (implemented, not a spec): a Claude Code **plugin** that turns a project's lifecycle (PRD → Architecture → optional Design → Plan + tasks → Build → Walkthroughs) into a localhost kanban board backed by plain markdown in the *target* project's repo. Single-user, fully local, bound to `127.0.0.1`, no auth. Claude drafts each stage from the previous approved one plus the codebase; the human edits and approves in the board; git tracks every artifact.

The repo dogfoods itself: its own features live under `.claude/specs/features/` and are driven with the same `/specmanager:specmanager-*` commands.

## Layout

- **`.claude-plugin/marketplace.json`** — marketplace manifest, at the repo root.
- **`plugins/specmanager/`** — the plugin itself:
  - `.claude-plugin/plugin.json` — manifest: `version`, and the `board_port` user config (default 4317, a *preferred* port — the board falls forward to the next free one, so concurrent sessions each get a board). `icon.svg` beside it is the directory listing's icon.
  - `package.json` + `package-lock.json` — **runtime** dependencies only (no `scripts`, no `devDependencies`). Claude Code installs them natively at plugin install; `server/dist` resolves them by normal Node lookup.
  - `README.md` — the README the Anthropic directory lists: what the plugin does on the user's machine, requirements, troubleshooting.
  - `.mcp.json` — runs `node ${CLAUDE_PLUGIN_ROOT}/server/dist/mcp.js` with one env entry, `SPECMANAGER_BOARD_PORT=${user_config.board_port}`. The project root comes from `CLAUDE_PROJECT_DIR`, which Claude Code exports.
  - `commands/*.md` — the slash commands (orchestration prompts). `specmanager-interview.md` does not delegate: a multi-turn conversation can't live in a single-shot subagent, so it runs in the main session. `specmanager-init.md` also runs in the main session: after `specmanager_init` it offers the missing recommended plugins (superpowers, frontend-design, context7, playwright) and installs only the ones the user picks via the `claude` CLI, then, when no paths were passed, lists `knownRepos` and asks for more repos. `specmanager-loop.md` also runs in the main session: it orchestrates the stage subagents and auto-approves each doc, while refinement, the cross-doc review and the end questions stay in the main session. `specmanager-research.md` also runs in the main session: it dispatches the `researcher` subagent per research step (brief, market as three section jobs in parallel then one merge, docs, plan, marketing, findings, strategy, handoff; `concepts` is an alias for docs) and saves pasted interview notes already masked. `specmanager-research-loop.md` also runs in the main session: it asks everything up front (including which Docs), drives the `researcher` agent through brief → market → docs → plan → marketing, runs one cross-doc review and the end questions, approves nothing, and stops before findings. `specmanager-growth.md` also runs in the main session: Growth mode, one step per run (`init`, `research`, `plays`, `draft`, `ship`, `publish`, `measure`, `voice`, `fanout`, `launch`, `watch`, `gaps`, `visibility`, `digest`). `init` asks a product's name, repos and site, calls `create_product`, and dispatches one `marketer` `audit` job; every other step but `publish` and `gaps` dispatches one `marketer` job. The owner questions and the `confirm_play`, `record_publish`, `record_result` and `handoff_growth_gaps` calls stay in the main session; no agent posts. `specmanager-growth-loop.md` also runs in the main session: it asks everything up front, drives `marketer` through research → plays → draft, runs one review of the drafts, approves nothing, and stops at drafts.
  - `agents/*.md` — the subagents: prd-writer, architect, designer, planner, builder, walkthrough-writer, `reviewer` (read-only spec-compliance review after a phase builds), `researcher` (researcher-mode study docs, one step per dispatch), and `marketer` (Growth mode, one job per dispatch; never posts). The builder alone has an explicit `tools:` allowlist; it must include `Skill`, or its Superpowers / `frontend-design` hand-offs silently never fire (probe evidence in `docs/verification/prompt-simplification-ledger.md`).
  - `hooks/hooks.json` — one hook: `SubagentStop` with matcher `^specmanager:builder$` runs `hooks/stop-gate.sh` (see Build leverage primitives). There is no `Stop` hook, so the main chat is never gated.
  - `server/` — `@specmanager/server`, TypeScript, ships compiled `dist/` without source maps. Its `package.json` holds scripts and dev dependencies only.
  - `ui/` — `@specmanager/ui`, written against the React API but built on **Preact** (`vite.config.ts` aliases `react`/`react-dom` to Preact's readable source, because React 18 ships only a minified production build that the directory's security scan cannot read) + Vite; ships compiled `dist/`, built unminified with one chunk per npm package so every non-font file stays under 256 KiB. `vite.config.ts` also strips comments from the chunks: the directory validator reads doc-link URLs next to env-like words as credential use.
- **`docs/`** — `DESIGN.md` is the managed design-system spec; `directory-submission.md` is the owner's checklist for submitting and releasing to the Anthropic plugin directory; `temp/original-specs/` holds historical snapshots (don't edit); `verification/` holds evidence files, including `dogfood-harness.sh <label> <sha> <scratch-dir>`, which runs `/specmanager-loop` + one build headless against a plugin worktree to compare prompt changes before/after.
- **`docs/agent-snippets/`** — canonical text for prompt fragments used by **more than one** agent. There is no preprocessor: each fragment is copy-pasted into its carriers, and the snippet file names them. **Change the fragment here and update every carrier in the same commit** — a diverged copy is a real defect, and `selftest-prompts` fails on it. Readable-docs snippets: `readable-doc.md` (prd-writer, architect, planner, walkthrough-writer, researcher, marketer) and `design-pass.md` (designer, and the researcher's Docs job).

## Architecture (the big picture)

Two server entry points share **one `core/` module** (`server/src/core/`, re-exported from `core/index.ts`). Every mutation — agent or human — flows through `core`, so validation, state transitions and events are identical; do not duplicate that logic in either entry point.

- **`server/src/mcp.ts`** — the MCP stdio server (Claude's interface). Registers all the tools (`specmanager_init`, `list/create_feature`, `*_document`, `set_status`, `check_gate`, `list_stale`, `*_task`, `list_phases`, `get_next_phase`, `get_phase_completion`, `get_spec_slice`, `sync_claude_md`, `sync_design_md`, `open_board`, and the research tools `create_study`, `list_studies`, `read_research_doc`, `create_research_doc`, `write_research_doc`, `handoff_study_items`, …). **It also boots the board server in-process** (`startBoardServer`), so one `claude` session brings up everything. Its `startClaudeMdAutoSync` / `startDesignMdAutoSync` listeners refresh the managed CLAUDE.md block on doc/status events and `docs/DESIGN.md` on `feature.shipped`.
- **`server/src/board-server.ts`** — Fastify + `ws` + `chokidar`. Serves `ui/dist`, exposes the REST API the UI calls, pushes live updates over websockets, and watches `.claude/specs/**`. Its REST writes emit the same `core` events as the MCP tools, so the two views never drift.
  - **Auto-port bind:** `bindWithFallback` tries the preferred port → sequential scan (`N=20`) → ephemeral `{port:0}`, and surfaces the *actual* bound port on `BoardServer.url`/`.port` and through `board_url`/`open_board` (which return `available:false`/null rather than a made-up URL when the board is down).
  - **Per-project pidfiles** (`core/pidfile.ts`: `board-<sha1(root).slice(0,8)>.pid`): starting a board SIGTERMs the pid recorded for the *same* project, never a peer project's. Sessions in different projects run concurrent boards; same-project sessions share one pidfile, so the newer takes over. When booting a test board against this repo, point `CLAUDE_PLUGIN_DATA` at a scratch directory or it will reap the session's own board.
- **`server/src/core/repos.ts`** — **multi-repo nested docs.** `specmanager_init` accepts optional `repoPaths: string[]`; the caller-supplied sibling paths *are* the read grant. `declareRepos` validates each (must exist and be a directory; missing `.git` is a warning), reads *only* that sibling's `CLAUDE.md`/`DESIGN.md` (no tree walk), and seeds a mirror at `repos/<name>/{CLAUDE.md,DESIGN.md,.specmanager-repo.json}` under the meta root (write-if-absent, so re-runs never clobber annotated mirrors; a placeholder `DESIGN.md` when the repo has no UI). `renderBlock` (`core/claude-md.ts`) adds a links-only "Declared repos" subsection inside the markers. **Read may leave the meta root; write structurally cannot** — every write goes through `assertInsideRoot`, and the sidecar's `sourcePath` is stored relative to the meta root's parent. The `repos/` tree is authoritative (nothing in `manifest.json`). Self-test: `selftest-repos`.
- **`server/src/core/research.ts`** — **researcher mode.** Studies live under `.claude/specs/research/<slug>/` (`study.json`, one doc per kind except `doc`, `notes/`), outside `features/`, so they never touch feature gates; the managed block only links them (**Research studies:**). Step gates and the "outdated" flags (a doc behind its upstream sources) are computed in core (`researchSteps`, `outdatedUpstreams`); `create_research_doc` and `handoff_study_items` enforce them. Handoff creates features from the strategy doc's build list and records the source in `feature.json#origin`. Interview notes are tracked in git and masked (participant codes, `[redacted]`) before the findings step ingests them. The `brief` kind (`brief.md`) is always open and feeds every later step. The `doc` kind allows many per study (`docs/<slug>.html`), each with a `docType` (a preset such as `wireframes` or `investor-deck`, or a custom type); a legacy `concepts.html` is read as a wireframes doc, ids kept. Self-test: `selftest-research`.
- **`server/src/core/growth.ts`** + **`core/plays.ts`** — **Growth mode.** One folder per product under `.claude/specs/growth/<product>/` (`profile.json`, `scorecard.json`, `plays/`, `notes/`, `digests/`, `voice.md`), outside `features/`; the managed block only links them (**Growth products:**). `channelState` computes each channel's state in core: missing, present, connected or active (a dated post within 30 days). The profile also holds `surfaces` (true, false or null) and `dataSources`, one row per id of the fixed 17-row `DATA_SOURCES` list in `core/types.ts`; `dataSourceStates` gives each source one of five states (connected, connected-no-access, missing, not-needed, unknown), and the `seo` channel is connected only when a search source (`SEARCH_SOURCE_IDS`: Search Console, Bing Webmaster, keywords) is `connected` — an analytics tool or a no-access search source leaves it present, so a re-audit after upgrading can drop a site's SEO tile from connected to present. The audit probes each connected source once with a read tool and sets `access` from the answer; init names missing sources and where to connect them and never asks for a credential. A data-source id is never an `areas` check and never a gap (`productGaps` skips them). A play moves idea → drafted → approved → published → measured: the board can only approve or send back to draft (`setPlayApproval`, with a body hash), and only `confirmPlay` then `recordPublish` (MCP tools, no route) reach Published. Approving a feature's last walkthrough calls `shipToContent` from `setStatus` (three ideas, or a `growth/pending.json` entry); `handoffGrowthGaps` turns tracking gaps into draft features with a growth `origin`. No tool sets `approved` and no code posts. Self-test: `selftest-growth`; the board's states are seeded by `npm run growth-fixture` (127.0.0.1:4398).

Load-bearing invariants (don't drift):

- **Gate enforcement lives in `core`, not in prompts** (`checkGate`). The model cannot bypass a closed gate by being told to.
- **Staleness is computed in `core`** by walking the `dependsOn` graph on any `approved→draft` transition (`propagateStale`, `core/status.ts`) — a non-blocking badge cleared on reconciliation. A write to an already-`approved` doc only bumps `version`; it does **not** cascade staleness.
- **Frontmatter is authoritative; `manifest.json` is a rebuildable cache.** Deleting the manifest must not lose data.
- **The plugin writes into the *project's* `CLAUDE.md`**, never its own. The managed region is strictly between `<!-- specmanager:start -->` / `<!-- specmanager:end -->`; the marker-merge in `core/claude-md.ts` is **line-anchored**, so `/init` content outside the markers and the managed block never clobber each other. `docs/DESIGN.md` works the same way with `<!-- specmanager:design:start/end -->`.
- **Resolve the project root from the env** (`SPECMANAGER_PROJECT_DIR` ?? `CLAUDE_PROJECT_DIR` ?? cwd), never assume cwd.
- **Optimistic concurrency on AI writes:** every `write_document` carries the base `version` it read; a mismatch is rejected so manual edits aren't clobbered.

### Lifecycle gate quirks worth memorising

- **The interview is optional and pre-PRD.** Nothing gates on it and it gates nothing. It is stored as a `kind: "interview"` doc in the prd stage (`interview.md`, `dependsOn: []`, status frozen at `draft`); `checkGate`, `currentStageLabel` and the UI's `findDoc` all exclude that kind, so it can never open a gate, shadow the PRD's stage label, or become the PRD column's primary card. Re-interviews update the doc in place.
- **Only `/specmanager-loop` approves docs.** Every agent and stage command keeps "Don't approve" (`selftest-prompts` INV-25); the loop calls `set_status` in the main session after each gate opens, and never builds (INV-42 forbids builder dispatch in its file).
- PRD / Architecture / Plan gate on the *previous stage being `approved`*; Plan also requires an approved Design doc *if one exists*.
- **Plan emits `plan.md` and the task records (`tasks.json` + rollup) in one step**; there is no separate "tasks" stage. Plans are organised into **phases**; tasks carry a Fibonacci `complexity`, and anything over 3 must be split.
- **Task records have no notes field**, and a task cannot move to `done` without at least one commit or file artifact — a verification-only task needs a results file to point at.
- **Build has no document** — it is execution, complete when every task is `done`. `/specmanager:specmanager-build` builds one phase and stops at its boundary.
- **Walkthroughs gate on tasks `done`, not on an approved doc.** Approving the `phase: "final"` walkthrough fires `feature.shipped`, which refreshes `docs/DESIGN.md`. **Single-phase features never have a `final` walkthrough**: the per-phase one is terminal and ships the feature (`isFeatureShipped`, `core/shipped.ts`).

### Build leverage primitives

- **Per-task tier dispatch** (`core/tiers.ts`) — a task's `complexity` maps to a tier and a Claude model *alias*: 1 → cheap → `sonnet`, 2 → standard → `sonnet`, 3 (and >3 / null) → strong → `opus`. `cheap` is `sonnet`, not `haiku`, because Haiku 4.5's 200K context is a correctness cliff on a large repo. The three-tier ladder is kept so the reviewer-fail escalation has somewhere to go. The build command passes the alias as the builder `Task`'s `model`; it routes on **aliases, never dated model ids**, and an unknown alias means omit `model:` (inherit the session default), never error.
- **Deterministic spec slicing** (`core/spec-slice.ts`, `get_spec_slice`) — the reviewer's slice (phase plan section + task records + the Architecture sections named in `meta.architectureRefs`) is a pure function. Anchors resolve by leading id-token (`R6`, `Q1`) or kebab-slug (single hyphens: `failure-edge-cases`), sliced to the next heading of level ≤ their own. **An unresolved anchor is loud**: it lands in `unresolvedRefs` instead of silently thinning the slice. Name-matching fallback fires only when refs are absent or all unresolved, flagged by `fallbackUsed`. `matchPhaseHeading` lives here and is imported by `core/active-card.ts`, so there is one phase-heading parser.
- **Stop-gate hook** (`hooks/stop-gate.sh`, pure bash, no model calls) — gates each builder, not the chat. On a builder's `SubagentStop` it reads the prompt's `Dispatch:` line (`core/dispatch.ts`, from the first user record of `agent_transcript_path`) and exits 2 (keep working) while a dispatched task is open; once none is, it runs the phase's test command only if no task in the phase is still open. A builder whose final reply or `SubagentHandback` starts `NEEDS_HUMAN:` passes. Retries count per dispatch in `.claude/specs/.cache/stop-gate/<slug>__<phase>__<dispatchKey>`; the third failure blocks **one** task (`set-phase-blocked.js <featureId> <phase> <taskId> <reason>`), leaves every other task's status alone and lets the builder return. Resolution is **marker-first**: `core/active-build.ts` writes `.claude/specs/.cache/active-build.json` (`set_active_build` / `clear_active_build`, called by the build command; `set_active_build` also resets the phase's counters), and `resolveActiveCard` returns `null` without a marker or `Dispatch:` line, so the gate is a no-op outside an in-flight build. The marker is **session-scoped** (`CLAUDE_CODE_SESSION_ID` against the hook's stdin `session_id`): another session's builder neither nags nor spends the retry budget.
- **Phase meta** (`core/phases.ts`) — each phase in `tasks.json` meta carries `kind` (`build` | `spike` | `placeholder`) and `prerequisites` (human-setup descriptions + `grantVia`, never secret values). `rollupPhases` lists meta-only `placeholder` phases as `empty`, so a spike + placeholder plan is not single-phase. Spike findings live in the spike's walkthrough; `/specmanager-plan` fill mode then fills the placeholder (the plan goes back to `draft`).
- **Human prerequisites** — the build command asks a phase's prerequisites up front (start now / ask when needed); a builder that returns `NEEDS_HUMAN: <item>` is paused, not failed: the command asks the user and re-dispatches the task without spending a retry.
- **Reviewer** (`agents/reviewer.md`) — read-only via a `disallowedTools` denylist (Write, Edit, NotebookEdit, Agent, SpecManager MCP tools; verified headlessly in `docs/verification/reviewer-disallowedtools.md`), so it inherits browser/device tools for UI checks. Given the spec slice and the phase diff, returns a pass/fail verdict. Never writes.
- **Walkthroughs** open with a stakeholder test guide and end with Lessons learned (from the build log, commits and `meta.blocked` notes).
- **Git strategy** — build step 6a reads the repo's git pattern (the managed block's `### Git strategy`, recent walkthroughs, `git log`/branches), proposes base/branch/commit granularity/message style/push policy, and lets the user change it before anything is created or committed; builders get a `Git strategy:` block and never switch branches or push. The walkthrough's `## Lessons learned` opens with `### Git strategy`, and `renderBlock` (`core/claude-md.ts`) mirrors the newest one into the managed CLAUDE.md block (sliced with the `core/spec-slice.ts` heading indexer, so the next heading ends it).
- **Resilient post-phase finalize** (`core/phase-completion.ts`, `get_phase_completion`) — after the builder loop returns *or errors*, the build command calls it (`{ complete, hasWalkthrough, needsWalkthrough, isSinglePhase }`) and runs the walkthrough + doc-sync whenever the phase's tasks are all `done`, so a builder that 529s after its work landed still finalizes. Per-task dispatch is the default (`--bulk` opts into one whole-phase Task); a builder Task retries at most twice on transient `529`/Overloaded.

## Build / test commands

The plugin ships compiled `server/dist` and `ui/dist`, so end users install with no build step. **Rebuild before committing source changes** — the committed `dist/` is what ships.

```bash
# Runtime deps (installed natively for end users; an in-place checkout needs them by hand)
cd plugins/specmanager && npm ci

# Server (@specmanager/server)
cd server && npm ci
npm run build              # tsc → dist/
npm run selftest-directory # one self-test by name (equivalently: node dist/selftest-directory.js)

# UI (@specmanager/ui)
cd ../ui && npm ci
npm run dev                # vite dev server
npm run build              # tsc + vite build → ui/dist (served by the board server)
```

Self-tests are hand-rolled scripts in `server/dist/`, not a test runner; run one by name with `npm run <name>` from `server/`. There are 19, plus `smoke-mcp`:

- `selftest-directory` — Anthropic directory conformance of the shipped plugin folder (the pre-release check).
- `selftest` (core flow against a tmp dir), `selftest-board` (REST + WS + file watcher), `selftest-phases`, `selftest-build` (per-phase gates + walkthrough storage), `selftest-tiers`, `selftest-stopgate`, `selftest-roundtrip`, `selftest-pidfile`, `selftest-shutdown`, `selftest-autoport`, `selftest-repos`, `selftest-specslice`, `selftest-research` (studies, gates, outdated flags, handoff), `selftest-evidence`, `selftest-lessons`, `selftest-growth` (products, the audit rules, the four channel states, the five data-source states and the search-source rule for `seo`).
- `selftest-capture` — the reviewer's capture helper (`server/dist/capture.js`): pure cases (list, secrets, flags, sheets, report, import isolation, the README disclosure bullet) always run; the browser cases need Google Chrome or Chromium and print `SKIP (no Chrome)` without one. Gates and releases run it as `SPECMANAGER_REQUIRE_CHROME=1 npm run selftest-capture`, so a missing Chrome fails instead of skipping. It reads `README.md` two levels above `dist/`, so a scratch build must mirror that layout.
- `selftest-prompts` — prompt-invariant regression net over `agents/` + `commands/`, including snippet parity (456 invariants; the data-source rows are INV-131–134, and INV-134 imports `DATA_SOURCES` so every id must appear in `marketer.md`). Most entries pin exact min/max counts, so an edit can fail it by adding a line, not only by removing one: `commands/specmanager-build.md` is already at INV-4's max for `--bulk` lines and INV-2's max for `clear_active_build` lines.
- `smoke-mcp` — MCP wire protocol + tools registered.

`selftest-shutdown` and `selftest-autoport` allow 3 seconds for the MCP handshake and can time out on a heavily loaded machine; re-run before treating that as a regression.

To reinstall after rebuilding: `/plugin marketplace update specmanager` → `/plugin install specmanager@specmanager` → `/reload-plugins`, then reconnect via `/mcp` (a full Claude restart is the reliable fix if reconnect fails — see README Troubleshooting).

## Releasing

A **release** is any push to `main` that changes files under `plugins/specmanager/`. The Anthropic directory scans every commit on `main`, and marketplace users get an update only when `version` changes. Docs-only and spec-only pushes are not releases. `docs/directory-submission.md` (sections 2 and 3) has the detail and wins if this summary drifts from it.

**Before pushing a release, do all four yourself, in order, and stop at the first failure:**

1. **Bump `version`** in `plugins/specmanager/.claude-plugin/plugin.json` (semver: patch for fixes, minor for features).
2. **Rebuild** — `npm ci` at the plugin root, then `npm ci && npm run build` in `server/` and in `ui/`. Commit any change under either `dist/`.
3. **`npm run selftest-directory`** in `server/` — must end with `All directory-conformance assertions passed.` A `FAIL:` line names the file or field to fix. Then **`SPECMANAGER_REQUIRE_CHROME=1 npm run selftest-capture`** — must end with `All capture assertions passed.`
4. **`claude plugin validate plugins/specmanager`** from the repo root — must print `✔ Validation passed` with no warning.

**A surface test is also required when the release changes packaging** — anything in `plugin.json` beyond the `version` bump, `.mcp.json`, `hooks/`, the plugin-root `package.json` / `package-lock.json`, `ui/vite.config.ts` or `server/tsconfig.json`. Run it yourself, headless, in an empty scratch project outside the repo: `claude --plugin-dir <repo>/plugins/specmanager -p "<call specmanager_init, create_feature and board_url, then curl the board>" --output-format stream-json --verbose`. When launching it from inside a Claude Code session, run the child under `env -i HOME=$HOME PATH=$PATH USER=$USER LOGNAME=$LOGNAME …` (an inherited `ANTHROPIC_API_KEY` overrides the CLI login; on macOS the login lives in the Keychain, which needs `USER`/`LOGNAME` and is tied to the config dir, so a scratch `CLAUDE_CONFIG_DIR` is not logged in — see `docs/verification/init-onboarding-surface.md`) and pass `--settings '{"enabledPlugins":{"specmanager@specmanager":false}}'` so only the checkout's plugin loads. It passes when the init event shows the `specmanager` MCP server `connected`, the tools succeed, the scratch project gains `.claude/specs/`, and the board answers 200. If the release touched `ui/`, also ask the owner to open and save a document in the board.

**Cowork is not supported** (tested 2026-09-30; findings in `docs/directory-submission.md` section 3b): the desktop app drops an MCP server whose config references `${user_config.*}`, does not install Node dependencies, and starts the server once per app with no `CLAUDE_PROJECT_DIR` and cwd `/`. Do not claim Cowork support in the plugin README until a feature addresses all three.

**After every release lands on `main`**, remind the owner of the marketplace check: `claude plugin marketplace update specmanager`, then `claude plugin update specmanager@specmanager`, and the server connects with no manual `npm` step.

If a surface test fails, do not add an install hook or any other workaround to make it pass; that reintroduces findings the directory blocks. Report it and let the owner decide.

## Conventions

- **Latest APIs** — current versions of `@modelcontextprotocol/sdk`, Preact (React API via `preact/compat`, `@types/react` for type-checking), Vite, Fastify, `chokidar`, `gray-matter`, `zod`. Server and UI are both `"type": "module"`, Node 20+.
- **Editors:** the UI edits markdown docs with Milkdown; HTML design briefs are not edited in the board — they render verbatim in a sandboxed `<iframe>`. `ui/package.json` still lists CodeMirror packages, but nothing in `ui/src` imports them.
- **Runtime deps are installed natively** — declare a runtime dependency in `plugins/specmanager/package.json` and regenerate its lockfile (`npm install --package-lock-only --ignore-scripts`), never in `server/package.json`. There is no install hook; `${CLAUDE_PLUGIN_DATA}` holds only the board pidfile.
- **No model or API calls from the plugin** — the server and board talk only to the local filesystem and `127.0.0.1`. The plugin README and the directory's data-handling answers state this, so a feature that changes it must update both in the same release.
