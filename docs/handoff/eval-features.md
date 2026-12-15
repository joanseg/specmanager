# Handoff: four eval-related features to run through `/specmanager-loop`

This brief carries the context from a research session (2026-12-15) so a new
session can run the spec loop without re-deriving it. Nothing was created in
`.claude/specs/` by that session.

## How to use this file

Run each command below in a session where the SpecManager plugin is installed.
The loop pastes its argument unchanged into every stage agent's prompt, so the
path to this file reaches the PRD, Architecture, Design and Plan agents.

Order: 1, 2 and 4 in any order. Run 3 after feature 1's Architecture is
approved, because it builds on it.

```
/specmanager:specmanager-loop Session record per feature: link each Claude Code session to the feature it worked on, and at session end write a small signals file. Read docs/handoff/eval-features.md (sections "Shared context" and "Feature 1") before drafting.
```

```
/specmanager:specmanager-loop Release eval suite: maintainer-only tooling that scores prompt and model changes before a release. Read docs/handoff/eval-features.md (sections "Shared context" and "Feature 2") before drafting.
```

```
/specmanager:specmanager-loop Lessons from session records: write lessons from the session signals file and deliver them to every drafting agent. Read docs/handoff/eval-features.md (sections "Shared context" and "Feature 3") before drafting.
```

```
/specmanager:specmanager-loop Polish suggestion categories: a fixed category on each polish suggestion, counted per project. Read docs/handoff/eval-features.md (sections "Shared context" and "Feature 4") before drafting.
```

When the loop asks its refinement questions, the owner's answers so far are in
each feature's "Owner's answers" list. Where it says "decide for me", pick
"skip / decide for me" and let the agents record assumptions.

## Shared context

### Why these four

The goal is to improve SpecManager with evidence instead of impressions, in two
loops that already exist in the lessons feature:

- **Per user (local, automatic):** `### Project lessons` in walkthroughs,
  served to the planner and builder by `get_lessons`.
- **For the tool (upstream, opt-in):** `### SpecManager lessons`, scrubbed and
  offered as a GitHub issue by `upstream_lessons` (build step 8.3b).

The four features add measured signals to both loops.

### Facts verified in the repo (at commit `a26dba1`)

- SpecManager stores **no chat history**. It keeps distilled output only: the
  interview summary (`prd/interview.md`), the docs, `polish.json`, and lessons
  in walkthroughs.
- The **build log is session state only** (`commands/specmanager-build.md`
  step 6d). It is lost on a new session or a context compaction before the
  walkthrough is written.
- The only code that reads a transcript is the stop-gate
  (`server/src/core/dispatch.ts`: `readDispatchPrompt`, `readHandbackMessage`,
  given `agent_transcript_path` by the `SubagentStop` hook).
- The session id (`CLAUDE_CODE_SESSION_ID`) is stored only in the temporary
  active-build marker (`core/active-build.ts`). Nothing links a session to a
  feature.
- Claude Code transcripts are JSONL under `~/.claude/projects/<project>/`, one
  file per session, with a `subagents/` folder beside it. Records carry user
  and assistant messages, token usage, tool errors, permission decisions,
  timestamps and `gitBranch`.
- **Polish** (build step 7c): the read-only `polisher` returns at most 8 ranked
  suggestions; `record_polish` saves offered suggestions, the owner's picks and
  timestamps to `features/<slug>/polish.json` (tracked). This repo has no
  `polish.json` yet, so there is no baseline.
- **Evidence screenshots are untracked.** The plugin adds
  `features/*/walkthroughs/evidence/` to `.claude/specs/.gitignore`
  (`EVIDENCE_IGNORE_LINE`, `core/features.ts`). Past polish rounds can be
  replayed only on the machine that captured them.
- The MCP server registers 40 tools; the full catalogue is about 8,000 tokens
  (estimated from character count).
- Agents: prd-writer, architect, designer, planner, builder,
  walkthrough-writer, reviewer, polisher, researcher. The builder has a tool
  allowlist; the reviewer and polisher are denied every SpecManager MCP tool.
- Existing verification tooling: `selftest-prompts` checks prompt wording, not
  behaviour; `docs/verification/dogfood-harness.sh` runs one fixed intent
  (`hello --version`) through loop + one build with no scoring. It already
  writes `loop.jsonl`, `build.jsonl` and `tool-calls.txt`.

### Not verified (check during Architecture)

- Claude Code deletes old transcripts after about 30 days by default
  (`cleanupPeriodDays`).
- `SessionEnd` and `PreCompact` hooks receive `transcript_path` on stdin.
- Whether compaction leaves earlier records in the JSONL file.

### Constraints that apply to all four

- **No model or API calls from the plugin.** Deterministic extraction can live
  in `core`; anything needing a model runs as an agent in the session, or as
  dev tooling outside the shipped plugin.
- **Privacy.** Transcripts hold code, pasted secrets and prerequisite answers.
  Raw transcript text is never committed. Content signals (corrections, polish
  picks, screenshots) never leave the machine. Only tool-machinery signals go
  upstream, through the existing preview-and-confirm step and `leaks` check.
- **Disclosure.** A feature that reads outside the project root, or changes
  what the upstream issue contains, must update the plugin README and the
  directory's data-handling answers in the same release.
