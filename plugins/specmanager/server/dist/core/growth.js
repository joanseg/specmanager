import fs from "node:fs/promises";
import path from "node:path";
import { GROWTH_HISTORY_CAP, ProductProfileSchema, ScorecardSchema, } from "./types.js";
import { growthDir, productDir, productPlaysDir, projectRoot } from "./paths.js";
import { nowIso, slugify } from "./ids.js";
import { ensureSpecsRoot, uniqueSlug } from "./features.js";
import { events } from "./events.js";
import { listPlays, playSummary } from "./plays.js";
/** Product id for a growth slug. */
export function productId(slug) {
    return `product-${slug}`;
}
/** Slug of a product id; throws on anything else. */
export function productSlug(id) {
    if (!id.startsWith("product-"))
        throw new Error(`Not a product id: ${id}`);
    return id.slice("product-".length);
}
export function productProfileFile(slug, root = projectRoot()) {
    return path.join(productDir(slug, root), "profile.json");
}
export function productScorecardFile(slug, root = projectRoot()) {
    return path.join(productDir(slug, root), "scorecard.json");
}
/** `growth/pending.json`: shipped features waiting for a product. */
export function growthPendingFile(root = projectRoot()) {
    return path.join(growthDir(root), "pending.json");
}
const RESERVED_SLUGS = new Set(["init"]);
const CODE_RE = /^[A-Z]{2,4}$/;
/** Default 2–4 capital code: initials of a multi-word title, else its first three letters. */
export function defaultProductCode(title) {
    const words = title.toUpperCase().replace(/[^A-Z]+/g, " ").trim().split(/\s+/).filter(Boolean);
    const initials = words.map((w) => w[0]).join("").slice(0, 4);
    const code = initials.length >= 2 ? initials : (words[0] ?? "").slice(0, 3);
    if (!CODE_RE.test(code))
        throw new Error(`Cannot derive a 2–4 capital code from "${title}"; pass one`);
    return code;
}
/**
 * Create `growth/<slug>/profile.json` (unaudited) and an empty `scorecard.json`.
 * `repos` are paths, absolute or relative to the project root; the slug `init` is refused.
 */
