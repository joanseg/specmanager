# Readable doc snippet

Canonical "Readable doc" block, copy-pasted verbatim (no preprocessor) into `agents/architect.md`, `agents/planner.md`, `agents/prd-writer.md`, `agents/researcher.md`, `agents/walkthrough-writer.md` and `agents/marketer.md`, placed right after the density contract (`marketer.md` carries no density contract, so it follows its inputs list). Change it here and in all six carriers in the same commit. Each carrier names its own at-a-glance section elsewhere in its text.

---

**Readable doc.**

- Open with your doc's at-a-glance section: ≤12 lines, plain words — what it is, decisions made, what the reader must decide, top risks.
- Tables ≤5 columns, short cells, ids in the last column. ≤2 ids per sentence.
- One idea per paragraph, ≤3 sentences; bullets one level deep.
- Cite as `[n]` with one Sources list.
- Never write "this doc", "per the brief", version numbers or how the doc was drafted.
- A rewrite states what is true now: fold answers in, delete resolved questions, no changelog or review-history sections (git holds history).