- **Packaging.** A new hook, or any change to `hooks/`, `.mcp.json` or
  `plugin.json` beyond `version`, requires the headless surface test (see
  "Releasing" in `CLAUDE.md`). No install hook.
- **Prompts are pinned.** `selftest-prompts` holds exact min/max counts for
  many lines in `agents/` and `commands/`; shared fragments live in
  `docs/agent-snippets/` and every carrier must change in the same commit.
- **Gates and validation stay in `core`**, never in prompts.

### Decided against (do not re-propose)

- **Code mode in place of MCP.** The saving is at most the 8,000-token
  catalogue, and it would lose the read-only agent guarantees and the portable
  interface the Cursor, Codex and Antigravity plugins rely on.
- **A remote or hosted MCP server.** It contradicts the local,
  repo-as-source-of-truth design. Stakeholder access is covered by the
  already-approved "Share docs on public URL" feature.

## Feature 1: Session record per feature

**Problem.** The richest record of how a feature went (corrections, rejected
defaults, retries) lives only in Claude Code's transcripts, which expire and
cannot be traced to a feature.

**Scope proposed.**
- **Link:** the MCP server stamps the session id onto a per-feature ledger at
  every mutation.
- **Distil:** a deterministic `core` parser writes a signals record per
  session: user corrections and interruptions, denied tool calls,
  `AskUserQuestion` outcomes (recommended option taken or not), tool errors,
  closed-gate refusals, re-dispatches, stop-gate blocks, `NEEDS_HUMAN` pauses,
  token cost per stage, plugin version and model per stage.
- **Keep:** two tiers. The distilled record is tracked in git. Raw transcripts
  (session file plus `subagents/`) are copied to a local untracked folder only
  if the user opts in; the copy overwrites by session id because sessions can
  be resumed.
- No board UI.

**Owner's answers.** Raw-copy tier in or out of the first version: decide for
me. Recommended: distilled record only first; raw copy as a later, opt-in step.

**Not UI-facing.**

## Feature 2: Release eval suite

**Problem.** Prompt and model changes are checked by wording tests and one
unscored dogfood case, so a change that makes agents worse can ship.

**Scope proposed.**
- **Reviewer accuracy test:** feed the reviewer diffs with planted spec
  violations and clean diffs; score catch rate and false-fail rate. First,
  because the reviewer is the workflow's own grader.
- **End-to-end suite:** extend `docs/verification/dogfood-harness.sh` to about
  5 fixed intents on seed repos, each with a hidden acceptance test the agents
  never see, and a score table.
- **Deterministic graders:** every task at complexity 3 or below; every
  `architectureRefs` anchor resolves (`unresolvedRefs` empty, `fallbackUsed`
  false); cited file paths exist; phase test command passes; reviewer
  first-pass rate; stop-gate retries; tokens, tool calls and wall time.
- **Use:** a before/after run for every change to `agents/` or `commands/`,
  about three runs per comparison for variance.
- Lives under `docs/verification/`; never shipped in the plugin.
- Polisher replay needs its own fixture screenshots (evidence is untracked).

**Owner's answers.** Coverage: reviewer test plus 5 end-to-end cases.

**Later, not in the first version:** tier-dispatch comparison (same tasks on
`sonnet` and `opus`), model-graded doc-quality rubrics.

**Not UI-facing.**

## Feature 3: Lessons from session records

**Depends on feature 1.**

**Problem.** Lessons are written from session memory, reach only two agents,
and nothing checks whether they work.

**Scope proposed.**
- **Source:** the walkthrough-writer writes lessons from feature 1's signals
  record instead of the session-only build log.
- **Reach:** deliver lessons to the prd-writer, architect and designer as well
  as the planner and builder. Today `get_lessons` matches by file path, so a
  correction to a PRD or a design has no way back; this needs a stage scope.
- **Later options:** fixed counters in the opt-in upstream issue (for example
  "stop-gate hit its cap in 3 of 12 phases, plugin 1.10.0"), and tracking
  whether a cited lesson stopped the problem recurring so dead ones are pruned.

**Owner's answers.** First-version scope: decide for me. Recommended: source
and reach only; counters change the upstream disclosure and can follow.

**Not UI-facing.**

## Feature 4: Polish suggestion categories

**Problem.** `polish.json` records what was offered and picked, but a
suggestion is free text, so "what keeps getting past the designer" needs a
model to classify.

**Scope proposed.**
- Add a `category` from a short fixed list (for example spacing, hierarchy,
  copy, state, theme or width) to each suggestion. Touches the polisher prompt,
  `PolishSuggestionSchema` (`core/types.ts`), `validateSuggestions`
  (`core/polish.ts`) and `selftest-prompts`.
- Count picked suggestions by category per project; a recurring category
  proposes a `DESIGN.md` rule for the owner to accept.
- Metrics this unlocks: pick rate, rank quality, and picks per UI phase going
  down over time.
- Taste is the user's own: none of this goes upstream.
- Old `polish.json` files without a category must still parse.

**Owner's answers.** Show the category in the board's polish list
(`ui/src/PolishList.tsx`) or data only: decide for me. Recommended: show it,
which makes the feature UI-facing and adds a Design stage. Style references:
skipped, so SpecManager will ask again.
