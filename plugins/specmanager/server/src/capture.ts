// The capture helper (R1, R2): one command captures a UI check's web matrix
// from the reviewer's `capture-list.json` with the Chrome already on the
// machine, headless, over the debugging pipe. Writes only into the list's
// folder: the PNGs, the contact sheets and `capture-report.json`.
//
// Usage: node dist/capture.js <capture-list.json> [--previous <dir>] [--assemble] [--only <a,b>] [--timeout <s>]
// Exit codes: 0 every cell captured · 1 some cells failed · 2 invalid list or
// a recorded run folder · 3 no Chrome, or it did not answer.

import fs from "node:fs";
import path from "node:path";

import { MANIFEST_FILE, readManifest } from "./core/ui-evidence.js";
import { CaptureRefused, parseCaptureArgs, type CaptureArgs } from "./capture/args.js";
import { ChromeUnavailable, findChrome, launchChrome } from "./capture/chrome.js";
import { compareCells, statesToView } from "./capture/compare.js";
import { parseCaptureList, type CaptureList } from "./capture/list.js";
import { filesToView, renderSheets, type SheetResult } from "./capture/render-sheets.js";
import { RUN_SECONDS, captureList, failAll, onlyStates, signIn, webListProblems, type CellResult } from "./capture/run.js";
import { captureMockups, namedScreens, type MockupResult } from "./capture/mockups.js";
import { REPORT_FILE, buildReport, reportTable, writeReport, type ReportPrevious } from "./capture/report.js";
import { parseEnvFile, scrub } from "./capture/secrets.js";
import { exemptByScreen } from "./capture/words.js";
import { preparePage } from "./capture/steps.js";

/** Read and check the list; every problem is a `CaptureRefused`. */
function readList(file: string): CaptureList {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new CaptureRefused(`cannot read the capture list ${file}: ${(err as Error).message}`);
  }
  try {
    return parseCaptureList(raw);
  } catch (err) {
    throw new CaptureRefused((err as Error).message);
  }
}

/** Options this build does not run yet; refused rather than ignored. */
function notBuilt(list: CaptureList, args: CaptureArgs): string[] {
  const out: string[] = [];
  if (args.assemble) out.push("--assemble");
  if (list.platform !== "web") out.push(`platform ${list.platform}`);
  return out;
}

/** Chrome's version in a run folder's `capture-report.json`, or null. */
function reportChrome(dir: string): string | null {
  try {
    const chrome = (JSON.parse(fs.readFileSync(path.join(dir, REPORT_FILE), "utf8")) as { chrome?: unknown }).chrome;
    return typeof chrome === "string" ? chrome : null;
  } catch {
    return null;
  }
}

/** Load the env file's values; a missing file is a refusal. */
function readEnv(list: CaptureList): Record<string, string> {
  if (!list.envFile) return {};
  try {
    return parseEnvFile(fs.readFileSync(list.envFile, "utf8"));
  } catch {
    throw new CaptureRefused(`cannot read the env file ${list.envFile}`);
  }
}

/** Check the Design doc file can be read before Chrome starts. */
function checkMockupsFile(list: CaptureList): void {
  if (!list.mockups) return;
  try {
    fs.accessSync(list.mockups.file, fs.constants.R_OK);
  } catch {
    throw new CaptureRefused(`cannot read the mockups file ${list.mockups.file}`);
  }
}

async function main(): Promise<number> {
  const started = Date.now();
  let secrets: string[] = [];
  const log = (line: string): void => void process.stdout.write(`${scrub(line, secrets)}\n`);
  const fail = (line: string): void => void process.stderr.write(`${scrub(line, secrets)}\n`);
  try {
    const args = parseCaptureArgs(process.argv.slice(2));
    const listFile = path.resolve(args.list);
    const dir = path.dirname(listFile);
    const full = readList(listFile);
    if (fs.existsSync(path.join(dir, MANIFEST_FILE))) {
      throw new CaptureRefused(`${dir} already holds ${MANIFEST_FILE}; a recorded run is never overwritten`);
    }
    const problems = [...webListProblems(full), ...notBuilt(full, args).map((x) => `${x} is not available in this build`)];
    if (problems.length) throw new CaptureRefused(`Invalid capture list: ${problems.join("; ")}`);
    let list: CaptureList;
    try {
      list = onlyStates(full, args.only);
    } catch (err) {
      throw new CaptureRefused((err as Error).message);
    }
    checkMockupsFile(list);
    const env = readEnv(list);
    secrets = Object.values(env);

    const chrome = findChrome(process.env, process.platform, fs.existsSync);
    if (chrome === null) throw new ChromeUnavailable("no Google Chrome or Chromium found; set CHROME_PATH");
    const browser = await launchChrome(chrome);
    let cells: CellResult[];
    let mockups: MockupResult[] = [];
    let sheets: SheetResult[] = [];
    const prevDir = args.previous === null ? null : path.resolve(args.previous);
    const prevManifest = prevDir === null ? null : await readManifest(prevDir);
    try {
      await preparePage(browser.page);
      const deadline = started + (args.timeout ?? RUN_SECONDS) * 1000;
      const ctx = { page: browser.page, baseUrl: list.baseUrl, env, deadline };
      try {
        await signIn(list, ctx, log);
        cells = await captureList(list, dir, ctx, log, list.mockups ? exemptByScreen(list.mockups.file) : undefined);
      } catch (err) {
        log(`  failed: ${(err as Error).message}`);
        cells = failAll(list, (err as Error).message);
      }
      if (list.mockups) mockups = await captureMockups(browser.page, list.mockups.file, namedScreens(list), dir, log);
      compareCells(cells, dir, prevDir, prevManifest);
      log("sheets");
      sheets = await renderSheets(browser.page, list, cells, dir, log);
    } finally {
      await browser.close();
    }
    const previous: ReportPrevious = { dir: prevDir, manifest: prevManifest !== null, chrome: prevDir === null ? null : reportChrome(prevDir) };
    const view = filesToView(statesToView(cells), sheets, cells);
    const report = buildReport(cells, mockups, browser.version, Date.now() - started, previous, view, sheets);
    writeReport(dir, report, secrets);
    for (const line of reportTable(report)) log(line);
    return [...cells, ...mockups].some((c) => c.error !== null) ? 1 : 0;
  } catch (err) {
    fail((err as Error).message);
    if (err instanceof CaptureRefused) return 2;
    if (err instanceof ChromeUnavailable) return 3;
    return 1;
  }
}

main().then((code) => process.exit(code));
