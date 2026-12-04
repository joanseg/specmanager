// Upstream lessons (R22): a feature's `### SpecManager lessons`, scrubbed of
// anything that names the project, drafted as an issue for the plugin repo.
// The scrub is a best effort; `leaks` lists known names still present, and a
// non-empty `leaks` blocks the send. The owner's preview is the last check.

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listDocuments } from "./documents.js";
import { findFeatureById } from "./features.js";
import { parseLessonLine } from "./lessons.js";
import { projectRoot } from "./paths.js";
import { scanDeclaredRepos } from "./repos.js";
import { readTasksMeta, setUpstreamLessons } from "./tasks.js";
import { nowIso } from "./ids.js";
import { UpstreamOutcome, UpstreamRecord } from "./types.js";

export interface UpstreamDraft {
  repo: string | null;
  already: UpstreamRecord | null;
  title: string;
  body: string;
  count: number;
  leaks: string[];
}

const PATH = "<path>";
const NAME = "<name>";
const URL_RE = /\b(?:https?|ftp):\/\/[^\s`<>)\]]+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LEAD = /^[(\["'*_]+/;
const TRAIL = /[)\]"'*_.,;:!?]+$/;
const KEEP_NAMES = new Set(["specmanager", "claude", "claude code"]);
const MIN_NAME = 3;

/** The top-level bullets under `## Lessons learned` → `### SpecManager lessons`, fenced code skipped. */
export function specManagerLessonBullets(body: string): string[] {
  const bullets: string[] = [];
  let inLessons = false;
  let inTool = false;
  let inFence = false;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (/^## /.test(line)) {
      inLessons = /^## Lessons learned\s*$/i.test(line);
      inTool = false;
      continue;
    }
    if (/^#{1,3} /.test(line)) {
      inTool = inLessons && /^### SpecManager lessons\s*$/i.test(line);
      continue;
    }
    if (inTool && line.startsWith("- ")) bullets.push(line);
  }
  return bullets;
}

function isPathLike(token: string): boolean {
  if (/^(?:\p{L}\.)+\p{L}$/u.test(token)) return false; // e.g, i.e
  return token.includes("/") || /[\w-]\.[A-Za-z][A-Za-z0-9]{0,4}$/.test(token);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function nameRe(name: string, flags: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(name)}(?![\\p{L}\\p{N}_])`, flags);
}

function replacePathTokens(text: string): string {
  return text
    .split(/(\s+)/)
    .map((word) => {
      const lead = LEAD.exec(word)?.[0] ?? "";
      const trail = TRAIL.exec(word.slice(lead.length))?.[0] ?? "";
      const core = word.slice(lead.length, word.length - trail.length);
      if (!core || core === PATH || core === NAME || !isPathLike(core)) return word;
      return lead + PATH + trail;
    })
    .join("");
}

/** Replace backticks, URLs, emails, path-like tokens and known names with placeholders. */
export function scrubLesson(line: string, names: string[]): string {
  let out = line
    .replace(/`([^`]*)`/g, (_, inner: string) => (isPathLike(inner) ? PATH : NAME))
    .replace(URL_RE, PATH)
    .replace(EMAIL_RE, NAME);
  out = replacePathTokens(out);
  for (const name of names) out = out.replace(nameRe(name, "giu"), NAME);
  return out;
}

/** Known names still present in `text`: names, emails, URLs and title words. */
export function findLeaks(text: string, names: string[], titleWords: string[]): string[] {
  const leaks = new Set<string>();
  for (const name of names) if (nameRe(name, "iu").test(text)) leaks.add(name);
  for (const word of titleWords) if (nameRe(word, "u").test(text)) leaks.add(word);
  for (const m of text.matchAll(URL_RE)) leaks.add(m[0]);
  for (const m of text.matchAll(EMAIL_RE)) leaks.add(m[0]);
  return [...leaks];
}

/** Capitalised title words that may be product names (e.g. "Pesso"), not acronyms. */
function significantTitleWords(title: string): string[] {
  const words = title.match(/\p{Lu}[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words)].filter(
    (w) => w.length >= 4 && w !== w.toUpperCase() && !KEEP_NAMES.has(w.toLowerCase())
  );
}

/** The plugin repo URL from `.claude-plugin/plugin.json` `repository`, or null when absent. */
export async function pluginRepository(): Promise<string | null> {
  const here = path.dirname(fileURLToPath(import.meta.url)); // .../server/dist/core
  const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT ?? path.resolve(here, "../../..");
  try {
    const raw = await fs.readFile(path.join(pluginRoot, ".claude-plugin", "plugin.json"), "utf8");
    const repo = JSON.parse(raw).repository;
    if (typeof repo === "string") return repo;
    if (repo && typeof repo.url === "string") return repo.url;
    return null;
  } catch {
    return null;
  }
}

/** The feature's recorded upstream outcome (`meta.upstreamLessons`), or null. */
export async function readUpstreamRecord(
  featureId: string,
  root = projectRoot()
): Promise<UpstreamRecord | null> {
  return (await readTasksMeta(featureId, root)).upstreamLessons ?? null;
}

/**
 * Record the outcome of offering the lessons upstream, once per feature (R22, R23):
 * `sent` needs the created issue's `issueUrl`; `declined` and `unavailable` take none.
 */
export async function recordUpstream(
  featureId: string,
  input: { outcome: UpstreamOutcome; issueUrl?: string },
  root = projectRoot()
): Promise<UpstreamRecord> {
  if (!(await findFeatureById(featureId, root))) throw new Error(`feature not found: ${featureId}`);
  if (input.outcome === "sent" && !input.issueUrl) throw new Error("issueUrl is required when outcome is sent");
  if (input.outcome !== "sent" && input.issueUrl) throw new Error(`issueUrl is only recorded when outcome is sent`);
  const record: UpstreamRecord = { outcome: input.outcome, at: nowIso() };
  if (input.issueUrl) record.issueUrl = input.issueUrl;
  return setUpstreamLessons(featureId, record, root);
}

/** Draft the upstream issue for a feature's SpecManager lessons; `text` re-checks an owner edit. */
export async function draftUpstream(
  featureId: string,
  text?: string,
  root = projectRoot()
): Promise<UpstreamDraft> {
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`feature not found: ${featureId}`);
  const docs = await listDocuments({ featureId, stage: "walkthrough" }, root);
  const bullets = docs.flatMap((d) => specManagerLessonBullets(d.body));
  const lessonTags = docs.flatMap((d) =>
    (d.body.match(/^- \*\*.+$/gm) ?? [])
      .map((l) => parseLessonLine(l, d.frontmatter.id, featureId)?.repo)
      .filter((r): r is string => !!r)
  );
  const repos = (await scanDeclaredRepos(root)).map((r) => r.name);
  const names = [...new Set([feature.title, feature.slug, feature.id, ...repos, ...lessonTags, path.basename(root)])]
    .filter((n) => n.length >= MIN_NAME && !KEEP_NAMES.has(n.toLowerCase()))
    .sort((a, b) => b.length - a.length);
  const body = text ?? bullets.map((b) => scrubLesson(b, names)).join("\n");
  return {
    repo: await pluginRepository(),
    already: await readUpstreamRecord(featureId, root),
    title: `Lessons from a SpecManager build (${bullets.length} ${bullets.length === 1 ? "item" : "items"})`,
    body,
    count: bullets.length,
    leaks: findLeaks(body, names, significantTitleWords(feature.title)),
  };
}
