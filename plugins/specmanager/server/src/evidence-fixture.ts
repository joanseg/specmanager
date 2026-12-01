// Evidence fixture: a tmp project whose phases cover every state of the board's
// Evidence view, served on 127.0.0.1:4399 for the reviewer's UI check.
//
// Phases: spike (no UI check) · copy (UI check, no runs) · redesign (r1 fail →
// r2 pass, 10 states) · sheet (r1 fail → r2 fail, high/medium/low, fixed since) ·
// auto-pay (needs you: uncaptured cells + a spec conflict) · broken (one PNG
// deleted after recording) · legacy (one-line UI check). Prints every deep link,
// plus an unknown-phase one. Serves until Ctrl-C, then deletes the tmp project.
//
// Usage: node dist/evidence-fixture.js

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

import {
  initProject,
  createFeature,
  createDocument,
  createTask,
  updateTask,
  nextEvidenceRun,
  recordUiEvidence,
  parseUiCheck,
} from "./core/index.js";
import type { UiEvidenceCell, UiEvidenceManifest, UiIssue } from "./core/index.js";
import { startBoardServer } from "./board-server.js";

const PORT = 4399;
const SKIP = "spike";

const PLAN = `## Overview

Fixture plan for the board's Evidence view.

## Phase spike — no UI check

Exit test: probes run.

## Phase copy — UI check, no runs yet

**UI check:** web — npm run dev, open http://localhost:5173
- **States:** \`ready\` (mockup 1) · \`short\` (mockup 2) · \`expired\` (mockup 4; simulated: request route answered 410) · \`paid\` (mockup 6) · \`empty\` (mockup 5)
- **Themes:** light, dark
- **Widths:** 390, 320

## Phase redesign — ten states, fixed in r2

**UI check:** web — npm run dev, open http://localhost:5173
- **States:** \`ready\` (mockup 1) · \`short\` (mockup 2) · \`armed\` (mockup 3) · \`expired\` (mockup 4) · \`empty\` (mockup 5) · \`paid\` (mockup 6) · \`sent\` (mockup 7) · \`failed\` (mockup 8) · \`revoked\` (mockup 9) · \`signed-out\` (mockup 10)
- **Themes:** light, dark
- **Widths:** 390, 320

## Phase sheet — still failing in r2

**UI check:** web — npm run dev, open http://localhost:5173
- **States:** \`ready\` (mockup 1) · \`short\` (mockup 2) · \`expired\` (mockup 4; simulated: request route answered 410) · \`paid\` (mockup 6; simulated: forced the request status to paid)
- **Themes:** light, dark
- **Widths:** 390, 320

## Phase auto-pay — needs you

**UI check:** web — npm run dev, open http://localhost:5173
- **States:** \`armed\` (mockup 3; simulated: auto-pay switched on in a local build) · \`sheet\` (mockup 4) · \`apple-pay\` (mockup 5)
- **Themes:** light, dark
- **Widths:** 390, 320

## Phase broken — a screenshot deleted after the run

**UI check:** web — npm run dev, open http://localhost:5173
- **States:** \`ready\` (mockup 1)
- **Themes:** light, dark
- **Widths:** 390, 320

## Phase legacy — one-line UI check

**UI check:** web — open the app and drive the happy path
`;

// ── PNGs ──────────────────────────────────────────────────────────────────────

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

type Rgb = [number, number, number];

