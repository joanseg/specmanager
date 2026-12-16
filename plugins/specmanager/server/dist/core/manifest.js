import fs from "node:fs/promises";
import { manifestPath, projectRoot } from "./paths.js";
import { listFeatures } from "./features.js";
import { listDocuments } from "./documents.js";
import { listTasks, readTasksMeta } from "./tasks.js";
import { rollupPhases } from "./phases.js";
import { DEFAULT_PHASE } from "./types.js";
import { listResearchDocs, listStudies } from "./research.js";
import { listProducts } from "./growth.js";
export async function buildManifest(root = projectRoot()) {
    const features = await listFeatures(root);
    const out = { generatedAt: new Date().toISOString(), features: [] };
    for (const f of features) {
        const docs = await listDocuments({ featureId: f.id }, root);
        const tasks = await listTasks(f.id, root);
        const counts = { todo: 0, in_progress: 0, done: 0, blocked: 0, total: tasks.length };
        for (const t of tasks)
            counts[t.status]++;
        const phaseRollup = rollupPhases(tasks, (await readTasksMeta(f.id, root)).phases);
        // Map phase-name → walkthrough doc (if one exists for that phase).
        const walkthroughByPhase = new Map();
        for (const d of docs) {
            if (d.frontmatter.stage !== "walkthrough")
                continue;
            const phase = d.frontmatter.phase ?? DEFAULT_PHASE;
            walkthroughByPhase.set(phase, {
                id: d.frontmatter.id,
                status: d.frontmatter.status,
                stale: d.frontmatter.stale,
            });
        }
        const phases = phaseRollup.map((p) => {
            const wt = walkthroughByPhase.get(p.name) ?? null;
            return {
                ...p,
                walkthroughId: wt?.id ?? null,
                walkthroughStatus: wt?.status ?? null,
                walkthroughStale: wt ? wt.stale : null,
            };
        });
        out.features.push({
            id: f.id,
            slug: f.slug,
            title: f.title,
            currentStage: f.currentStage,
            ...(f.origin ? { origin: f.origin } : {}),
            documents: docs.map((d) => ({
                id: d.frontmatter.id,
                stage: d.frontmatter.stage,
                status: d.frontmatter.status,
                stale: d.frontmatter.stale,
                version: d.frontmatter.version,
                title: d.frontmatter.title,
                ...(d.frontmatter.phase ? { phase: d.frontmatter.phase } : {}),
                ...(d.frontmatter.kind ? { kind: d.frontmatter.kind } : {}),
            })),
            tasks: counts,
            phases,
        });
    }
    const studies = await buildStudyEntries(root);
    if (studies.length > 0)
        out.studies = studies;
    const products = (await listProducts(root)).map(({ id, slug, title, code }) => ({ id, slug, title, code }));
    if (products.length > 0)
        out.products = products;
    return out;
}
/** Study summaries re-derived from study.json and research doc frontmatter. */
async function buildStudyEntries(root) {
    const entries = [];
    for (const s of await listStudies(root)) {
        const docs = await listResearchDocs(s.id, root);
        entries.push({
            id: s.id,
            slug: s.slug,
            title: s.title,
            documents: docs.map(({ frontmatter: d }) => ({
                id: d.id,
                kind: d.kind,
                ...(d.docType !== undefined ? { docType: d.docType } : {}),
                title: d.title,
                version: d.version,
            })),
        });
    }
    return entries;
}
export async function writeManifest(root = projectRoot()) {
    const m = await buildManifest(root);
    await fs.writeFile(manifestPath(root), JSON.stringify(m, null, 2), "utf8");
    return m;
}
