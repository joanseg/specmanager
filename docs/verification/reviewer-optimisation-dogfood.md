# Reviewer optimisation — headless proof run

Feature `feat-reviewer-optimisation`, plan rows 2.22–2.23. One proof run of the new reviewer flow before release: a first review and a re-review after a fix that changes one state, both through `claude -p --plugin-dir` against a scratch project. Agent-run on 2026-12-18; plugin built from branch `feat/reviewer-optimisation` at `9926ccc`.

## Harness

```sh
docs/verification/reviewer-optimisation-proof.sh /private/tmp/claude-501/s/371436607420/scratchpad/proof
```

- **Plugin.** A detached worktree at the given sha (default `HEAD`). `npm ci` runs in `plugins/specmanager` and in `server/`, then `npm run build`, so the branch's committed `dist/` (still from phase `capture`) is not used. The worktree is removed on exit.
- **App.** A plain Node server on `127.0.0.1:4473` with three pages. `/signin` takes a code. `/` (state `home`) shows a balance and a button. `/fees` (state `fees`) shows a 13 px fee table. Both themes come from `prefers-color-scheme`. The app ships a seeded defect: the button reads "Sned money" where the mockup says "Send money".
- **Specs.** Seeded through the built core: one feature, an approved Plan and Design doc, and one done task. Phase `ui` has this block:
  `**UI check:** web — the app is already running at http://127.0.0.1:4473 …`
  `- **States:** \`home\` (mockup 1) · \`fees\` (mockup 2; zoom; open /fees)` · `Themes: light, dark` · `Widths: 390, 320`
  That is 8 cells. The Design doc holds two `.sm-screen` sections.
- **Test account.** A random code `proof-<12 hex>` goes in `.claude/specs/.cache/test-accounts/pre-1.env` as `CODE=` (git-ignored, mode 600). The app is started with the same code. Every dispatch names the file and its key, never the value.
- **Each review.** One `claude -p` session stands in for build step 7b: `get_spec_slice`, one `specmanager:reviewer` dispatch with the slice verbatim plus commits and access route, then `record_ui_evidence`. Isolation is as in `dogfood-harness.sh`: `env -i`, the installed plugin disabled, and a scratch `CLAUDE_PLUGIN_DATA`.
- **Between the reviews,** the seeded fix (`Sned` → `Send` in `app/home.html`) is committed. It changes only the `home` state.

## Results

