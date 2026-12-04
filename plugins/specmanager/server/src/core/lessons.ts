// Project lessons, parsed on demand from walkthroughs (R16, R17) — no store of
// their own. Each walkthrough's `## Lessons learned` → `### Project lessons`
// holds one top-level bullet per lesson in the canonical format
// (docs/agent-snippets/project-lesson.md):
//   - **<title>** · <YYYY-MM-DD> · <repo> · `<path>`[, `<path>`…] — <one fact>
// A bullet that doesn't fit is reported in `malformed` and never matched.

import { listDocuments } from "./documents.js";
import { projectRoot } from "./paths.js";

export interface Lesson {
  docId: string;
  featureId: string;
  title: string;
  date: string;
  repo: string;
  paths: string[];
  text: string;
}

export interface MalformedLesson {
  docId: string;
  line: string;
}

export interface LessonList {
  lessons: Lesson[];
  malformed: MalformedLesson[];
}

const ENTRY_RE =
  /^- \*\*(.+?)\*\* · (\d{4}-\d{2}-\d{2}) · (\S+) · (`[^`]+`(?:, `[^`]+`)*) — (.+)$/;
const PATH_RE = /`([^`]+)`/g;

/** The top-level bullets under `## Lessons learned` → `### Project lessons`, fenced code skipped. */
export function projectLessonBullets(body: string): string[] {
  const bullets: string[] = [];
  let inLessons = false;
  let inProject = false;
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
      inProject = false;
      continue;
    }
    if (/^#{1,3} /.test(line)) {
      inProject = inLessons && /^### Project lessons\s*$/i.test(line);
      continue;
    }
    if (inProject && line.startsWith("- ")) bullets.push(line);
  }
  return bullets;
}

/** One canonical lesson bullet, or null when it doesn't fit the format. */
export function parseLessonLine(
  line: string,
  docId: string,
  featureId: string
): Lesson | null {
  const m = ENTRY_RE.exec(line);
  if (!m) return null;
  const [, title, date, repo, pathList, text] = m;
  const paths = [...pathList!.matchAll(PATH_RE)].map((p) => p[1]!.trim());
  return { docId, featureId, title: title!.trim(), date: date!, repo: repo!, paths, text: text!.trim() };
}

/** Every project lesson across all walkthroughs, newest first (date, then doc id). */
export async function listLessons(root = projectRoot()): Promise<LessonList> {
  const docs = await listDocuments({ stage: "walkthrough" }, root);
  const lessons: Lesson[] = [];
  const malformed: MalformedLesson[] = [];
  for (const doc of docs) {
    const { id, featureId } = doc.frontmatter;
    for (const line of projectLessonBullets(doc.body)) {
      const lesson = parseLessonLine(line, id, featureId);
      if (lesson) lessons.push(lesson);
      else malformed.push({ docId: id, line });
    }
  }
  lessons.sort((a, b) => b.date.localeCompare(a.date) || a.docId.localeCompare(b.docId));
  return { lessons, malformed };
}
