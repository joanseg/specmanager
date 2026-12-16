import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import {
  DEFAULT_PHASE,
  Feature,
  GeneratedBy,
  PlayFrontmatter,
  PlayFrontmatterSchema,
  PlayOrigin,
  PlayRecord,
  PlayStatus,
  ProductProfile,
} from "./types.js";
import { productPlaysDir, projectRoot } from "./paths.js";
import { nowIso, slugify } from "./ids.js";
import { findFeatureById, uniqueSlug, writeFeature } from "./features.js";
import { events } from "./events.js";
import { addPendingShip, listProducts, productSlug, readProduct, removePendingShip } from "./growth.js";
import { listDocuments } from "./documents.js";
import { listPhases } from "./phases.js";
import { isFeatureShipped } from "./shipped.js";
import { listLessons } from "./lessons.js";

/** Play id for a product slug and a play slug. */
export function playId(productSlug: string, playSlug: string): string {
  return `play-${productSlug}-${playSlug}`;
}

/** SHA-256 of a play body exactly as stored. */
export function playBodyHash(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

/** Channels whose drafts are markdown; every other channel, custom ones included, is plain text. */
const MARKDOWN_CHANNELS = new Set(["seo", "docs", "blog", "changelog", "github"]);

/** True when a play on this channel is edited and posted as plain text, not markdown. */
export function isPlainTextChannel(channel: string): boolean {
  return !MARKDOWN_CHANNELS.has(channel);
}

/** The board's card view of one play. */
export interface PlaySummary {
  id: string;
  title: string;
  channel: string;
  hook: string;
  status: PlayStatus;
  version: number;
  origin: PlayOrigin | null;
  scheduledFor: string | null;
  url: string | null;
  worked: boolean | null;
  measureDueAt: string | null;
  due: boolean;
  usual: number | null;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * The channel's usual result for a play: the median of the same metric over the channel's
 * earlier measured plays (same product). A measured play compares on its first metric against
 * plays measured before it; any other play on the first metric of the channel's newest measured
 * play. Null when fewer than two such plays exist.
 */
export function usualResult(play: PlayRecord, plays: PlayRecord[]): number | null {
  const fm = play.frontmatter;
  const measured = plays
    .map((p) => p.frontmatter)
    .filter((p) => p.id !== fm.id && p.channel === fm.channel && p.status === "measured" && p.result)
    .filter((p) => !fm.result || Date.parse(p.result!.at) < Date.parse(fm.result.at))
    .sort((a, b) => a.result!.at.localeCompare(b.result!.at));
  const own = fm.result ?? measured.at(-1)?.result;
  const metric = own ? Object.keys(own.metrics)[0] : undefined;
  if (metric === undefined) return null;
  const values = measured.map((p) => p.result!.metrics[metric]).filter((v): v is number => typeof v === "number");
  return values.length < 2 ? null : median(values);
}

/** `usual` for one play, read against its product's plays. */
export async function playUsual(play: PlayRecord, root = projectRoot()): Promise<number | null> {
  return usualResult(play, await listPlays(play.frontmatter.productId, root));
}

/** Channels measured 30 days after publishing; every other channel at 7 days. */
const SLOW_CHANNELS = new Set(["seo", "docs", "blog"]);
const DAY_MS = 24 * 60 * 60 * 1000;

/** When a published play is due for measuring: 7 days after publishing, 30 for seo, docs and blog; null before publishing. */
export function measureDueAt(play: PlayRecord): string | null {
  const at = play.frontmatter.publication?.at;
  if (!at) return null;
  const days = SLOW_CHANNELS.has(play.frontmatter.channel) ? 30 : 7;
  return new Date(Date.parse(at) + days * DAY_MS).toISOString();
}

/** True when a published (not yet measured) play has reached its measure date. */
export function isMeasureDue(play: PlayRecord, now = new Date()): boolean {
  const dueAt = measureDueAt(play);
  return play.frontmatter.status === "published" && dueAt !== null && now.getTime() >= Date.parse(dueAt);
}

/** One play's card view; `plays` is its product's plays, for `usual`. */
export function playSummary(play: PlayRecord, plays: PlayRecord[], now = new Date()): PlaySummary {
  const fm = play.frontmatter;
  return {
    id: fm.id,
    title: fm.title,
    channel: fm.channel,
    hook: fm.hook,
    status: fm.status,
    version: fm.version,
    origin: fm.origin ?? null,
    scheduledFor: fm.scheduledFor ?? null,
    url: fm.publication?.url ?? null,
    worked: fm.result?.worked ?? null,
    measureDueAt: measureDueAt(play),
    due: isMeasureDue(play, now),
    usual: usualResult(play, plays),
  };
}

/** True when a body holds any text; whitespace alone is empty. */
export function hasBody(body: string): boolean {
  return body.trim() !== "";
}

/**
 * Write a play file with the body byte for byte: gray-matter's own stringify appends a
 * newline, and a social body is posted exactly as stored, so the head is built separately.
 */
async function writePlayFile(filePath: string, fm: PlayFrontmatter, body: string): Promise<void> {
  const clean = JSON.parse(JSON.stringify(PlayFrontmatterSchema.parse(fm)));
  const head = matter.stringify("", clean).replace(/\n$/, "");
  await fs.writeFile(filePath, head + body, "utf8");
}

/** Read one play file; the body is everything after the frontmatter, unchanged. */
async function readPlayFile(filePath: string): Promise<PlayRecord> {
  const parsed = matter(await fs.readFile(filePath, "utf8"));
  return { frontmatter: PlayFrontmatterSchema.parse(parsed.data), body: parsed.content, filePath };
}

/** One product's plays, oldest first; a malformed play is skipped with a stderr warning. */
export async function listPlays(productId: string, root = projectRoot()): Promise<PlayRecord[]> {
  const dir = productPlaysDir(productSlug(productId), root);
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const plays: PlayRecord[] = [];
  for (const name of names.filter((n) => n.endsWith(".md")).sort()) {
    const file = path.join(dir, name);
    try {
      plays.push(await readPlayFile(file));
    } catch (err) {
      console.error(`specmanager: skipping malformed ${file}: ${(err as Error).message}`);
    }
  }
  plays.sort((a, b) => a.frontmatter.createdAt.localeCompare(b.frontmatter.createdAt));
  return plays;
}

/** Find a play by id across products. */
export async function readPlayById(id: string, root = projectRoot()): Promise<PlayRecord> {
  if (!id.startsWith("play-")) throw new Error(`Not a play id: ${id}`);
  for (const product of await listProducts(root)) {
    const prefix = `play-${product.slug}-`;
    if (!id.startsWith(prefix)) continue;
    const file = path.join(productPlaysDir(product.slug, root), `${id.slice(prefix.length)}.md`);
    const play = await readPlayFile(file).catch(() => null);
    if (play && play.frontmatter.id === id) return play;
  }
  throw new Error(`Play not found: ${id}`);
}

export interface CreatePlayInput {
  productId: string;
  title: string;
  channel: string;
  hook?: string;
  format?: string;
  body?: string;
  origin?: PlayOrigin;
  scheduledFor?: string;
  generatedBy?: GeneratedBy;
}

/**
 * Create `plays/<slug>.md`. Needs an audited product; channel is required, and hook too
 * except on ship-to-content cards. An empty body makes an idea, any text a draft.
 */
export async function createPlay(input: CreatePlayInput, root = projectRoot()): Promise<PlayRecord> {
  const product = await readProduct(input.productId, root);
  if (!product.auditedAt) {
    throw new Error(`Product ${product.id} has no audit yet; run /specmanager-growth init first`);
  }
  if (input.title.trim() === "") throw new Error("A play needs a title");
  if (input.channel.trim() === "") throw new Error("A play needs a channel");
  const hook = input.hook ?? "";
  if (hook.trim() === "" && input.origin?.kind !== "ship") throw new Error("A play needs a hook");

  const dir = productPlaysDir(product.slug, root);
  await fs.mkdir(dir, { recursive: true });
  const slug = await uniqueSlug(slugify(input.title), dir, ".md");
  const body = input.body ?? "";
  const now = nowIso();
  const frontmatter = PlayFrontmatterSchema.parse({
    id: playId(product.slug, slug),
    productId: product.id,
    title: input.title,
    channel: input.channel,
    hook,
    format: input.format,
    status: hasBody(body) ? "drafted" : "idea",
    version: 1,
    generatedBy: input.generatedBy ?? "human",
    origin: input.origin,
    scheduledFor: input.scheduledFor,
    createdAt: now,
    updatedAt: now,
  });
  const filePath = path.join(dir, `${slug}.md`);
  await writePlayFile(filePath, frontmatter, body);
  events.emit({ type: "play.created", playId: frontmatter.id, productId: product.id });
  return { frontmatter, body, filePath };
}

export interface WritePlayInput {
  id: string;
  body?: string;
  title?: string;
  hook?: string;
  channel?: string;
  baseVersion?: number;
  generatedBy?: GeneratedBy;
}

/** Statuses whose text is the record of what was posted. */
const FROZEN = new Set(["published", "measured"]);

/**
 * Save a play's text, bumping `version`; a `baseVersion` mismatch is a conflict. A non-empty
 * body moves an idea to Drafted. The body is stored exactly as given. A published or measured
 * play's text is frozen. Changing body, title, hook or channel of an approved play returns it
 * to Drafted and clears `approval` and `confirmation` (R21).
 */
export async function writePlay(input: WritePlayInput, root = projectRoot()): Promise<PlayRecord> {
  const current = await readPlayById(input.id, root);
  const fm = current.frontmatter;
  if (typeof input.baseVersion === "number" && input.baseVersion !== fm.version) {
    throw new Error(`version conflict: play ${input.id} is at v${fm.version}, write expected v${input.baseVersion}`);
  }
  const body = input.body ?? current.body;
  const next = {
    title: input.title ?? fm.title,
    hook: input.hook ?? fm.hook,
    channel: input.channel ?? fm.channel,
  };
  const changed =
    body !== current.body || next.title !== fm.title || next.hook !== fm.hook || next.channel !== fm.channel;
  if (changed && FROZEN.has(fm.status)) {
    throw new Error(`Play ${input.id} is ${fm.status}; its text is the record of what was posted and cannot change`);
  }
  if (next.title.trim() === "") throw new Error("A play needs a title");
  if (next.channel.trim() === "") throw new Error("A play needs a channel");
  if (next.hook.trim() === "" && fm.origin?.kind !== "ship") throw new Error("A play needs a hook");

  const unapprove = changed && fm.status === "approved";
  const status = unapprove || (fm.status === "idea" && hasBody(body)) ? "drafted" : fm.status;
  const frontmatter = PlayFrontmatterSchema.parse({
    ...fm,
    ...next,
    status,
    approval: unapprove ? undefined : fm.approval,
    confirmation: unapprove ? undefined : fm.confirmation,
    generatedBy: input.generatedBy ?? fm.generatedBy,
    version: fm.version + 1,
    updatedAt: nowIso(),
  });
  await writePlayFile(current.filePath, frontmatter, body);
  events.emit({
    type: "play.updated",
    playId: frontmatter.id,
    productId: frontmatter.productId,
    version: frontmatter.version,
  });
  return { frontmatter, body, filePath: current.filePath };
}

/**
 * Board route only: Drafted → Approved stores `approval { at, version, bodyHash }` and needs a
 * non-empty body; Approved → Drafted clears `approval` and `confirmation`. No MCP tool calls it.
 */
export async function setPlayApproval(id: string, approved: boolean, root = projectRoot()): Promise<PlayRecord> {
  const current = await readPlayById(id, root);
  const fm = current.frontmatter;
  const from = approved ? "drafted" : "approved";
  if (fm.status !== from) {
    throw new Error(`Play ${id} is ${fm.status}; only ${approved ? "a" : "an"} ${from} play can move to ${approved ? "approved" : "drafted"}`);
  }
  if (approved && !hasBody(current.body)) throw new Error(`Play ${id} has an empty draft; write it before approving`);
  const version = fm.version + 1;
  const now = nowIso();
  const frontmatter = PlayFrontmatterSchema.parse({
    ...fm,
    status: approved ? "approved" : "drafted",
    approval: approved ? { at: now, version, bodyHash: playBodyHash(current.body) } : undefined,
    confirmation: undefined,
    version,
    updatedAt: now,
  });
  await writePlayFile(current.filePath, frontmatter, current.body);
  events.emit({ type: "play.updated", playId: frontmatter.id, productId: frontmatter.productId, version });
  return { frontmatter, body: current.body, filePath: current.filePath };
}

/**
 * Publish consent, step 1 (R19): the owner said "post now" to this exact text. Needs `approved`,
 * `baseVersion` equal to the current version, and the approval hash equal to the body's hash.
 * A hash mismatch means the file changed outside core: the play returns to Drafted and the call
 * fails. On success stamps `confirmation { at, version, bodyHash }` and returns the exact body.
 */
export async function confirmPlay(input: { id: string; baseVersion: number }, root = projectRoot()): Promise<PlayRecord> {
  const current = await readPlayById(input.id, root);
  const fm = current.frontmatter;
  if (fm.status !== "approved") {
    throw new Error(`Play ${input.id} is ${fm.status}; only an approved play can be confirmed for posting`);
  }
  if (input.baseVersion !== fm.version) {
    throw new Error(`version conflict: play ${input.id} is at v${fm.version}, confirm expected v${input.baseVersion}`);
  }
  const bodyHash = playBodyHash(current.body);
  const version = fm.version + 1;
  const now = nowIso();
  if (fm.approval?.bodyHash !== bodyHash) {
    const frontmatter = PlayFrontmatterSchema.parse({
      ...fm,
      status: "drafted",
      approval: undefined,
      confirmation: undefined,
      version,
      updatedAt: now,
    });
    await writePlayFile(current.filePath, frontmatter, current.body);
    events.emit({ type: "play.updated", playId: fm.id, productId: fm.productId, version });
    throw new Error(`Play ${input.id} changed after approval (the text is not what was approved); it is back in Drafted for review`);
  }
  const frontmatter = PlayFrontmatterSchema.parse({
    ...fm,
    confirmation: { at: now, version, bodyHash },
    version,
    updatedAt: now,
  });
  await writePlayFile(current.filePath, frontmatter, current.body);
  events.emit({ type: "play.updated", playId: fm.id, productId: fm.productId, version });
  return { frontmatter, body: current.body, filePath: current.filePath };
}

/** How long a confirmation stays good for `recordPublish`: one hour. */
export const CONFIRM_TTL_MS = 60 * 60 * 1000;

export interface RecordPublishInput {
  id: string;
  via: "connector" | "manual";
  url: string;
  connector?: string;
}

/**
 * Publish consent, step 3 (R20): record that the confirmed text was posted. Needs an approved
 * play with a confirmation of the current version and body, under `CONFIRM_TTL_MS` old, and an
 * http(s) `url`; `manual` follows the same rule. The play moves to Published and its body is frozen.
 */
export async function recordPublish(input: RecordPublishInput, root = projectRoot()): Promise<PlayRecord> {
  const current = await readPlayById(input.id, root);
  const fm = current.frontmatter;
  if (fm.status !== "approved") {
    throw new Error(`Play ${input.id} is ${fm.status}; only an approved, confirmed play can be recorded as published`);
  }
  const c = fm.confirmation;
  if (!c || c.version !== fm.version || c.bodyHash !== playBodyHash(current.body)) {
    throw new Error(`Play ${input.id} has no confirmation of its current text; call confirm_play first`);
  }
  if (Date.now() - Date.parse(c.at) >= CONFIRM_TTL_MS) {
    throw new Error(`Play ${input.id}'s confirmation is over an hour old; confirm it again`);
  }
  if (!/^https?:\/\/\S+$/i.test(input.url.trim())) {
    throw new Error(`Play ${input.id} needs the link to the post (an http or https url)`);
  }
  const version = fm.version + 1;
  const now = nowIso();
  const frontmatter = PlayFrontmatterSchema.parse({
    ...fm,
    status: "published",
    publication: { at: now, via: input.via, url: input.url.trim(), connector: input.connector },
    version,
    updatedAt: now,
  });
  await writePlayFile(current.filePath, frontmatter, current.body);
  events.emit({ type: "play.updated", playId: fm.id, productId: fm.productId, version });
  return { frontmatter, body: current.body, filePath: current.filePath };
}

export interface RecordResultInput {
  id: string;
  metrics: Record<string, number>;
  source: string;
  worked: boolean;
  note?: string;
}

/**
 * Record a published play's result (R23): metrics (at least one finite number), the source of
 * the figures, the owner's worked mark and an optional note. Needs `published`; the play moves
 * to Measured and its text stays frozen.
 */
export async function recordResult(input: RecordResultInput, root = projectRoot()): Promise<PlayRecord> {
  const current = await readPlayById(input.id, root);
  const fm = current.frontmatter;
  if (fm.status !== "published") {
    throw new Error(`Play ${input.id} is ${fm.status}; only a published play can have a result recorded`);
  }
  const entries = Object.entries(input.metrics);
  if (entries.length === 0) throw new Error(`Play ${input.id} needs at least one metric`);
  const bad = entries.find(([k, v]) => k.trim() === "" || !Number.isFinite(v));
  if (bad) throw new Error(`Metric "${bad[0]}" needs a name and a finite number`);
  if (input.source.trim() === "") throw new Error(`Play ${input.id} needs the source of its figures`);
  const version = fm.version + 1;
  const now = nowIso();
  const note = input.note?.trim() ? input.note : undefined;
  const frontmatter = PlayFrontmatterSchema.parse({
    ...fm,
    status: "measured",
    result: { at: now, metrics: input.metrics, source: input.source.trim(), worked: input.worked, note },
    version,
    updatedAt: now,
  });
  await writePlayFile(current.filePath, frontmatter, current.body);
  events.emit({ type: "play.updated", playId: fm.id, productId: fm.productId, version });
  return { frontmatter, body: current.body, filePath: current.filePath };
}

/**
 * Set a feature's growth product: a product id, or null for "none, skip". A product id must name
 * an audited product, and a shipped feature then gets its three ideas (`shipToContent`); null
 * clears the feature's pending entry.
 */
export async function setFeatureProduct(
  featureId: string,
  productId: string | null,
  root = projectRoot()
): Promise<{ created: PlayRecord[] }> {
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`Feature not found: ${featureId}`);
  if (productId !== null) {
    const product = await readProduct(productId, root);
    if (!product.auditedAt) throw new Error(`Product ${product.id} has no audit yet; run /specmanager-growth init first`);
  }
  await writeFeature({ ...feature, growthProduct: productId }, root);
  events.emit({ type: "feature.updated", featureId });
  if (productId === null) {
    await removePendingShip(featureId, root);
    return { created: [] };
  }
  return { created: (await shipToContent(featureId, root)).created };
}

/** The approved walkthrough that shipped a feature (the `final` roll-up, else the only phase's), or null. */
async function shippingWalkthroughId(featureId: string, root: string): Promise<string | null> {
  const [docs, phases] = await Promise.all([listDocuments({ featureId, stage: "walkthrough" }, root), listPhases(featureId, root)]);
  const fms = docs.map((d) => d.frontmatter);
  if (!isFeatureShipped(fms, phases)) return null;
  const approved = fms.filter((d) => d.status === "approved");
  const final = approved.find((d) => d.phase === "final");
  if (final) return final.id;
  return approved.find((d) => (d.phase ?? DEFAULT_PHASE) === phases[0]!.name)?.id ?? null;
}

/**
 * The product a shipped feature's ideas go to, in order: `growthProduct` (when the product still
 * exists); the only product; the one product whose repo names cover every repo tag in the
 * feature's lessons. `skip` when `growthProduct` is null or there are no products; `pending` otherwise.
 */
async function shipProduct(feature: Feature, root: string): Promise<ProductProfile | "skip" | "pending"> {
  if (feature.growthProduct === null) return "skip";
  const products = await listProducts(root);
  const named = products.find((p) => p.id === feature.growthProduct);
  if (named) return named;
  if (products.length === 0) return "skip";
  if (products.length === 1) return products[0]!;
  const tags = new Set((await listLessons(root)).lessons.filter((l) => l.featureId === feature.id).map((l) => l.repo));
  if (tags.size === 0) return "pending";
  const covering = products.filter((p) => [...tags].every((t) => p.repos.some((r) => r.name === t)));
  return covering.length === 1 ? covering[0]! : "pending";
}

/** Channels the ship templates never use for the launch post. */
const NOT_LAUNCH = new Set(["changelog", "short-video"]);

/** The three ship-to-content ideas for a product: template, channel and title. */
function shipIdeas(product: ProductProfile, title: string): Array<{ template: string; channel: string; title: string }> {
  const launch = product.recommendations.find((r) => !NOT_LAUNCH.has(r.channel))?.channel ?? "blog";
  return [
    { template: "changelog", channel: "changelog", title: `Changelog: ${title}` },
    { template: "launch-post", channel: launch, title: `Launch post: ${title}` },
    { template: "demo-script", channel: "short-video", title: `Demo script: ${title}` },
  ];
}

/**
 * Ship-to-content (R18): when a feature has shipped, add three empty ideas with a `ship` origin
 * to its product, idempotent per feature and template. Not shipped, `growthProduct: null` or zero
 * products creates nothing; a feature with no certain product, or whose product is unaudited,
 * is queued in `growth/pending.json` and returns `pending`. Creating or skipping clears the entry.
 */
export async function shipToContent(
  featureId: string,
  root = projectRoot()
): Promise<{ created: PlayRecord[]; pending: boolean }> {
  const feature = await findFeatureById(featureId, root);
  if (!feature) throw new Error(`Feature not found: ${featureId}`);
  const walkthroughId = await shippingWalkthroughId(featureId, root);
  if (!walkthroughId) return { created: [], pending: false };
  const product = await shipProduct(feature, root);
  if (product === "skip") {
    await removePendingShip(featureId, root);
    return { created: [], pending: false };
  }
  if (product === "pending" || !product.auditedAt) {
    await addPendingShip(featureId, walkthroughId, root);
    return { created: [], pending: true };
  }

  const existing = new Set(
    (await listPlays(product.id, root))
      .map((p) => p.frontmatter.origin)
      .filter((o): o is Extract<PlayOrigin, { kind: "ship" }> => o?.kind === "ship" && o.featureId === featureId)
      .map((o) => o.template)
  );
  const created: PlayRecord[] = [];
  for (const idea of shipIdeas(product, feature.title)) {
    if (existing.has(idea.template)) continue;
    created.push(
      await createPlay(
        {
          productId: product.id,
          title: idea.title,
          channel: idea.channel,
          origin: { kind: "ship", featureId, walkthroughId, template: idea.template },
        },
        root
      )
    );
  }
  await removePendingShip(featureId, root);
  return { created, pending: false };
}