| | r1 (first review) | r2 (re-review after the fix) |
|---|---|---|
| Helper commands run | 1 | 1 (with `--previous …/r1`, after copying r1's list) |
| Capture exit code | 0 | 0 |
| Cells captured / failed | 8 / 0, 0 unstable | 8 / 0, 0 unstable |
| Helper time | 4.0 s | 4.2 s |
| Table statuses | 8 `new` | 4 `changed` (home), 4 `unchanged` (fees) |
| `View:` line | `sheet--home.png, sheet--fees.png` | `sheet--home.png` |
| Sheets in the run folder | `sheet--home.png`, `sheet--fees.png` (1164×1784, scale 1) | same |
| Images opened by the reviewer | 6: both sheets, plus 4 fees cells full size (`zoom`) | 1: `sheet--home.png` |
| Cells looked at | 8: home on the sheet (`look: "sheet"`), fees full size (`look: "full"`) | 4: home on the sheet |
| Cells carried | 0 | 4: fees, `carriedFrom: "r1"` |
| `record_ui_evidence` | `complete: true`, `carried: 0`, `blocking`: 4 (high mismatch "Sned money", one per home cell), `conflicts`: none | `complete: true`, `carried: 4`, `blocking`: none, `conflicts`: none |
| Record retries | 0 | 0 |
| Verdict | `fail`: the seeded label defect, found on all four home cells | `pass` |
| `references` stamped | yes (`design`, `designMd`, `uiCheck`) | yes, the same three hashes, so carry stayed on |

r1's capture report table, as printed:

```
home--light--390.png  captured · 5 words · new
home--light--320.png  captured · 5 words · new
home--dark--390.png   captured · 5 words · new
home--dark--320.png   captured · 5 words · new
fees--light--390.png  captured · 12 words · new
fees--light--320.png  captured · 12 words · new
fees--dark--390.png   captured · 12 words · new
fees--dark--320.png   captured · 12 words · new
mockup--1.png         captured
mockup--2.png         captured
sheet--home.png       sheet 1164×1784
sheet--fees.png       sheet 1164×1784
8 captured (0 unstable), 0 failed, 2 mockups (0 failed) · Chrome/159.0.8154.108 · 4.0 s
No previous run: every cell is new
View: sheet--home.png, sheet--fees.png
```

r2's table had the same rows, except that home was `changed` and fees `unchanged`. It ended:

```
Compared with …/evidence/ui/r1: 0 new, 4 changed, 0 recheck, 4 unchanged, 0 failed
View: sheet--home.png
```

### Plan 2.23 assertions

| Assertion | Result |
|---|---|
| One capture command per run | **Met.** 1 and 1 |
| Sheets in each run folder | **Met.** `sheet--home.png` and `sheet--fees.png` in r1 and r2 |
| `look` on every captured cell of r1 | **Met.** 8 of 8: `sheet` ×4 on home, `full` ×4 on fees (`zoom`) |
| `carriedFrom: "r1"` on the unchanged cells of r2, accepted by core | **Met.** 4 fees stubs; `record_ui_evidence` returned `carried: 4` with no error. Core copied their issues (none) and how-reached notes |
| No env value in the transcript | **Met.** The code appears in neither `claude -p` stream, nor either reviewer's own transcript, nor any evidence file. The reviewer never `Read` the env file; the capture list names it by path, and the helper logged `fill #code ← env CODE` |

## Cost

Figures for the reviewer subagent come from its own transcript, `~/.claude/projects/<proj>/<session>/subagents/agent-<id>.jsonl`. Turns are distinct assistant messages, and the token counts are summed over them. The whole-session figures come from the `result` event of `claude -p`.

| Reviewer, per run | Baseline median, UI review (PRD) | r1 | r2 | r2 ÷ r1 |
|---|---|---|---|---|
| Model turns | 55 | 6 | 4 | 67% |
| Tool calls | 82 | 11 (3 Bash, 8 Read) | 4 (3 Bash, 1 Read) | 36% |
| Output tokens | 34k | 4.7k | 3.0k | 64% |
| Context re-read from cache | 8.4M | 235k | 142k | 61% |
| Wall time | 10 min | 42 s | 30 s | 71% |

| Whole `claude -p` session | r1 | r2 |
|---|---|---|
| Main-session turns / tool calls | 5 / 4 | 5 / 4 |
| Wall time | 75 s | 60 s |
| Cost (incl. the reviewer) | $1.03 | $0.74 |

**Read with care.** This app has 2 states and 8 cells, a sign-in of one field, and no dev server to start. The baseline was measured on real phases, often with 20 to 40 cells and live sign-ins. So the gap to the baseline (about 9× fewer turns, 35× less re-read) is mostly the size of the job, not only the new flow. What the run does show:

- capture took one command and about 4 s per run;
- the reviewer opened 6 images in the first review and 1 in the re-review;
- the re-review opened no image of a carried cell.

The PRD's re-review aim (40% or less of the first review) was not met here, at 67% of turns and 61% of re-read. On a matrix this small, the fixed part of a review dominates: the prompt, the slice, `git show`, reading the previous manifest and the exit test. On real phases the per-cell share is larger, and the first 10 UI reviews after release are the real measure (Architecture, Measurement).

## What broke, or was odd

- **Harness, fixed before the run.** Port 4411 was already held by an unrelated local server. The default is now 4473, with a check that fails when the port is taken. The seed script also read `doc.id` where core returns `doc.frontmatter.id`.
- **Harness, fixed after the run (in this commit).** `reviewer_cost` first read usage from the `stream-json` events. Those carry only each message's first-chunk usage, which gave 46 and 18 output tokens. It now reads the reviewer's own transcript. The secret check now covers those transcripts too.
- **r2's manifest `createdAt` is `13:50:0…Z`.** The run happened at about 13:42Z. The reviewer typed a timestamp without running `date`; r1's reviewer ran `date` and was right. Core accepts any ISO string. This is cosmetic and nothing reads the value for ordering (runs order by `r<n>`), so no change.
- **`words: null` on every cell** in both runs, while the helper printed counts of 5 and 12. The Design doc sets no word budget, so the slice's `wordBudget` is null and recording words is not required. This is expected, not a defect.
- **Dark theme.** The mockups are drawn in light only, and `docs/DESIGN.md` is `initProject`'s placeholder. So both reviewers logged a low `taste` note on one dark home cell and judged dark against the mockup note. That is correct behaviour for the fixture, and a hint that the fixture could carry a dark mockup.
- **Nothing failed in the new code.** No record refusal, no capture failure, no `unstable` cell. Carry was accepted on the first try.
- **Clean-up.** The app server was killed by the harness trap, and the worktree was removed. No headless Chrome or temp profile was left behind, and no board from either proof session was left listening.

## Not proven here

- Native platforms (`--assemble`), `byHand` states, exit code 3 and the fallback order.
- A `recheck` cell, a refused carry, and `carry: false` after a reference change. The self-tests cover these (`selftest-evidence`, `selftest-specslice`); this run did not exercise them.
- "No lost defects" on real phases, the by-hand owner check after release (PRD Q7).
