// Reviewer UI check evidence: parse the plan's `**UI check:**` block into a
// capture matrix, name evidence run folders, validate the reviewer's manifest
// and compute coverage. Logic only — mcp.ts, board-server.ts and prompts call it.

import fs from "node:fs/promises";
import path from "node:path";
import { kebabSlug } from "./spec-slice.js";
import { evidenceDir, projectRoot } from "./paths.js";
import { findFeatureById } from "./features.js";
import type { UiCheck, UiCheckState } from "./types.js";

export const RUN_RE = /^r([1-9]\d*)$/;

const HEADER_RE = /^\s*(?:[-*]\s+)?\*\*UI check:\*\*\s*(.*)$/i;
const BULLET_RE = /^\s*[-*]\s+\*\*(States|Themes|Widths|Devices|Narrowed):\*\*\s*(.*)$/i;

/** Split a comma list, dropping backticks, a trailing `px` and empty entries. */
function list(text: string): string[] {
  return text
    .split(",")
    .map((s) => s.replace(/`/g, "").trim().replace(/^(\d+)\s*px$/i, "$1"))
    .filter(Boolean);
}

/**
 * Parse one `States` item: `` `id` (mockup N; how to reach it) ``.
 * The `mockup N` part sets `mockupScreen`; the rest of the parenthetical is `reach`.
 */
function parseState(item: string): UiCheckState | null {
  const text = item.trim();
  if (!text) return null;
  const idMatch = text.match(/`([^`]+)`/);
  const paren = text.match(/\((.*)\)\s*$/);
  const outside = text
    .replace(/`[^`]*`/, "")
    .replace(/\(.*\)\s*$/, "")
    .trim();
  const id = idMatch ? idMatch[1]!.trim() : kebabSlug(outside);
  if (!id) return null;

  let mockupScreen: number | null = null;
  const reachParts: string[] = [];
  for (const part of paren ? paren[1]!.split(";") : []) {
    const p = part.trim();
    const m: RegExpMatchArray | null =
      mockupScreen === null ? p.match(/^mockup\s+(\d+)\b/i) : null;
    if (m) mockupScreen = Number(m[1]);
    else if (p) reachParts.push(p);
  }
  return {
    id,
    label: idMatch && outside ? outside : id,
    mockupScreen,
    reach: reachParts.length ? reachParts.join("; ") : null,
  };
}

/**
 * Parse a plan phase section's `**UI check:**` block.
 *
 * Header `**UI check:** <platform> — <launch>`, then optional bullets
 * `States` (items split by ` · `), `Themes`, `Widths` or `Devices` (comma lists)
 * and `Narrowed`. No recognised bullet ⇒ a legacy one-line check: `matrix: null`,
 * `cells: []`. No header ⇒ null. Never throws; reflects the block, never enforces defaults.
 */
export function parseUiCheck(planSection: string | null): UiCheck | null {
  if (!planSection) return null;
  const lines = planSection.split("\n");
  const at = lines.findIndex((l) => HEADER_RE.test(l));
  if (at === -1) return null;

  const header = lines[at]!.match(HEADER_RE)![1]!.trim();
  const dash = header.indexOf("—");
  const platform = (dash === -1 ? header.split(/\s+/)[0]! : header.slice(0, dash))
    .trim()
    .toLowerCase();
  const launch = (dash === -1 ? header.slice(platform.length) : header.slice(dash + 1)).trim();

  const bullets: Record<string, string> = {};
  for (const line of lines.slice(at + 1)) {
    const m = line.match(BULLET_RE);
    if (!m) break;
    bullets[m[1]!.toLowerCase()] = m[2]!.trim();
  }

  if (Object.keys(bullets).length === 0) {
    return { platform, launch, matrix: null, cells: [] };
  }

  const states = (bullets.states ?? "")
    .split(" · ")
    .map(parseState)
    .filter((s): s is UiCheckState => s !== null);
  const themes = list(bullets.themes ?? "");
  const widths = list(bullets.widths ?? bullets.devices ?? "");
  const narrowed = bullets.narrowed || null;

  const cells = states.flatMap((s) =>
    themes.flatMap((theme) => widths.map((width) => ({ state: s.id, theme, width })))
  );
  return { platform, launch, matrix: { states, themes, widths, narrowed }, cells };
}

/**
 * Name the phase's next evidence run: `r<max+1>` over every existing `r<n>`
 * folder, with or without a manifest (a crashed run still uses its number).
 * Does not create the folder — the reviewer `mkdir -p`s it. Throws on an unknown feature.
 */
export async function nextEvidenceRun(
  featureId: string,
  phase: string,
  root = projectRoot()
): Promise<{ run: string; dir: string }> {
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`Unknown feature: ${featureId}`);
  const base = evidenceDir(feature.slug, phase, root);
  const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
  const max = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name.match(RUN_RE))
    .reduce((n, m) => (m ? Math.max(n, Number(m[1])) : n), 0);
  const run = `r${max + 1}`;
  return { run, dir: path.join(base, run) };
}
