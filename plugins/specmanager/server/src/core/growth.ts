import fs from "node:fs/promises";
import path from "node:path";
import {
  DATA_SOURCES,
  DataSourceState,
  DataSourceSummary,
  GROWTH_AREAS,
  GROWTH_HISTORY_CAP,
  GrowthArea,
  Feature,
  GeneratedBy,
  GrowthDocFrontmatterSchema,
  GrowthDocKind,
  GrowthDocRecord,
  PendingShip,
  PendingShipSchema,
  PlayRecord,
  ProductProfile,
  ProductProfileSchema,
  Scorecard,
  ScorecardChannel,
  ScorecardSchema,
  SEARCH_SOURCE_IDS,
  SURFACE_IDS,
} from "./types.js";
import {
  growthDir,
  productDigestsDir,
  productDir,
  productNotesDir,
  productPlaysDir,
  productVoiceFile,
  projectRoot,
} from "./paths.js";
import { nowIso, slugify } from "./ids.js";
import { createFeature, ensureSpecsRoot, listFeatures, uniqueSlug } from "./features.js";
import { events } from "./events.js";
import { readDoc, writeDoc } from "./frontmatter.js";
import { hasBody, isMeasureDue, listPlays, playSummary, PlaySummary } from "./plays.js";

/** Product id for a growth slug. */
export function productId(slug: string): string {
  return `product-${slug}`;
}

/** Slug of a product id; throws on anything else. */
export function productSlug(id: string): string {
  if (!id.startsWith("product-")) throw new Error(`Not a product id: ${id}`);
  return id.slice("product-".length);
}

export function productProfileFile(slug: string, root = projectRoot()): string {
  return path.join(productDir(slug, root), "profile.json");
}

export function productScorecardFile(slug: string, root = projectRoot()): string {
  return path.join(productDir(slug, root), "scorecard.json");
}

/** `growth/pending.json`: shipped features waiting for a product. */
export function growthPendingFile(root = projectRoot()): string {
  return path.join(growthDir(root), "pending.json");
}

const RESERVED_SLUGS = new Set(["init"]);
const CODE_RE = /^[A-Z]{2,4}$/;

