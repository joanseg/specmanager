# Project lesson snippet

Canonical "Project lesson" block, copy-pasted verbatim (no preprocessor) into `agents/walkthrough-writer.md`, `agents/planner.md` and `agents/builder.md`, and pinned by `selftest-prompts` parity rows. Change it here and in all three carriers in the same commit.

---

**Project lesson entry.** One line per lesson:

`- **<title, ≤8 words>** · <YYYY-MM-DD> · <repo> · \`<path>\`[, \`<path>\`…] — <one fact>`

- `<repo>` is the last segment of `git remote get-url origin` without `.git`; with no origin, the basename of `git rev-parse --show-toplevel`.
- Paths are repo-relative. A directory ends in `/`; `.` means the whole repo.
- A worktree with no origin gets its own basename, so its lessons won't match the main checkout's.
- SpecManager lessons are free bullets with no tags.
