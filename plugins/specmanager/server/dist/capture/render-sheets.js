// Render each state's contact sheet in Chrome (R14): the cell PNGs and the
// mockup tile embedded as data URIs, set with `Page.setDocumentContent` and
// screenshot at scale factor 1 into `sheet--<state>.png`.
import fs from "node:fs";
import path from "node:path";
import { LOOK_STATUSES } from "./compare.js";
import { mockupFileName } from "./list.js";
import { cellLabel, mockupLabel, pngDimensions, sheetHtml, sheetLayout } from "./sheet.js";
import { evaluate } from "./steps.js";
/** A tile for `file` in `dir`, or null when the file is absent or not a PNG. */
function tileFor(dir, file, label) {
    try {
        return { file, label, ...pngDimensions(fs.readFileSync(path.join(dir, file))) };
    }
    catch {
        return null;
    }
}
/** Each state's sheet plans, from the PNGs in `dir`. A state with no cell PNG has none. */
export function statePlans(list, cells, dir) {
    return list.states.map((s) => {
        const mockup = typeof s.mockup === "number" ? tileFor(dir, mockupFileName(s.mockup), mockupLabel(s.mockup)) : null;
        const rows = list.themes.map((theme) => ({
            theme,
            tiles: cells
                .filter((c) => c.state === s.id && c.theme === theme && c.error === null)
                .map((c) => tileFor(dir, c.file, cellLabel(c.theme, c.width, c.status)))
                .filter((t) => t !== null),
        }));
        return { state: s.id, plans: sheetLayout(s.id, mockup, rows) };
    });
}
/** Draw `plan` in the page and save it in `dir`. */
async function renderOne(page, plan, dir) {
    const uri = (file) => `data:image/png;base64,${fs.readFileSync(path.join(dir, file)).toString("base64")}`;
    await page.send("Page.navigate", { url: "about:blank" });
    await page.send("Emulation.setDeviceMetricsOverride", { width: plan.width, height: plan.height, deviceScaleFactor: 1, mobile: false });
    const tree = await page.send("Page.getFrameTree");
    const frameId = String(tree.frameTree.frame.id);
    await page.send("Page.setDocumentContent", { frameId, html: sheetHtml(plan, uri) });
    await evaluate(page, "Promise.all([...document.images].map((i) => i.decode()))");
    const clip = { x: 0, y: 0, width: plan.width, height: plan.height, scale: 1 };
    const r = await page.send("Page.captureScreenshot", { format: "png", clip });
    fs.writeFileSync(path.join(dir, plan.file), Buffer.from(String(r.data), "base64"));
}
/** Render every state's sheets into `dir`. A failed sheet is reported; the rest go on. */
export async function renderSheets(page, list, cells, dir, log) {
    const out = [];
    for (const { state, plans } of statePlans(list, cells, dir)) {
        for (const plan of plans) {
            const result = { state, file: plan.file, theme: plan.theme, width: plan.width, height: plan.height, scale: plan.scale, error: null };
            out.push(result);
            try {
                await renderOne(page, plan, dir);
            }
            catch (err) {
                result.error = err.message;
                log(`  ${plan.file} failed: ${result.error}`);
            }
        }
    }
    return out;
}
/**
 * The files the reviewer must view (R10) for `states`: their written sheets,
 * or, for a state with none, its captured cell PNGs that need a look.
 */
export function filesToView(states, sheets, cells) {
    const needsLook = (c) => c.status !== null && LOOK_STATUSES.includes(c.status);
    return states.flatMap((s) => {
        const written = sheets.filter((x) => x.state === s && x.error === null).map((x) => x.file);
        if (written.length)
            return written;
        return cells.filter((c) => c.state === s && c.error === null && needsLook(c)).map((c) => c.file);
    });
}