/** Default 2–4 capital code: initials of a multi-word title, else its first three letters. */
export function defaultProductCode(title: string): string {
  const words = title.toUpperCase().replace(/[^A-Z]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const initials = words.map((w) => w[0]).join("").slice(0, 4);
  const code = initials.length >= 2 ? initials : (words[0] ?? "").slice(0, 3);
  if (!CODE_RE.test(code)) throw new Error(`Cannot derive a 2–4 capital code from "${title}"; pass one`);
  return code;
}

/**
 * Create `growth/<slug>/profile.json` (unaudited) and an empty `scorecard.json`.
 * `repos` are paths, absolute or relative to the project root; the slug `init` is refused.
 */
export async function createProduct(
  input: { title: string; site: string; repos: string[]; code?: string },
  root = projectRoot()
): Promise<ProductProfile> {
  const base = slugify(input.title);
  if (RESERVED_SLUGS.has(base)) throw new Error(`The product name "${input.title}" is reserved; pick another`);
  const code = input.code ?? defaultProductCode(input.title);
  if (!CODE_RE.test(code)) throw new Error(`Product code must be 2–4 capital letters, got "${code}"`);

  await ensureSpecsRoot(root);
  await fs.mkdir(growthDir(root), { recursive: true });
  const slug = await uniqueSlug(base, growthDir(root));
  await fs.mkdir(productPlaysDir(slug, root), { recursive: true });

  const profile = ProductProfileSchema.parse({
    id: productId(slug),
    slug,
    title: input.title,
    code,
    site: input.site,
    repos: input.repos.map((p) => {
      const abs = path.resolve(root, p);
      return { name: path.basename(abs), sourcePath: path.relative(path.dirname(root), abs) };
    }),
    createdAt: nowIso(),
  });
  const scorecard = ScorecardSchema.parse({ productId: profile.id });
  await fs.writeFile(productProfileFile(slug, root), JSON.stringify(profile, null, 2), "utf8");
  await fs.writeFile(productScorecardFile(slug, root), JSON.stringify(scorecard, null, 2), "utf8");
  events.emit({ type: "product.created", productId: profile.id });
  return profile;
}

/** All products, oldest first; a malformed profile.json is skipped with a stderr warning. */
export async function listProducts(root = projectRoot()): Promise<ProductProfile[]> {
  const entries = await fs.readdir(growthDir(root), { withFileTypes: true }).catch(() => []);
  const products: ProductProfile[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const file = productProfileFile(entry.name, root);
    const raw = await fs.readFile(file, "utf8").catch(() => null);
    if (raw === null) continue;
    try {
      products.push(ProductProfileSchema.parse(JSON.parse(raw)));
    } catch (err) {
      console.error(`specmanager: skipping malformed ${file}: ${(err as Error).message}`);
    }
  }
  products.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return products;
}

/** Read one product's profile by id. */
export async function readProduct(id: string, root = projectRoot()): Promise<ProductProfile> {
  const slug = productSlug(id);
  const raw = await fs.readFile(productProfileFile(slug, root), "utf8").catch(() => null);
  if (raw === null) throw new Error(`Product not found: ${id}`);
  return ProductProfileSchema.parse(JSON.parse(raw));
}

/** Read one product's scorecard; a missing file reads as an empty scorecard. */
export async function readScorecard(id: string, root = projectRoot()): Promise<Scorecard> {
  const raw = await fs.readFile(productScorecardFile(productSlug(id), root), "utf8").catch(() => null);
  if (raw === null) return ScorecardSchema.parse({ productId: id });
  return ScorecardSchema.parse(JSON.parse(raw));
}

export type ChannelState = "missing" | "present" | "connected" | "active";

/** A channel counts as active when its effective last post is this recent (R4). */
export const ACTIVE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** The play fields channel state reads; a play's frontmatter satisfies it. */
export interface ChannelPlay {
  channel: string;
  publication?: { at: string } | null;
}

/** The later of the scorecard's `lastPostAt` and the newest published play on this channel. */
export function effectiveLastPostAt(channel: ScorecardChannel, plays: ChannelPlay[]): string | null {
  let latest = channel.lastPostAt;
  for (const play of plays) {
    const at = play.channel === channel.id ? play.publication?.at : undefined;
    if (at && (!latest || Date.parse(at) > Date.parse(latest))) latest = at;
  }
  return latest;
}

/** Computed, never stored: no url → missing; a post within 30 days → active; a connector → connected; else present. */
export function channelState(channel: ScorecardChannel, plays: ChannelPlay[], now = new Date()): ChannelState {
  if (!channel.url) return "missing";
  const last = effectiveLastPostAt(channel, plays);
  if (last && now.getTime() - Date.parse(last) <= ACTIVE_WINDOW_MS) return "active";
  return channel.connector ? "connected" : "present";
}

/** A tracking gap handed off to Builder: the gap's check id and the feature it became. */
export interface GapHandoff {
  gapId: string;
  featureId: string;
  slug: string;
}

/** One product read once, with the gaps already handed off. */
export interface ProductState {
  profile: ProductProfile;
  scorecard: Scorecard;
  plays: PlayRecord[];
  docs: GrowthDocRecord[];
  handoffs: GapHandoff[];
}

/** A profile check with result `gap`, keyed by its check id, and the feature it became (null until handed off). */
export interface GapSummary {
  id: string;
  area: GrowthArea;
  label: string;
  evidence: string;
  featureId: string | null;
  slug: string | null;
}

/** The board's list view of one growth doc. */
export interface GrowthDocSummary {
  id: string;
  kind: GrowthDocKind;
  title: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChannelSummary extends ScorecardChannel {
  state: ChannelState;
  recommended: boolean;
}

/** The profile with its raw source entries replaced by their computed states (R40). */
export interface ProductSummary extends Omit<ProductProfile, "dataSources"> {
  dataSources: DataSourceSummary[];
  channels: ChannelSummary[];
  plays: PlaySummary[];
  docs: GrowthDocSummary[];
  gaps: GapSummary[];
  steps: GrowthStep[];
  nextStep: GrowthStep | null;
  waiting: { toApprove: number; toPublish: number; toMeasure: number; unrecorded: number };
}

/** A pending ship as the board shows it: the entry plus the feature's title. */
export interface PendingShipSummary extends PendingShip {
  title: string;
}

export interface GrowthOverview {
  products: ProductSummary[];
  pendingShips: PendingShipSummary[];
}

/** Read a product's profile, scorecard, plays, docs and handed-off gaps into one state. */
export async function readProductState(id: string, root = projectRoot()): Promise<ProductState> {
  const [profile, scorecard, plays, docs, features] = await Promise.all([
    readProduct(id, root),
    readScorecard(id, root),
    listPlays(id, root),
    listGrowthDocs(id, root),
    listFeatures(root),
  ]);
  return { profile, scorecard, plays, docs, handoffs: gapHandoffs(profile.id, features) };
}

/** Features whose origin is a gap of this product. */
function gapHandoffs(productId: string, features: Feature[]): GapHandoff[] {
  return features.flatMap((f) =>
    f.origin && "gapId" in f.origin && f.origin.productId === productId
      ? [{ gapId: f.origin.gapId, featureId: f.id, slug: f.slug }]
      : []
  );
}

/**
 * Every check with result `gap`, in area order; a repeated check id counts once. A data-source
 * id is never a gap (R46), which also clears a legacy `connected.ai-assistants` gap.
 */
export function productGaps(state: ProductState): GapSummary[] {
  const sourceIds = new Set<string>(DATA_SOURCES.map((d) => d.id));
  const gaps: GapSummary[] = [];
  for (const area of GROWTH_AREAS) {
    for (const check of state.profile.areas[area].checks) {
      if (check.result !== "gap" || sourceIds.has(check.id) || gaps.some((g) => g.id === check.id)) continue;
      const handoff = state.handoffs.find((h) => h.gapId === check.id);
      gaps.push({
        id: check.id,
        area,
        label: check.label,
        evidence: check.evidence,
        featureId: handoff?.featureId ?? null,
        slug: handoff?.slug ?? null,
      });
    }
  }
  return gaps;
}

/** The steps `nextGrowthStep` can pick; the rest of the command's steps are run by name. */
export type GrowthStep = "init" | "publish" | "measure" | "draft" | "research" | "plays";

/** True when no research note exists, or a play was measured after the newest one. */
function needsResearch(state: ProductState): boolean {
  const notes = state.docs.filter((d) => d.frontmatter.kind === "research");
  if (notes.length === 0) return true;
  const newest = notes.map((d) => d.frontmatter.createdAt).sort().at(-1)!;
  return state.plays.some((p) => p.frontmatter.result && Date.parse(p.frontmatter.result.at) > Date.parse(newest));
}

/**
 * Every step whose rule matches, in rule order: no audit → init (alone); a confirmed but
 * unpublished play, or an approved one → publish; a published play past its measure date →
 * measure; an idea with an empty body → draft; no research note, or a play measured after the
 * newest → research; `plays` when nothing else matches. Drafts waiting for approval are not a step.
 */
export function growthSteps(state: ProductState, now = new Date()): GrowthStep[] {
  if (!state.profile.auditedAt) return ["init"];
  const plays = state.plays;
  const steps: GrowthStep[] = [];
  const unrecorded = plays.some((p) => p.frontmatter.confirmation && !p.frontmatter.publication);
  if (unrecorded || plays.some((p) => p.frontmatter.status === "approved")) steps.push("publish");
  if (plays.some((p) => isMeasureDue(p, now))) steps.push("measure");
  if (plays.some((p) => p.frontmatter.status === "idea" && !hasBody(p.body))) steps.push("draft");
  if (needsResearch(state)) steps.push("research");
  return steps.length > 0 ? steps : ["plays"];
}

/** The first matching step (see `growthSteps`). */
export function nextGrowthStep(state: ProductState, now = new Date()): GrowthStep | null {
  return growthSteps(state, now)[0] ?? null;
}

/**
 * Every data source in `DATA_SOURCES` order, with its computed state (R40, R41): surface
 * `present: false` → not-needed; `present: null` or not listed → unknown; no `tool` → missing;
 * `access` → connected; else connected-no-access. `where` is the hint, else the pointer.
 * A profile with no source list (never audited for sources) yields `[]`.
 */
export function dataSourceStates(profile: ProductProfile): DataSourceSummary[] {
  if (profile.dataSources.length === 0) return [];
  const surfaces = new Map(profile.surfaces.map((s) => [s.id, s.present]));
  const entries = new Map(profile.dataSources.map((d) => [d.id, d]));
  return DATA_SOURCES.map((src) => {
    const entry = entries.get(src.id);
    const present = surfaces.get(src.surface);
    const tool = entry?.tool ?? null;
    let state: DataSourceState;
    if (present === false) state = "not-needed";
    else if (present !== true) state = "unknown";
    else if (!tool) state = "missing";
    else state = entry?.access ? "connected" : "connected-no-access";
    const hint = entry?.hint.trim() ?? "";
    return {
      id: src.id,
      label: src.label,
      surface: src.surface,
      tool,
      state,
      where: hint !== "" ? hint : src.pointer,
      evidence: entry?.evidence ?? "",
    };
  });
}

/** True when a search source is `connected`; `connected-no-access` never counts (R42). */
export function searchConnected(profile: ProductProfile): boolean {
  const search = new Set<string>(SEARCH_SOURCE_IDS);
  return dataSourceStates(profile).some((s) => search.has(s.id) && s.state === "connected");
}

/**
 * Board/tool view of one product; recommended channels sort first, otherwise scorecard order.
 * The `seo` channel keeps its connector only while a search source is connected (R42).
 */
export function summarizeProduct(state: ProductState, now = new Date()): ProductSummary {
  const recommended = new Set(state.profile.recommendations.map((r) => r.channel));
  const plays = state.plays.map((p) => p.frontmatter);
  const seoConnected = searchConnected(state.profile);
  const channels = state.scorecard.channels.map((sc) => {
    const ch = sc.id === "seo" && !seoConnected ? { ...sc, connector: null } : sc;
    return {
      ...ch,
      lastPostAt: effectiveLastPostAt(ch, plays),
      state: channelState(ch, plays, now),
      recommended: recommended.has(ch.id),
    };
  });
  channels.sort((a, b) => Number(b.recommended) - Number(a.recommended));
  const steps = growthSteps(state, now);
  return {
    ...state.profile,
    dataSources: dataSourceStates(state.profile),
    channels,
    plays: state.plays.map((p) => playSummary(p, state.plays, now)),
    docs: state.docs.map(({ frontmatter: fm }) => ({
      id: fm.id,
      kind: fm.kind,
      title: fm.title,
      version: fm.version,
      createdAt: fm.createdAt,
      updatedAt: fm.updatedAt,
    })),
    gaps: productGaps(state),
    steps,
    nextStep: steps[0] ?? null,
    waiting: {
      toApprove: plays.filter((p) => p.status === "drafted").length,
      toPublish: plays.filter((p) => p.status === "approved").length,
      toMeasure: state.plays.filter((p) => isMeasureDue(p, now)).length,
      unrecorded: plays.filter((p) => p.confirmation && !p.publication).length,
    },
  };
}

/** `growth/pending.json` entries, oldest first; a missing file is an empty list. */
export async function readPendingShips(root = projectRoot()): Promise<PendingShip[]> {
  const raw = await fs.readFile(growthPendingFile(root), "utf8").catch(() => null);
  if (raw === null) return [];
  return PendingShipSchema.array().parse(JSON.parse(raw));
}

async function writePendingShips(entries: PendingShip[], root: string): Promise<void> {
  await fs.mkdir(growthDir(root), { recursive: true });
  await fs.writeFile(growthPendingFile(root), JSON.stringify(entries, null, 2), "utf8");
}

/** Queue a shipped feature for a product; one entry per feature, the first `at` kept. */
export async function addPendingShip(featureId: string, walkthroughId: string, root = projectRoot()): Promise<void> {
  const entries = await readPendingShips(root);
  if (entries.some((e) => e.featureId === featureId)) return;
  await writePendingShips([...entries, { featureId, walkthroughId, at: nowIso() }], root);
  events.emit({ type: "feature.updated", featureId });
}

/** Drop a feature's pending entry; true when there was one. */
export async function removePendingShip(featureId: string, root = projectRoot()): Promise<boolean> {
  const entries = await readPendingShips(root);
  const rest = entries.filter((e) => e.featureId !== featureId);
  if (rest.length === entries.length) return false;
  await writePendingShips(rest, root);
  events.emit({ type: "feature.updated", featureId });
  return true;
}

/** Every product (or one, by id) summarised, plus the shipped features waiting for a product. */
export async function growthOverview(productId?: string, root = projectRoot()): Promise<GrowthOverview> {
  const ids = productId ? [productId] : (await listProducts(root)).map((p) => p.id);
  const products: ProductSummary[] = [];
  for (const id of ids) products.push(summarizeProduct(await readProductState(id, root)));
  return { products, pendingShips: await pendingShipSummaries(root) };
}

/** Pending entries with their feature titles; an entry whose feature is gone is left out. */
async function pendingShipSummaries(root: string): Promise<PendingShipSummary[]> {
  const entries = await readPendingShips(root);
  if (entries.length === 0) return [];
  const titles = new Map((await listFeatures(root)).map((f) => [f.id, f.title]));
  return entries.filter((e) => titles.has(e.featureId)).map((e) => ({ ...e, title: titles.get(e.featureId)! }));
}

/** Profile fields an audit may set; `areas` merges per area; `surfaces` and `dataSources` replace whole. */
export type ProfilePatch = Partial<
  Pick<ProductProfile, "title" | "site" | "audience" | "pitch" | "recommendations" | "competitors">
> & {
  areas?: Partial<ProductProfile["areas"]>;
  surfaces?: ProductProfile["surfaces"];
  dataSources?: ProductProfile["dataSources"];
};

/** Scorecard fields an audit or a measure job may set; `checkedAt` defaults to now. */
export type ScorecardPatch = Partial<Pick<Scorecard, "channels" | "analytics" | "checkedAt">>;

export interface GrowthProfileWrite {
  productId: string;
  profile?: ProfilePatch;
  scorecard?: ScorecardPatch;
  baseVersion?: number;
}

/** Refuse fewer than two or more than three recommendations, or one without a reason (R5). */
function checkRecommendations(recs: ProductProfile["recommendations"]): void {
  if (recs.length < 2 || recs.length > 3) {
    throw new Error(`An audit needs two or three recommended channels, got ${recs.length}`);
  }
  const bare = recs.find((r) => r.reason.trim() === "");
  if (bare) throw new Error(`Recommended channel "${bare.channel}" has no reason`);
}

/** Refuse a list that misses, repeats or adds to `ids`; `what` names the list in the error. */
function checkIdList(what: string, listed: { id: string }[], ids: readonly string[]): void {
  const unknown = listed.filter((e) => !ids.includes(e.id)).map((e) => e.id);
  if (unknown.length > 0) throw new Error(`Unknown ${what} id: ${unknown.join(", ")}`);
  const repeated = ids.filter((id) => listed.filter((e) => e.id === id).length > 1);
  if (repeated.length > 0) throw new Error(`Repeated ${what} id: ${repeated.join(", ")}`);
  const missing = ids.filter((id) => !listed.some((e) => e.id === id));
  if (missing.length > 0) throw new Error(`Missing ${what} id: ${missing.join(", ")}`);
}

/**
 * Source-list rules (R40, R46): `surfaces` and `dataSources` are set together or not at all,
 * each lists every id of its list once, and no `areas` check may carry a data-source id.
 */
function checkSourceLists(patch: ProfilePatch): void {
  const sourceIds = DATA_SOURCES.map((d) => d.id as string);
  for (const area of Object.values(patch.areas ?? {})) {
    const hit = area?.checks.find((c) => sourceIds.includes(c.id));
    if (hit) throw new Error(`Check ${hit.id} is a data source: data sources go in dataSources, not areas`);
  }
  if (patch.surfaces === undefined && patch.dataSources === undefined) return;
  if (patch.surfaces === undefined || patch.dataSources === undefined) {
    throw new Error("Set surfaces and dataSources together, or neither");
  }
  checkIdList("surface", patch.surfaces, SURFACE_IDS);
  checkIdList("data source", patch.dataSources, sourceIds);
}

/** The scorecard's current metric values keyed by channel id, as one history entry; null when none. */
function historyEntry(scorecard: Scorecard): Scorecard["history"][number] | null {
  const values: Record<string, number> = {};
  for (const ch of scorecard.channels) if (ch.metric) values[ch.id] = ch.metric.value;
  if (Object.keys(values).length === 0) return null;
  return { at: scorecard.checkedAt ?? nowIso(), values };
}

/**
 * Write an audit or a scorecard refresh (R5, R6). `baseVersion` is checked against the profile's
 * version. A profile patch that sets `areas` or `recommendations` is an audit: it needs 2–3
 * recommendations with reasons and stamps `auditedAt`. A scorecard patch appends the previous
 * numbers to `history`, keeping the newest `GROWTH_HISTORY_CAP`. Plays, notes and digests are untouched.
 * `surfaces` and `dataSources` are checked by `checkSourceLists`; a patch with neither keeps the stored lists.
 */
export async function writeGrowthProfile(
  input: GrowthProfileWrite,
  root = projectRoot()
): Promise<{ profile: ProductProfile; scorecard: Scorecard }> {
  if (!input.profile && !input.scorecard) throw new Error("Nothing to write: pass profile, scorecard or both");
  const slug = productSlug(input.productId);
  const current = await readProduct(input.productId, root);
  if (typeof input.baseVersion === "number" && input.baseVersion !== current.version) {
    throw new Error(
      `version conflict: product ${input.productId} is at v${current.version}, write expected v${input.baseVersion}`
    );
  }
  const now = nowIso();
  const patch = input.profile ?? {};
  checkSourceLists(patch);
  const isAudit = patch.areas !== undefined || patch.recommendations !== undefined;
  const profile = ProductProfileSchema.parse({
    ...current,
    ...patch,
    areas: { ...current.areas, ...patch.areas },
    version: current.version + 1,
    auditedAt: isAudit ? now : current.auditedAt,
  });
  if (isAudit) checkRecommendations(profile.recommendations);

  let scorecard = await readScorecard(input.productId, root);
  if (input.scorecard) {
    const entry = historyEntry(scorecard);
    const history = entry ? [...scorecard.history, entry] : scorecard.history;
    scorecard = ScorecardSchema.parse({
      ...scorecard,
      ...input.scorecard,
      checkedAt: input.scorecard.checkedAt ?? now,
      history: history.slice(-GROWTH_HISTORY_CAP),
      version: scorecard.version + 1,
    });
    await fs.writeFile(productScorecardFile(slug, root), JSON.stringify(scorecard, null, 2), "utf8");
  }
  await fs.writeFile(productProfileFile(slug, root), JSON.stringify(profile, null, 2), "utf8");
  events.emit({ type: "growth.updated", productId: profile.id });
  return { profile, scorecard };
}

/** Growth doc id for a product slug and a file stem. */
export function growthDocId(productSlug: string, stem: string): string {
  return `gdoc-${productSlug}-${stem}`;
}

/** The voice file's id for a product slug: one voice per product. */
export function voiceDocId(productSlug: string): string {
  return `voice-${productSlug}`;
}

/** One product's doc files under `notes/` and `digests/`, plus `voice.md` when it exists. */
async function growthDocFiles(slug: string, root: string): Promise<string[]> {
  const files: string[] = [];
  for (const dir of [productNotesDir(slug, root), productDigestsDir(slug, root)]) {
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    for (const name of names.filter((n) => n.endsWith(".md")).sort()) files.push(path.join(dir, name));
  }
  const voice = productVoiceFile(slug, root);
  if (await fs.stat(voice).then(() => true, () => false)) files.push(voice);
  return files;
}

/** One product's growth docs, oldest first; a malformed doc is skipped with a stderr warning. */
export async function listGrowthDocs(productId: string, root = projectRoot()): Promise<GrowthDocRecord[]> {
  const docs: GrowthDocRecord[] = [];
  for (const file of await growthDocFiles(productSlug(productId), root)) {
    try {
      docs.push(await readDoc(file, GrowthDocFrontmatterSchema));
    } catch (err) {
      console.error(`specmanager: skipping malformed ${file}: ${(err as Error).message}`);
    }
  }
  docs.sort((a, b) => a.frontmatter.createdAt.localeCompare(b.frontmatter.createdAt));
  return docs;
}

/** Find a growth doc (`gdoc-…`, or a product's `voice-<slug>`) by id across products. */
export async function readGrowthDocById(id: string, root = projectRoot()): Promise<GrowthDocRecord> {
  if (!id.startsWith("gdoc-") && !id.startsWith("voice-")) throw new Error(`Not a growth doc id: ${id}`);
  for (const product of await listProducts(root)) {
    if (!id.startsWith(`gdoc-${product.slug}-`) && id !== voiceDocId(product.slug)) continue;
    const hit = (await listGrowthDocs(product.id, root)).find((d) => d.frontmatter.id === id);
    if (hit) return hit;
  }
  throw new Error(`Growth doc not found: ${id}`);
}

/** Folder and file stem for a new doc: `notes/<date>-<kind>` or `digests/<date>`, dated in UTC. */
function newGrowthDocTarget(kind: GrowthDocKind, slug: string, root: string): { dir: string; stem: string } {
  const date = nowIso().slice(0, 10);
  if (kind === "digest") return { dir: productDigestsDir(slug, root), stem: date };
  return { dir: productNotesDir(slug, root), stem: `${date}-${kind}` };
}

export interface CreateGrowthDocInput {
  productId: string;
  kind: GrowthDocKind;
  title: string;
  body?: string;
  generatedBy?: GeneratedBy;
}

/**
 * A creation stamp strictly after the product's newest doc, so docs created in one millisecond
 * still list in creation order instead of falling back to file names.
 */
async function nextDocStamp(productId: string, root: string): Promise<string> {
  const newest = (await listGrowthDocs(productId, root)).at(-1)?.frontmatter.createdAt;
  const after = newest ? Date.parse(newest) + 1 : 0;
  return new Date(Math.max(Date.now(), after)).toISOString();
}

/**
 * Create a growth doc; needs an audited product. Dated kinds get a new file (a second one on
 * one day gets a `-2` stem); kind `voice` writes the product's one `voice.md` (`voice-<slug>`).
 */
export async function createGrowthDoc(input: CreateGrowthDocInput, root = projectRoot()): Promise<GrowthDocRecord> {
  const product = await readProduct(input.productId, root);
  if (!product.auditedAt) {
    throw new Error(`Product ${product.id} has no audit yet; run /specmanager-growth init first`);
  }
  if (input.title.trim() === "") throw new Error("A growth doc needs a title");
  if (input.kind === "voice") return writeVoice(product, input, root);
  const target = newGrowthDocTarget(input.kind, product.slug, root);
  await fs.mkdir(target.dir, { recursive: true });
  const stem = await uniqueSlug(target.stem, target.dir, ".md");
  const now = await nextDocStamp(product.id, root);
  const frontmatter = GrowthDocFrontmatterSchema.parse({
    id: growthDocId(product.slug, stem),
    productId: product.id,
    kind: input.kind,
    title: input.title,
    version: 1,
    generatedBy: input.generatedBy ?? "human",
    createdAt: now,
    updatedAt: now,
  });
  const filePath = path.join(target.dir, `${stem}.md`);
  const body = input.body ?? "";
  await writeDoc(filePath, frontmatter, body, GrowthDocFrontmatterSchema);
  events.emit({ type: "growth.updated", productId: product.id });
  return { frontmatter, body, filePath };
}

/**
 * Write `voice.md`: the first call creates it at v1; a later one rewrites it in place,
 * keeping its id and `createdAt` and bumping `version`.
 */
async function writeVoice(product: ProductProfile, input: CreateGrowthDocInput, root: string): Promise<GrowthDocRecord> {
  const filePath = productVoiceFile(product.slug, root);
  const current = await readDoc(filePath, GrowthDocFrontmatterSchema).catch(() => null);
  const now = current ? nowIso() : await nextDocStamp(product.id, root);
  const frontmatter = GrowthDocFrontmatterSchema.parse({
    id: voiceDocId(product.slug),
    productId: product.id,
    kind: "voice",
    title: input.title,
    version: current ? current.frontmatter.version + 1 : 1,
    generatedBy: input.generatedBy ?? "human",
    createdAt: current?.frontmatter.createdAt ?? now,
    updatedAt: now,
  });
  const body = input.body ?? "";
  await fs.mkdir(productDir(product.slug, root), { recursive: true });
  await writeDoc(filePath, frontmatter, body, GrowthDocFrontmatterSchema);
  events.emit({ type: "growth.updated", productId: product.id });
  return { frontmatter, body, filePath };
}

export interface WriteGrowthDocInput {
  id: string;
  body?: string;
  title?: string;
  baseVersion?: number;
  generatedBy?: GeneratedBy;
}

/** Update a growth doc in place, bumping `version`; a `baseVersion` mismatch is a conflict. */
export async function writeGrowthDoc(input: WriteGrowthDocInput, root = projectRoot()): Promise<GrowthDocRecord> {
  const current = await readGrowthDocById(input.id, root);
  const fm = current.frontmatter;
  if (typeof input.baseVersion === "number" && input.baseVersion !== fm.version) {
    throw new Error(`version conflict: growth doc ${input.id} is at v${fm.version}, write expected v${input.baseVersion}`);
  }
  const title = input.title ?? fm.title;
  if (title.trim() === "") throw new Error("A growth doc needs a title");
  const frontmatter = GrowthDocFrontmatterSchema.parse({
    ...fm,
    title,
    generatedBy: input.generatedBy ?? fm.generatedBy,
    version: fm.version + 1,
    updatedAt: nowIso(),
  });
  const body = input.body ?? current.body;
  await writeDoc(current.filePath, frontmatter, body, GrowthDocFrontmatterSchema);
  events.emit({ type: "growth.updated", productId: fm.productId });
  return { frontmatter, body, filePath: current.filePath };
}

// ---- Gap handoff to Builder (R28) ----

export interface GapHandoffResult {
  created: Feature[];
  skipped: { gapId: string; featureId: string }[];
}

/**
 * Create one draft Builder feature per picked gap, recording a growth `origin` on `feature.json`.
 * Idempotent per `(origin.productId, origin.gapId)`: a gap already handed off is skipped.
 * An id that is not a current gap of the product fails the whole call.
 */
export async function handoffGrowthGaps(
  input: { productId: string; gapIds: string[] },
  root = projectRoot()
): Promise<GapHandoffResult> {
  const state = await readProductState(input.productId, root);
  const gaps = productGaps(state);
  const unknown = input.gapIds.filter((id) => !gaps.some((g) => g.id === id));
  if (unknown.length > 0) throw new Error(`not a gap of ${state.profile.id}: ${unknown.join(", ")}`);
  const result: GapHandoffResult = { created: [], skipped: [] };
  const done = new Map(state.handoffs.map((h) => [h.gapId, h.featureId]));
  for (const gapId of input.gapIds) {
    const existing = done.get(gapId);
    if (existing) {
      result.skipped.push({ gapId, featureId: existing });
      continue;
    }
    const gap = gaps.find((g) => g.id === gapId)!;
    const feature = await createFeature(gap.label, root, {
      origin: { productId: state.profile.id, gapId, item: gap.label, profileVersion: state.profile.version },
    });
    done.set(gapId, feature.id);
    result.created.push(feature);
  }
  return result;
}