/** A valid RGB PNG: a background with a coloured band where the content would sit. */
function png(width: number, height: number, bg: Rgb, band: Rgb): Buffer {
  const row = Buffer.alloc(1 + width * 3);
  const bandRow = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) {
    row.set(bg, 1 + x * 3);
    bandRow.set(x > width * 0.08 && x < width * 0.92 ? band : bg, 1 + x * 3);
  }
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const inBand = (y > height * 0.12 && y < height * 0.3) || (y > height * 0.86 && y < height * 0.92);
    rows.push(inBand ? bandRow : row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const HUES: Rgb[] = [
  [107, 77, 255], [16, 185, 129], [255, 183, 131], [221, 183, 255], [255, 180, 171],
  [128, 131, 255], [56, 189, 248], [250, 204, 21], [244, 114, 182], [163, 230, 53],
];
const THEME_BG: Record<string, Rgb> = { light: [246, 245, 251], dark: [15, 14, 20] };

function size(width: string): [number, number] {
  const w = Number(width);
  return w >= 1000 ? [w, Math.round(w * 0.625)] : [w, Math.round(w * 2.164)];
}

// ── manifests ─────────────────────────────────────────────────────────────────

type CellKey = string; // "state/theme/width"
interface Override {
  uncaptured?: string;
  issues?: UiIssue[];
  reached?: UiEvidenceCell["reached"];
}

const high = (text: string): UiIssue => ({ severity: "high", kind: "mismatch", text });
const medium = (text: string): UiIssue => ({ severity: "medium", kind: "mismatch", text });
const low = (text: string): UiIssue => ({ severity: "low", kind: "taste", text });

/** Add `issue` to each `state/theme/width` key in `keys`. */
function on(map: Record<CellKey, Override>, keys: string[], issue: UiIssue): void {
  for (const k of keys) {
    const o = (map[k] ??= {});
    o.issues = [...(o.issues ?? []), issue];
  }
}

const MOCKUP_TITLES: Record<number, string> = {
  1: "Request ready", 2: "Not enough in Pesso", 3: "Auto-pay armed", 4: "Link expired",
  5: "Apple Pay in the sheet", 6: "Paid", 7: "Sent", 8: "Payment failed", 9: "Request revoked",
  10: "Signed out",
};

/**
 * Write a run's PNGs and record its manifest. Cells come from the phase's parsed
 * UI check (or `cells` for a legacy check); `overrides` add issues or uncaptured reasons.
 */
async function recordRun(opts: {
  featureId: string;
  phase: string;
  verdict: UiEvidenceManifest["verdict"];
  createdAt: string;
  overrides?: Record<CellKey, Override>;
  reached?: Record<string, NonNullable<UiEvidenceCell["reached"]>>;
  cells?: { state: string; theme: string; width: string }[];
}): Promise<string> {
  const section = PLAN.split(/\n(?=## Phase )/).find((s) => s.startsWith(`## Phase ${opts.phase} `))!;
  const check = parseUiCheck(section)!;
  const states = check.matrix?.states ?? [];
  const { run, dir } = await nextEvidenceRun(opts.featureId, opts.phase);
  await fs.mkdir(dir, { recursive: true });

  const cells: UiEvidenceCell[] = [];
  for (const c of opts.cells ?? check.cells) {
    const index = Math.max(0, states.findIndex((s) => s.id === c.state));
    const state = states[index];
    const o = opts.overrides?.[`${c.state}/${c.theme}/${c.width}`] ?? {};
    const name = `${c.state}--${c.theme}--${c.width}.png`;
    if (!o.uncaptured) {
      const [w, h] = size(c.width);
      await fs.writeFile(path.join(dir, name), png(w, h, THEME_BG[c.theme] ?? [128, 128, 128], HUES[index % HUES.length]!));
    }
    cells.push({
      ...c,
      screenshot: o.uncaptured ? null : name,
      mockupScreen: state?.mockupScreen ?? null,
      reached: o.uncaptured
        ? null
        : o.reached ??
          opts.reached?.[c.state] ??
          (state?.reach
            ? { how: "simulated", detail: state.reach.replace(/^simulated:\s*/i, "") }
            : { how: "real", detail: "opened the page in the fixture app" }),
      uncaptured: o.uncaptured ?? null,
      issues: o.issues ?? [],
    });
  }

  const mockups: UiEvidenceManifest["mockups"] = [];
  for (const s of states) {
    if (s.mockupScreen === null || mockups.some((m) => m.screen === s.mockupScreen)) continue;
    const image = `mockup--${s.mockupScreen}.png`;
    await fs.writeFile(path.join(dir, image), png(390, 844, [255, 255, 255], HUES[(s.mockupScreen - 1) % HUES.length]!));
    mockups.push({ screen: s.mockupScreen, title: MOCKUP_TITLES[s.mockupScreen] ?? `Screen ${s.mockupScreen}`, image });
  }

  const manifest: UiEvidenceManifest = {
    featureId: opts.featureId,
    phase: opts.phase,
    run,
    createdAt: opts.createdAt,
    verdict: opts.verdict,
    platform: "web",
    tools: "chrome-devtools",
    mockups,
    cells,
  };
  await recordUiEvidence({ featureId: opts.featureId, phase: opts.phase, run, manifest });
  return dir;
}

// ── seed ──────────────────────────────────────────────────────────────────────

async function seedTasks(featureId: string): Promise<void> {
  const plan: [string, string, boolean][] = [
    ["spike", "Probe the payment link", true],
    ["spike", "Record the spike findings", true],
    ["copy", "Rewrite the request copy", true],
    ["copy", "Rewrite the error copy", false],
    ["redesign", "Rebuild the request page", true],
    ["redesign", "Rebuild the paid page", true],
    ["sheet", "Move Apple Pay into a sheet", true],
    ["sheet", "Fix the expired state", false],
    ["auto-pay", "Arm auto-pay", true],
    ["broken", "Polish the ready state", true],
    ["legacy", "Old-style phase", true],
  ];
  for (const [phase, title, done] of plan) {
    const t = await createTask({ featureId, title, phase, complexity: 2 });
    if (done) await updateTask({ featureId, id: t.id, status: "done", artifacts: { files: [`src/${phase}.tsx`] } });
  }
}

async function seedRuns(featureId: string): Promise<void> {
  // redesign: r1 fails (3 high, 5 medium), r2 passes with two taste notes.
  const r1: Record<CellKey, Override> = {};
  on(r1, ["ready/dark/390", "ready/dark/320"], high("Header overlaps the amount in dark theme."));
  on(r1, ["expired/light/320"], high("Expired message missing; the page shows the pay button."));
  on(r1, ["failed/dark/320"], high("Retry button clips off the right edge."));
  on(r1, ["short/light/320", "short/dark/320"], medium("Row gap is 24px; the token is 16px."));
  on(r1, ["paid/light/390"], medium("Paid tick is the old icon."));
  on(r1, ["sent/dark/390"], medium("Sent line uses tabular numerals."));
  on(r1, ["revoked/light/390"], medium("Revoked copy is not the mockup's."));
  on(r1, ["empty/dark/320"], medium("Empty illustration sits 12px high."));
  await recordRun({ featureId, phase: "redesign", verdict: "fail", createdAt: "2026-11-29T10:05:00.000Z", overrides: r1 });
  const r2: Record<CellKey, Override> = {};
  on(r2, ["ready/light/390", "ready/dark/390"], low("Back link feels heavy for a dead end. Taste, no mockup to cite."));
  on(r2, ["paid/light/390"], low("Tick animation could be shorter."));
  await recordRun({ featureId, phase: "redesign", verdict: "pass", createdAt: "2026-11-30T16:20:00.000Z", overrides: r2 });

  // sheet: r1 fails with 7 blocking issues; r2 still fails with 2 high, 2 medium, 3 low.
  const expiredHigh = high(
    "Old-design error box replaces the expired message in dark theme; mockup 4 shows the plain line under the amount."
  );
  const clipHigh = high("Amount clips at the right edge; nothing may overflow at the narrowest width.");
  const rowGap = medium('"From your Pesso" row sits 8px lower than in mockup 2; the row gap token is 16px, here 24px.');
  const tabular = medium('Card total uses wide tabular numerals ("$5 . 00"); mockup 2 shows normal numerals.');
  const s1: Record<CellKey, Override> = {};
  on(s1, ["expired/dark/390", "expired/dark/320"], expiredHigh);
  on(s1, ["expired/dark/320"], clipHigh);
  on(s1, ["ready/light/390", "ready/dark/390"], high("Sheet opens behind the page header."));
  on(s1, ["ready/light/320"], high("Sheet handle missing at 320."));
  on(s1, ["paid/light/390"], medium("Paid sheet keeps the Pay button."));
  on(s1, ["paid/dark/390"], medium("Paid amount is grey, not ink."));
  on(s1, ["short/light/390"], medium("Top-up line wraps to three lines."));
  on(s1, ["short/light/320", "short/dark/320"], rowGap);
  on(s1, ["short/light/320", "short/dark/320"], tabular);
  await recordRun({ featureId, phase: "sheet", verdict: "fail", createdAt: "2026-11-30T11:02:00.000Z", overrides: s1 });
  const s2: Record<CellKey, Override> = {};
  on(s2, ["expired/dark/390", "expired/dark/320"], expiredHigh);
  on(s2, ["expired/dark/320"], clipHigh);
  on(s2, ["short/light/320", "short/dark/320"], rowGap);
  on(s2, ["short/light/320", "short/dark/320"], tabular);
  on(s2, ["expired/light/390", "expired/light/320", "expired/dark/390", "expired/dark/320"], low("Back button feels heavy for a dead-end screen. Taste, no mockup to cite."));
  on(s2, ["paid/light/390"], low("Confetti could be quieter."));
  on(s2, ["paid/dark/320"], low("Receipt link sits close to the edge."));
  await recordRun({
    featureId,
    phase: "sheet",
    verdict: "fail",
    createdAt: "2026-12-01T14:12:00.000Z",
    overrides: s2,
    reached: {
      ready: { how: "real", detail: "opened a live $12 request" },
      short: { how: "real", detail: "signed in as test payer holding $1.99" },
    },
  });

  // auto-pay: needs you — 6 of 12 captured, one spec conflict.
  const conflict: UiIssue = {
    severity: "medium",
    kind: "spec-conflict",
    text:
      "Architecture, R4: Amounts in rows use tabular numerals. / Mockup 3 and DESIGN.md: Row figures use normal numerals; tabular widens the decimal point.",
  };
  const ap: Record<CellKey, Override> = {};
  on(ap, ["armed/light/390", "armed/light/320", "armed/dark/390", "armed/dark/320"], conflict);
  for (const k of ["sheet/dark/390", "sheet/dark/320"]) ap[k] = { uncaptured: "Dark theme toggle missing at 320." };
  for (const k of ["apple-pay/light/390", "apple-pay/light/320", "apple-pay/dark/390", "apple-pay/dark/320"]) {
    ap[k] = { uncaptured: "Apple Pay needs Safari on an iPhone; the browser tool runs Chrome." };
  }
  await recordRun({
    featureId,
    phase: "auto-pay",
    verdict: "needs_human",
    createdAt: "2026-11-30T18:40:00.000Z",
    overrides: ap,
    reached: { sheet: { how: "real", detail: "tapped Add money as test payer" } },
  });

  // broken: a passing run whose dark/320 screenshot was deleted afterwards.
  const brokenDir = await recordRun({ featureId, phase: "broken", verdict: "pass", createdAt: "2026-11-28T09:30:00.000Z" });
  await fs.rm(path.join(brokenDir, "ready--dark--320.png"));

  // legacy: a one-line UI check, so the run lists whatever the reviewer captured.
  await recordRun({
    featureId,
    phase: "legacy",
    verdict: "pass",
    createdAt: "2026-11-20T12:00:00.000Z",
    cells: [{ state: "home", theme: "light", width: "1280" }],
  });
}

async function main(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-evidence-fixture-"));
  process.env.SPECMANAGER_PROJECT_DIR = root;
  await initProject(root);
  const f = await createFeature("Evidence fixture", root);
  await createDocument({ featureId: f.id, stage: "plan", title: "Evidence fixture plan", body: PLAN }, root);
  await seedTasks(f.id);
  await seedRuns(f.id);

  const board = await startBoardServer({ root, port: PORT });
  if (!board) throw new Error("the board did not start");
  const phases = ["spike", "copy", "redesign", "sheet", "auto-pay", "broken", "legacy"];
  console.log(`tmp project: ${root}`);
  console.log(`board: ${board.url}${board.port === PORT ? "" : ` (port ${PORT} was taken)`}`);
  for (const p of phases) {
    const note = p === SKIP ? "  (no UI check — the Build panel shows no entry)" : "";
    console.log(`  ${board.url}/#/evidence/${f.id}/${p}${note}`);
  }
  console.log(`  ${board.url}/#/evidence/${f.id}/redsign  (unknown phase)`);
  console.log("Ctrl-C to stop.");

  const stop = async (): Promise<void> => {
    await board.stop();
    await fs.rm(root, { recursive: true, force: true });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