export async function createProduct(input, root = projectRoot()) {
    const base = slugify(input.title);
    if (RESERVED_SLUGS.has(base))
        throw new Error(`The product name "${input.title}" is reserved; pick another`);
    const code = input.code ?? defaultProductCode(input.title);
    if (!CODE_RE.test(code))
        throw new Error(`Product code must be 2–4 capital letters, got "${code}"`);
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
export async function listProducts(root = projectRoot()) {
    const entries = await fs.readdir(growthDir(root), { withFileTypes: true }).catch(() => []);
    const products = [];
    for (const entry of entries) {
        if (!entry.isDirectory())
            continue;
        const file = productProfileFile(entry.name, root);
        const raw = await fs.readFile(file, "utf8").catch(() => null);
        if (raw === null)
            continue;
        try {
            products.push(ProductProfileSchema.parse(JSON.parse(raw)));
        }
        catch (err) {
            console.error(`specmanager: skipping malformed ${file}: ${err.message}`);
        }
    }
    products.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return products;
}
/** Read one product's profile by id. */
export async function readProduct(id, root = projectRoot()) {
    const slug = productSlug(id);
    const raw = await fs.readFile(productProfileFile(slug, root), "utf8").catch(() => null);
    if (raw === null)
        throw new Error(`Product not found: ${id}`);
    return ProductProfileSchema.parse(JSON.parse(raw));
}
/** Read one product's scorecard; a missing file reads as an empty scorecard. */
export async function readScorecard(id, root = projectRoot()) {
    const raw = await fs.readFile(productScorecardFile(productSlug(id), root), "utf8").catch(() => null);
    if (raw === null)
        return ScorecardSchema.parse({ productId: id });
    return ScorecardSchema.parse(JSON.parse(raw));
}
/** A channel counts as active when its effective last post is this recent (R4). */
export const ACTIVE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** The later of the scorecard's `lastPostAt` and the newest published play on this channel. */
export function effectiveLastPostAt(channel, plays) {
    let latest = channel.lastPostAt;
    for (const play of plays) {
        const at = play.channel === channel.id ? play.publication?.at : undefined;
        if (at && (!latest || Date.parse(at) > Date.parse(latest)))
            latest = at;
    }
    return latest;
}
/** Computed, never stored: no url → missing; a post within 30 days → active; a connector → connected; else present. */
export function channelState(channel, plays, now = new Date()) {
    if (!channel.url)
        return "missing";
    const last = effectiveLastPostAt(channel, plays);
    if (last && now.getTime() - Date.parse(last) <= ACTIVE_WINDOW_MS)
        return "active";
    return channel.connector ? "connected" : "present";
}
/** Read a product's profile, scorecard and plays into one state. */
export async function readProductState(id, root = projectRoot()) {
    const [profile, scorecard, plays] = await Promise.all([
        readProduct(id, root),
        readScorecard(id, root),
        listPlays(id, root),
    ]);
    return { profile, scorecard, plays };
}
/** Board/tool view of one product; recommended channels sort first, otherwise scorecard order. */
export function summarizeProduct(state, now = new Date()) {
    const recommended = new Set(state.profile.recommendations.map((r) => r.channel));
    const plays = state.plays.map((p) => p.frontmatter);
    const channels = state.scorecard.channels.map((ch) => ({
        ...ch,
        lastPostAt: effectiveLastPostAt(ch, plays),
        state: channelState(ch, plays, now),
        recommended: recommended.has(ch.id),
    }));
    channels.sort((a, b) => Number(b.recommended) - Number(a.recommended));
    return {
        ...state.profile,
        channels,
        plays: state.plays.map(playSummary),
        docs: [],
        gaps: [],
        steps: [],
        nextStep: null,
        waiting: {
            toApprove: plays.filter((p) => p.status === "drafted").length,
            toPublish: plays.filter((p) => p.status === "approved").length,
            toMeasure: 0,
            unrecorded: plays.filter((p) => p.confirmation && !p.publication).length,
        },
    };
}
/** Every product (or one, by id) summarised; `pendingShips` fills in phase `ship`. */
export async function growthOverview(productId, root = projectRoot()) {
    const ids = productId ? [productId] : (await listProducts(root)).map((p) => p.id);
    const products = [];
    for (const id of ids)
        products.push(summarizeProduct(await readProductState(id, root)));
    return { products, pendingShips: [] };
}
/** Refuse fewer than two or more than three recommendations, or one without a reason (R5). */
function checkRecommendations(recs) {
    if (recs.length < 2 || recs.length > 3) {
        throw new Error(`An audit needs two or three recommended channels, got ${recs.length}`);
    }
    const bare = recs.find((r) => r.reason.trim() === "");
    if (bare)
        throw new Error(`Recommended channel "${bare.channel}" has no reason`);
}
/** The scorecard's current metric values keyed by channel id, as one history entry; null when none. */
function historyEntry(scorecard) {
    const values = {};
    for (const ch of scorecard.channels)
        if (ch.metric)
            values[ch.id] = ch.metric.value;
    if (Object.keys(values).length === 0)
        return null;
    return { at: scorecard.checkedAt ?? nowIso(), values };
}
/**
 * Write an audit or a scorecard refresh (R5, R6). `baseVersion` is checked against the profile's
 * version. A profile patch that sets `areas` or `recommendations` is an audit: it needs 2–3
 * recommendations with reasons and stamps `auditedAt`. A scorecard patch appends the previous
 * numbers to `history`, keeping the newest `GROWTH_HISTORY_CAP`. Plays, notes and digests are untouched.
 */
export async function writeGrowthProfile(input, root = projectRoot()) {
    if (!input.profile && !input.scorecard)
        throw new Error("Nothing to write: pass profile, scorecard or both");
    const slug = productSlug(input.productId);
    const current = await readProduct(input.productId, root);
    if (typeof input.baseVersion === "number" && input.baseVersion !== current.version) {
        throw new Error(`version conflict: product ${input.productId} is at v${current.version}, write expected v${input.baseVersion}`);
    }
    const now = nowIso();
    const patch = input.profile ?? {};
    const isAudit = patch.areas !== undefined || patch.recommendations !== undefined;
    const profile = ProductProfileSchema.parse({
        ...current,
        ...patch,
        areas: { ...current.areas, ...patch.areas },
        version: current.version + 1,
        auditedAt: isAudit ? now : current.auditedAt,
    });
    if (isAudit)
        checkRecommendations(profile.recommendations);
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
