import fs from "node:fs/promises";
import { manifestPath, projectRoot } from "./paths.js";
import { listFeatures } from "./features.js";
import { listDocuments } from "./documents.js";
import { listTasks, readTasksMeta } from "./tasks.js";
import { PhaseDescriptor, rollupPhases } from "./phases.js";
import { DEFAULT_PHASE, FeatureOrigin } from "./types.js";
import { listResearchDocs, listStudies } from "./research.js";
import { listProducts } from "./growth.js";

export interface PhaseManifestEntry extends PhaseDescriptor {
  walkthroughId: string | null;
  walkthroughStatus: "draft" | "approved" | null;
  walkthroughStale: boolean | null;
}

export interface StudyManifestEntry {
  id: string;
  slug: string;
  title: string;
  documents: Array<{ id: string; kind: string; docType?: string; title: string; version: number }>;
}

export interface ProductManifestEntry {
  id: string;
  slug: string;
  title: string;
  code: string;
}

export interface Manifest {
  generatedAt: string;
  features: Array<{
    id: string;
    slug: string;
    title: string;
    currentStage: string;
    origin?: FeatureOrigin;
    documents: Array<{
      id: string;
      stage: string;
      status: string;
      stale: boolean;
      version: number;
      title: string;
      phase?: string;
      kind?: string;
    }>;
    tasks: { todo: number; in_progress: number; done: number; blocked: number; total: number };
    phases: PhaseManifestEntry[];
  }>;
  studies?: StudyManifestEntry[];
  products?: ProductManifestEntry[];
}

export async function buildManifest(root = projectRoot()): Promise<Manifest> {
  const features = await listFeatures(root);
  const out: Manifest = { generatedAt: new Date().toISOString(), features: [] };
  for (const f of features) {
    const docs = await listDocuments({ featureId: f.id }, root);
    const tasks = await listTasks(f.id, root);
    const counts = { todo: 0, in_progress: 0, done: 0, blocked: 0, total: tasks.length };
    for (const t of tasks) counts[t.status]++;
    const phaseRollup = rollupPhases(tasks, (await readTasksMeta(f.id, root)).phases);
    // Map phase-name → walkthrough doc (if one exists for that phase).
    const walkthroughByPhase = new Map<
      string,
      { id: string; status: "draft" | "approved"; stale: boolean }
    >();
    for (const d of docs) {
      if (d.frontmatter.stage !== "walkthrough") continue;
      const phase = d.frontmatter.phase ?? DEFAULT_PHASE;
      walkthroughByPhase.set(phase, {
        id: d.frontmatter.id,
        status: d.frontmatter.status,
        stale: d.frontmatter.stale,
      });
    }
    const phases: PhaseManifestEntry[] = phaseRollup.map((p) => {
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
  if (studies.length > 0) out.studies = studies;
  const products = (await listProducts(root)).map(({ id, slug, title, code }) => ({ id, slug, title, code }));
  if (products.length > 0) out.products = products;
  return out;
}

/** Study summaries re-derived from study.json and research doc frontmatter. */
async function buildStudyEntries(root: string): Promise<StudyManifestEntry[]> {
  const entries: StudyManifestEntry[] = [];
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

export async function writeManifest(root = projectRoot()): Promise<Manifest> {
  const m = await buildManifest(root);
  await fs.writeFile(manifestPath(root), JSON.stringify(m, null, 2), "utf8");
  return m;
}
