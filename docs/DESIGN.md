<!-- specmanager:design:start -->
---
version: alpha
name: specmanager
description: "Auto-generated design system spec. Tokens inferred from 1 UI dir(s); fill in real values to harden."
colors:
  bg: var(--surface)
  surface-2: var(--surface-container-high)
  border: var(--outline-variant)
  text: var(--on-surface)
  text-dim: var(--on-surface-variant)
  accent: var(--primary)
  draft: var(--status-draft)
  approved: var(--status-approved)
  stale: var(--status-stale)
  build-prog: var(--status-in-progress)
  build-done: var(--status-done)
  surface: "#131315"
typography:
  body-md:
    fontFamily: system-ui
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.55
rounded:
  sm: 4px
  md: 8px
  lg: 12px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 32px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: 12px
---

# Design system

_This file follows the [Stitch DESIGN.md spec](./references/stitch-design-md.md). The block between the managed markers is auto-generated from the repo's UI sources by `/specmanager-init` and refreshed after every feature ships. **Anything outside the markers is yours** — write freely._

## Overview

Inferred from `plugins/specmanager/ui` (6 component file(s)). The project's voice and feel should be described here — replace this paragraph with brand personality, target audience, and the emotional response the UI should evoke.

## Colors

Colors harvested from CSS custom properties in the UI source:

- `--bg`: `var(--surface)`
- `--surface-2`: `var(--surface-container-high)`
- `--border`: `var(--outline-variant)`
- `--text`: `var(--on-surface)`
- `--text-dim`: `var(--on-surface-variant)`
- `--accent`: `var(--primary)`
- `--draft`: `var(--status-draft)`
- `--approved`: `var(--status-approved)`
- `--stale`: `var(--status-stale)`
- `--build-prog`: `var(--status-in-progress)`
- `--build-done`: `var(--status-done)`
- `--surface`: `#131315`

## Typography

Typography scale — replace the placeholder body-md entry in the frontmatter with the real scale (headlines, body sizes, labels). Most design systems have 9–15 levels.

## Layout

Layout strategy — grid model, breakpoint(s), max content width, spacing scale. The frontmatter `spacing` keys are the canonical values.

## Elevation & Depth

How visual hierarchy is conveyed — shadows, tonal layers, borders, or color contrast. Describe the approach this project takes.

## Shapes

Corner radii and edge treatments. See `rounded.*` in the frontmatter for the scale.

## Components

Sample component files discovered:

- `plugins/specmanager/ui/src/App.tsx`
- `plugins/specmanager/ui/src/BuildPanel.tsx`
- `plugins/specmanager/ui/src/DocPanel.tsx`
- `plugins/specmanager/ui/src/MarkdownEditor.tsx`
- `plugins/specmanager/ui/src/MarkdownToolbar.tsx`
- `plugins/specmanager/ui/src/main.tsx`

Define style guidance for the component atoms used in this project (Buttons, Inputs, Cards, Lists, etc.) in the frontmatter `components` map.

## Do's and Don'ts

- Do treat the frontmatter as the source of truth — components reference it via `{colors.primary}`-style token references.
- Do keep this file in `./docs/DESIGN.md` so `/specmanager-init` and the auto-refresh can find it.
- Don't edit content **between** the managed markers by hand — SpecManager rewrites it after every feature ships.
- Don't move or rename the markers themselves; the merge logic searches for them literally.
<!-- specmanager:design:end -->

## Evidence view sizes

Two sizes added by the reviewer's Evidence drawer (`ui/src/EvidencePanel.tsx`, `EvidenceStates.tsx`). Both are fixed, not tokens.

- **34px display figure** (`.ev-big`, display font, weight 600, letter-spacing -0.02em, line-height 1): the captured-cell count in the summary band; 30px below the 639px breakpoint. Set in px because the board's root font size is 14px, so `rem` values elsewhere in `styles.css` are 14px-based.
- **236px tile height** (`.ev-tile`, `.ev-gap`, `.ev-missing`, `.ev-skel--tile`): every capture, mockup and gap tile. Width follows the image's true aspect ratio; before a PNG loads, and for gaps, it assumes an 844px-tall viewport (1280+ widths: 16:10). Below 639px the mockup shrinks to a 96px-tall thumbnail; captures keep 236px and wrap two to a row.

## Polish list sizes

The reviewer's polish suggestions in the Evidence drawer (`ui/src/PolishList.tsx`, `.pol`/`.sug` in `styles.css`). Fixed sizes, no new colour tokens.

- **96px thumbnails** (`.sug__thumb`): each suggestion's screenshots, 96px tall at true aspect, 6px apart, hidden while the row is open. The rank (`.sug__rank`) is a 22px display figure in a 44px right-aligned column, `--outline`.
- **236px captures** (`.pol__detail` reusing `.ev-tile`): an open row shows its captures at the evidence tile size with "state · theme · width" labels, indented 60px under the reason, then "Open mockup <n>" (only when the manifest maps a mockup) and "Open full size". One row open at a time.
- **3px picked rule (signature)** (`.sug--picked::before`): a 3px `--primary` bar on the row's left edge, inset 8px top and bottom, with a `--primary` rank and an 18px filled `--primary` check (`.sug__tick`, `--on-primary` mark). Picked rows keep their original ranks; the rest fold into an "n not picked" row whose rank column holds the caret.
- **Pills** (`.pol__pill`, 999px radius, 0.786rem): "Waiting for your pick" is `--tertiary` (55% border, 10% fill); "n picked" is `--primary` (55% border, 12% fill); "None picked" and the backlog's "Round used" are quiet (`--on-surface-variant` on `--outline-variant`, no fill).
- **"Image no longer on disk"** (`.sug__thumb--missing`): a capture that fails to load becomes a 96px × 72px placeholder with an inset 1px `--outline` ring and 9.5px centred text; in the backlog such a row stops expanding (`.sug--static`).
- **Narrow layout** (≤639px): the rank column shrinks to 34px (19px figure), thumbnails wrap under the reason at its left edge (44px indent, 72px on picked rows) and the caret stays on the first line. At ≤760px the open row's captures and links indent 14px.
