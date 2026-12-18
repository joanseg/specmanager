// The capture helper (R1, R2): one command captures a UI check's web matrix
// from the reviewer's `capture-list.json` with the Chrome already on the
// machine, headless, over the debugging pipe. Writes only into the list's
// folder: the PNGs, the contact sheets and `capture-report.json`.
//
// With --assemble nothing is captured: the PNGs already in the folder (by hand,
// or from simctl/adb for an ios or android list) are compared and sheeted.
//
// Usage: node dist/capture.js <capture-list.json> [--previous <dir>] [--assemble] [--only <a,b>] [--timeout <s>]
// Exit codes: 0 every cell captured · 1 some cells failed · 2 invalid list or
// a recorded run folder · 3 no Chrome, or it did not answer.
import fs from "node:fs";
import path from "node:path";
import { MANIFEST_FILE, readManifest } from "./core/ui-evidence.js";
import { CaptureRefused, parseCaptureArgs } from "./capture/args.js";
import { assembleCells, earlierReport } from "./capture/assemble.js";
import { ChromeUnavailable, findChrome, launchChrome } from "./capture/chrome.js";
import { compareCells, statesToView } from "./capture/compare.js";
import { parseCaptureList } from "./capture/list.js";
import { filesToView, renderSheets } from "./capture/render-sheets.js";
import { RUN_SECONDS, captureList, failAll, onlyStates, signIn, webListProblems } from "./capture/run.js";
import { captureMockups, namedScreens } from "./capture/mockups.js";
import { buildReport, reportTable, writeReport } from "./capture/report.js";
import { parseEnvFile, scrub } from "./capture/secrets.js";
import { exemptByScreen } from "./capture/words.js";
import { preparePage } from "./capture/steps.js";
/** Read and check the list; every problem is a `CaptureRefused`. */
function readList(file) {
    let raw;
    try {
        raw = JSON.parse(fs.readFileSync(file, "utf8"));
    }
    catch (err) {
        throw new CaptureRefused(`cannot read the capture list ${file}: ${err.message}`);
    }
    try {
        return parseCaptureList(raw);
    }
    catch (err) {
        throw new CaptureRefused(err.message);
    }
}
/** A native list is captured by `simctl` or `adb`; the helper only assembles it. */
function platformProblems(list, args) {
    if (list.platform === "web")
        return webListProblems(list);
    return args.assemble ? [] : [`a ${list.platform} list runs with --assemble`];
}
/** Load the env file's values; a missing file is a refusal. */
function readEnv(list) {
    if (!list.envFile)
        return {};
    try {
        return parseEnvFile(fs.readFileSync(list.envFile, "utf8"));
    }
    catch {
        throw new CaptureRefused(`cannot read the env file ${list.envFile}`);
    }
}
/** Check the Design doc file can be read before Chrome starts. */
function checkMockupsFile(list) {
    if (!list.mockups)
        return;
    try {
        fs.accessSync(list.mockups.file, fs.constants.R_OK);
    }
    catch {
        throw new CaptureRefused(`cannot read the mockups file ${list.mockups.file}`);
    }
}
/** Mockup tiles, then the comparison, then the sheets, in an open Chrome. */
async function tilesAndSheets(browser, list, dir, cells, compare, log) {
    const mockups = list.mockups ? await captureMockups(browser.page, list.mockups.file, namedScreens(list), dir, log) : [];
    compare(cells);
    log("sheets");
    return { mockups, sheets: await renderSheets(browser.page, list, cells, dir, log) };
}
/** Capture every web cell in Chrome, then the tiles and sheets. Throws `ChromeUnavailable` with no Chrome. */
async function capture(list, dir, env, deadline, compare, log) {
    const chrome = findChrome(process.env, process.platform, fs.existsSync);
    if (chrome === null)
        throw new ChromeUnavailable("no Google Chrome or Chromium found; set CHROME_PATH");
    const browser = await launchChrome(chrome);
    try {
        await preparePage(browser.page);
        const ctx = { page: browser.page, baseUrl: list.baseUrl, env, deadline };
        let cells;
        try {
            await signIn(list, ctx, log);
            cells = await captureList(list, dir, ctx, log, list.mockups ? exemptByScreen(list.mockups.file) : undefined);
        }
        catch (err) {
            log(`  failed: ${err.message}`);
            cells = failAll(list, err.message);
        }
        return { cells, ...(await tilesAndSheets(browser, list, dir, cells, compare, log)), chrome: browser.version };
    }
    finally {
        await browser.close();
    }
}
/** Compare the PNGs already in `dir`; with Chrome, add the tiles and sheets. Never exits 3. */
async function assemble(list, dir, compare, log) {
    const earlier = earlierReport(dir);
    const cells = assembleCells(list, dir, earlier);
    log(`assemble: ${cells.filter((c) => c.error === null).length} of ${cells.length} cell PNGs found`);
    const chrome = findChrome(process.env, process.platform, fs.existsSync);
    let browser = null;
    if (chrome !== null) {
        try {
            browser = await launchChrome(chrome);
        }
        catch (err) {
            log(`  ${err.message}`);
        }
    }
    if (browser === null) {
        log("no Chrome: compared only; no mockup tiles or sheets");
        compare(cells);
        return { cells, mockups: [], sheets: [], chrome: earlier?.chrome ?? "no Chrome" };
    }
    try {
        await preparePage(browser.page);
        return { cells, ...(await tilesAndSheets(browser, list, dir, cells, compare, log)), chrome: browser.version };
    }
    finally {
        await browser.close();
    }
}
async function main() {
    const started = Date.now();
    let secrets = [];
    const log = (line) => void process.stdout.write(`${scrub(line, secrets)}\n`);
    const fail = (line) => void process.stderr.write(`${scrub(line, secrets)}\n`);
    try {
        const args = parseCaptureArgs(process.argv.slice(2));
        const listFile = path.resolve(args.list);
        const dir = path.dirname(listFile);
        const full = readList(listFile);
        if (fs.existsSync(path.join(dir, MANIFEST_FILE))) {
            throw new CaptureRefused(`${dir} already holds ${MANIFEST_FILE}; a recorded run is never overwritten`);
        }
        const problems = platformProblems(full, args);
        if (problems.length)
            throw new CaptureRefused(`Invalid capture list: ${problems.join("; ")}`);
        let list;
        try {
            list = onlyStates(full, args.only);
        }
        catch (err) {
            throw new CaptureRefused(err.message);
        }
        checkMockupsFile(list);
        const env = readEnv(list);
        secrets = Object.values(env);
        const prevDir = args.previous === null ? null : path.resolve(args.previous);
        const prevManifest = prevDir === null ? null : await readManifest(prevDir);
        const compare = (cells) => compareCells(cells, dir, prevDir, prevManifest);
        const run = args.assemble
            ? await assemble(list, dir, compare, log)
            : await capture(list, dir, env, started + (args.timeout ?? RUN_SECONDS) * 1000, compare, log);
        const { cells, mockups, sheets } = run;
        const previous = { dir: prevDir, manifest: prevManifest !== null, chrome: prevDir === null ? null : (earlierReport(prevDir)?.chrome ?? null) };
        const view = filesToView(statesToView(cells), sheets, cells);
        const report = buildReport(cells, mockups, run.chrome, Date.now() - started, previous, view, sheets);
        writeReport(dir, report, secrets);
        for (const line of reportTable(report))
            log(line);
        return [...cells, ...mockups].some((c) => c.error !== null) ? 1 : 0;
    }
    catch (err) {
        fail(err.message);
        if (err instanceof CaptureRefused)
            return 2;
        if (err instanceof ChromeUnavailable)
            return 3;
        return 1;
    }
}
main().then((code) => process.exit(code));
