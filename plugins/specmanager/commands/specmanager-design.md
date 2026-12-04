---
description: Design the actual screens for a SpecManager feature as stacked high-fi HTML mockups via the designer subagent. Optional — Plan can run without one, but if a draft exists, Plan refuses to open until it's approved.
argument-hint: "<featureId or slug> [optional one-line context]"
---

Design the screens for the feature: **$ARGUMENTS**.

## Steps

1. **Resolve → gate → no duplicate.** `list_features`, matching `id`/`slug` against the **first whitespace-separated token** of the argument (anything after it is extra context to forward to the subagent); if none match, ask the user to clarify and stop. Then `check_gate({ featureId, stage: "design" })`. If closed, report `reason` and stop. Then `list_documents({ featureId, stage: "design" })` — if a doc exists, point the user at the panel to edit, or delete the file before regenerating. Don't duplicate.
2. **Look up PRD and Architecture ids** to pass into the subagent prompt (`list_documents` per stage). Architecture may be absent or in draft — pass `null` if so.
3. **Collect attachments.** If the user pasted screenshot paths in the conversation before invoking the command, list them. Attachments are optional.
   - **2b. Style references — asked once per project.** Call `design_style()`. If `references` is `null` (never answered), ask one `AskUserQuestion`: which image paths or website URLs have a look the owner likes, with **None** as an option. Record the answer with `design_style({ set: { references } })` — a list of paths/URLs, or `"none"`. `"none"` counts as answered: never ask again once `references` is not `null`.
4. **Invoke the subagent.** Use the `Agent` tool with `subagent_type: "designer"` and a prompt carrying: the feature id/title/slug, the PRD id + version, the Architecture id + version (if any), the screenshot paths the user attached (if any), the recorded style references (or `none`), and any extra context given after the feature id.
5. **Report.** Document id + file path (`design/mockups.html`). Suggest opening it in the board — the doc panel renders the stacked mockups in a sandboxed iframe preview.

## Don't
- Don't design the screens inline in chat.
- Don't call `create_document` directly with `stage: "design"` — always go through `create_design_brief`.
