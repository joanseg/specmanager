import path from "node:path";
import { kebabSlug } from "./spec-slice.js";
export function projectRoot() {
    const root = process.env.SPECMANAGER_PROJECT_DIR ?? process.env.CLAUDE_PROJECT_DIR;
    if (!root) {
        throw new Error("SPECMANAGER_PROJECT_DIR (or CLAUDE_PROJECT_DIR) is not set — cannot locate .claude/specs/");
    }
    return path.resolve(root);
}
export function specsDir(root = projectRoot()) {
    return path.join(root, ".claude", "specs");
}
export function featuresDir(root = projectRoot()) {
    return path.join(specsDir(root), "features");
}
export function featureDir(slug, root = projectRoot()) {
    return path.join(featuresDir(root), slug);
}
export function researchDir(root = projectRoot()) {
    return path.join(specsDir(root), "research");
}
export function studyDir(slug, root = projectRoot()) {
    return path.join(researchDir(root), slug);
}
export function studyNotesDir(slug, root = projectRoot()) {
    return path.join(studyDir(slug, root), "notes");
}
export function studyDocsDir(slug, root = projectRoot()) {
    return path.join(studyDir(slug, root), "docs");
}
export function growthDir(root = projectRoot()) {
    return path.join(specsDir(root), "growth");
}
export function productDir(slug, root = projectRoot()) {
    return path.join(growthDir(root), slug);
}
export function productPlaysDir(slug, root = projectRoot()) {
    return path.join(productDir(slug, root), "plays");
}
export function productNotesDir(slug, root = projectRoot()) {
    return path.join(productDir(slug, root), "notes");
}
export function productDigestsDir(slug, root = projectRoot()) {
    return path.join(productDir(slug, root), "digests");
}
/** A product's one voice file. */
export function productVoiceFile(slug, root = projectRoot()) {
    return path.join(productDir(slug, root), "voice.md");
}
export function reposDir(root = projectRoot()) {
    return path.join(root, "repos");
}
export function repoDir(name, root = projectRoot()) {
    return path.join(reposDir(root), name);
}
export function manifestPath(root = projectRoot()) {
    return path.join(specsDir(root), "manifest.json");
}
export function claudeMdPath(root = projectRoot()) {
    return path.join(root, "CLAUDE.md");
}
export function designMdPath(root = projectRoot()) {
    return path.join(root, "docs", "DESIGN.md");
}
export const STAGES = [
    "prd",
    "architecture",
    "design",
    "plan",
    "walkthrough",
];
export function stageDir(slug, stage, root = projectRoot()) {
    const map = {
        prd: "prd",
        architecture: "architecture",
        design: "design",
        plan: "plan",
        walkthrough: "walkthroughs",
    };
    return path.join(featureDir(slug, root), map[stage]);
}
/** UI check evidence for one phase: `walkthroughs/evidence/<phase-slug>`; run folders `r<n>` live under it. */
export function evidenceDir(slug, phase, root = projectRoot()) {
    return path.join(stageDir(slug, "walkthrough", root), "evidence", kebabSlug(phase));
}
