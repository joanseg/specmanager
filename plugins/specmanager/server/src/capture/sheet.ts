// Contact sheets (R14): one image per state with its mockup tile and every
// captured cell, so the reviewer compares a state in one look. Pure: the
// layout and the page that draws it. Rendering is in `render-sheets.ts`.

import { sheetFileName } from "./list.js";

/**
 * Size caps. A sheet larger than either is scaled to fit; under the minimum
 * scale it is split into one sheet per theme. Set by the legibility probe
 * (plan 1.24): an 11 px line read at 0.92 and 0.74, not at 0.5, and a 1568 px
 * cap put this probe's matrix at 0.5.
 */
export const SHEET_MAX_EDGE = 2576;
export const SHEET_MAX_PIXELS = 3_750_000;
export const SHEET_MIN_SCALE = 0.75;

/** Space around and between tiles, and the label band above each tile, in sheet pixels. */
export const SHEET_GAP = 16;
export const SHEET_LABEL = 24;

/** One image to draw: its PNG file, label and full-size dimensions. */
export interface SheetTile {
  file: string;
  label: string;
  width: number;
  height: number;
}

/** One theme's cells. */
export interface SheetRow {
  theme: string;
  tiles: SheetTile[];
}

/** A tile placed on the sheet: `x`, `y`, `w`, `h` in sheet pixels (the image, below its label). */
export interface PlacedTile extends SheetTile {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One sheet to render: its file, the theme when split, its size and scale, and the tiles. */
export interface SheetPlan {
  file: string;
  theme: string | null;
  width: number;
  height: number;
  /** 1 at full size; under 1 when scaled to fit the caps. */
  scale: number;
  tiles: PlacedTile[];
}

/** A cell tile's label: `dark · 320 · changed`, without the status when it has none. */
export function cellLabel(theme: string, width: string, status: string | null): string {
  return [theme, width, ...(status === null ? [] : [status])].join(" · ");
}

/** A mockup tile's label: `mockup 4`. */
export function mockupLabel(n: number): string {
  return `mockup ${n}`;
}

/** Width and height from a PNG's IHDR chunk. Throws when `png` is not a PNG. */
export function pngDimensions(png: Buffer): { width: number; height: number } {
  if (png.length < 24 || png.toString("latin1", 12, 16) !== "IHDR") throw new Error("not a PNG");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Tiles in ascending image width; equal widths keep their order. */
function byWidth(tiles: SheetTile[]): SheetTile[] {
  return [...tiles].sort((a, b) => a.width - b.width);
}

/** Place `rows` at `scale`: one line of tiles per row, each under its label band. */
function place(rows: SheetTile[][], scale: number): { width: number; height: number; tiles: PlacedTile[] } {
  const tiles: PlacedTile[] = [];
  let width = 0;
  let y = SHEET_GAP;
  for (const row of rows) {
    let x = SHEET_GAP;
    let tallest = 0;
    for (const t of row) {
      const w = Math.max(1, Math.floor(t.width * scale));
      const h = Math.max(1, Math.floor(t.height * scale));
      tiles.push({ ...t, x, y: y + SHEET_LABEL, w, h });
      x += w + SHEET_GAP;
      tallest = Math.max(tallest, h);
    }
    width = Math.max(width, x);
    y += SHEET_LABEL + tallest + SHEET_GAP;
  }
  return { width, height: y, tiles };
}

function fits(size: { width: number; height: number }): boolean {
  return size.width <= SHEET_MAX_EDGE && size.height <= SHEET_MAX_EDGE && size.width * size.height <= SHEET_MAX_PIXELS;
}

/** The largest scale up to 1 at which `rows` fit the caps, to three decimals. */
function fitScale(rows: SheetTile[][]): number {
  if (fits(place(rows, 1))) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (fits(place(rows, mid))) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 1000) / 1000;
}

function plan(file: string, theme: string | null, rows: SheetTile[][]): SheetPlan {
  const scale = fitScale(rows);
  return { file, theme, scale, ...place(rows, scale) };
}

/**
 * The sheets for `state`: one row per theme, the first starting with the
 * mockup tile, cells by ascending width. Scaled to fit the caps; under
 * `SHEET_MIN_SCALE` with more than one theme, one sheet per theme, each with
 * the mockup tile. No sheet when no cell has a tile.
 */
export function sheetLayout(
  state: string,
  mockup: SheetTile | null,
  rows: SheetRow[]
): SheetPlan[] {
  const kept = rows.filter((r) => r.tiles.length).map((r) => ({ theme: r.theme, tiles: byWidth(r.tiles) }));
  if (!kept.length) return [];
  const lead = (tiles: SheetTile[]): SheetTile[] => (mockup ? [mockup, ...tiles] : tiles);
  const whole = plan(sheetFileName(state), null, kept.map((r, i) => (i === 0 ? lead(r.tiles) : r.tiles)));
  if (whole.scale >= SHEET_MIN_SCALE || kept.length === 1) return [whole];
  return kept.map((r) => plan(sheetFileName(state, r.theme), r.theme, [lead(r.tiles)]));
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/** The page that draws `sheet`; `src` gives each tile's image URL (a data URI). */
export function sheetHtml(sheet: SheetPlan, src: (file: string) => string): string {
  const tiles = sheet.tiles
    .map(
      (t) =>
        `<div class="l" style="left:${t.x}px;top:${t.y - SHEET_LABEL}px;width:${t.w}px">${escapeHtml(t.label)}</div>` +
        `<img alt="" src="${escapeHtml(src(t.file))}" style="left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px">`
    )
    .join("");
  return (
    `<!doctype html><html><head><meta charset="utf-8"><style>` +
    `html,body{margin:0;background:#d4d4d4}` +
    `body{position:relative;width:${sheet.width}px;height:${sheet.height}px;overflow:hidden;font:600 14px/${SHEET_LABEL}px ui-monospace,Menlo,Consolas,monospace;color:#111}` +
    `.l{position:absolute;height:${SHEET_LABEL}px;white-space:nowrap;overflow:hidden}` +
    `img{position:absolute;display:block}` +
    `</style></head><body>${tiles}</body></html>`
  );
}
