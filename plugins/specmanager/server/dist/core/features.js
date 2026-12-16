import fs from "node:fs/promises";
import path from "node:path";
import { FeatureSchema } from "./types.js";
import { featureDir, featuresDir, projectRoot, specsDir, stageDir, STAGES } from "./paths.js";
import { featureId, nowIso, slugify } from "./ids.js";
import { events } from "./events.js";
async function ensureDir(p) {
    await fs.mkdir(p, { recursive: true });
}
export const EVIDENCE_IGNORE_LINE = "features/*/walkthroughs/evidence/";
export async function ensureSpecsRoot(root = projectRoot()) {
    await ensureDir(specsDir(root));
    await ensureDir(featuresDir(root));
    // Keep transient caches (Stop-gate iteration counters) and UI evidence PNGs out of git.
    const ignorePath = path.join(specsDir(root), ".gitignore");
    const current = await fs.readFile(ignorePath, "utf8").catch(() => null);
    if (current === null) {
        await fs.writeFile(ignorePath, `.cache/\n${EVIDENCE_IGNORE_LINE}\n`, "utf8");
        return;
    }
    if (current.split(/\r?\n/).some((l) => l.trim() === EVIDENCE_IGNORE_LINE))
        return;
    const sep = current === "" || current.endsWith("\n") ? "" : "\n";
    await fs.appendFile(ignorePath, `${sep}${EVIDENCE_IGNORE_LINE}\n`, "utf8");
}
export async function listFeatures(root = projectRoot()) {
    await ensureSpecsRoot(root);
    const slugs = await fs.readdir(featuresDir(root)).catch(() => []);
    const features = [];
    for (const slug of slugs) {
        const fpath = path.join(featureDir(slug, root), "feature.json");
        try {
            const raw = await fs.readFile(fpath, "utf8");
            features.push(FeatureSchema.parse(JSON.parse(raw)));
        }
        catch {
            // skip malformed entries
        }
    }
    features.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return features;
}
export async function readFeature(slug, root = projectRoot()) {
    const raw = await fs.readFile(path.join(featureDir(slug, root), "feature.json"), "utf8");
    return FeatureSchema.parse(JSON.parse(raw));
}
export async function findFeatureById(id, root = projectRoot()) {
    const list = await listFeatures(root);
    return list.find((f) => f.id === id) ?? null;
}
/** Overwrite a feature's `feature.json`. */
export async function writeFeature(feature, root = projectRoot()) {
    const clean = FeatureSchema.parse(feature);
    await fs.writeFile(path.join(featureDir(clean.slug, root), "feature.json"), JSON.stringify(clean, null, 2), "utf8");
}
/** First of `base`, `base-2`, `base-3`… with no entry `<slug><ext>` under `parentDir`. */
export async function uniqueSlug(base, parentDir, ext = "") {
    let slug = base;
    let n = 2;
    while (true) {
        const exists = await fs
            .stat(path.join(parentDir, slug + ext))
            .then(() => true)
            .catch(() => false);
        if (!exists)
            return slug;
        slug = `${base}-${n++}`;
    }
}
/** Create a feature folder; `origin` records a research-study or growth-gap handoff on `feature.json`. */
export async function createFeature(title, root = projectRoot(), opts = {}) {
    await ensureSpecsRoot(root);
    const base = slugify(title);
    const slug = await uniqueSlug(base, featuresDir(root));
    const dir = featureDir(slug, root);
    await ensureDir(dir);
    for (const s of STAGES)
        await ensureDir(stageDir(slug, s, root));
    const feature = {
        id: featureId(slug),
        slug,
        title,
        currentStage: "prd",
        ...(opts.origin ? { origin: opts.origin } : {}),
        createdAt: nowIso(),
    };
    await fs.writeFile(path.join(dir, "feature.json"), JSON.stringify(feature, null, 2), "utf8");
    events.emit({ type: "feature.created", featureId: feature.id });
    return feature;
}
