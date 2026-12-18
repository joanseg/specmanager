// Growth mode self-test — runs against @specmanager/core in a throwaway temp root.
// Exits non-zero on the first failure.
//
// Usage: node dist/selftest-growth.js
//
// Covers: Builder-only baseline (no manifest `products`, no growth line, Commands line
// lists /specmanager-growth); two independent products; the slug `init` refused; all four
// channel states and the 30-day decay; the 2–3 recommendations rule and a blank reason;
// a re-audit that rewrites both files and appends `history` (cap 26); a stale
// `baseVersion` conflict; the manifest entry and the CLAUDE.md growth line; every play move
// and refusal (create gates, idea → drafted, approve with the body hash, Back to draft, edit
// after approval, a frozen published text), plays in the overview, plain-text channels, and a
// re-audit that leaves every play file byte for byte; growth docs (gates, ids, dated paths,
// conflicts, docs[] in the overview); one case per `nextGrowthStep` branch and the rule order;
// both measure windows (7 days, 30 for seo/docs/blog) and the waiting counts; ship-to-content
// (zero products, the only product, growthProduct, lesson repo tags, the pending list, null, a
// re-approved walkthrough, the only phase's walkthrough, an unaudited product, a deleted product);
// the publish consent chain (every confirmPlay and recordPublish refusal, the exact body, the
// unrecorded count, manual and connector records, the frozen body, `active` after a publish);
// results (the published gate, stored fields, `usual`, a scorecard refresh appending `history`,
// research next after a result); voice.md (path, id, in-place rewrite), fanout and launch
// origins and scheduledFor through a round trip, and dated doc names; gap handoff (one draft
// feature per gap with its growth origin, idempotence per product and gap, a re-audit that does
// not offer a handed-off gap again); data sources (an old profile with no lists, `present: null`,
// a full audit, every refused source-list write, a source id in areas; all five source states,
// the `where` fallback, the `seo` channel connected only through a connected search source, a
// legacy source gap cleared, a re-audit replacing both lists); the `reddit` preset.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createHash } from "node:crypto";
import {
  ACTIVE_WINDOW_MS,
  CHANNEL_PRESETS,
  DATA_SOURCES,
  dataSourceStates,
  searchConnected,
  SURFACE_IDS,
  type DataSourceEntry,
  type Surface,
  CONFIRM_TTL_MS,
  confirmPlay,
  recordPublish,
  recordResult,
  playUsual,
  createDocument,
  createTask,
  growthPendingFile,
  readFeature,
  readPendingShips,
  setFeatureProduct,
  setStatus,
  shipToContent,
  type Feature,
  GROWTH_HISTORY_CAP,
  buildManifest,
  channelState,
  createFeature,
  createPlay,
  createGrowthDoc,
  createProduct,
  growthDir,
  growthOverview,
  growthSteps,
  handoffGrowthGaps,
  listFeatures,
  measureDueAt,
  nextGrowthStep,
  PlayFrontmatterSchema,
  productDigestsDir,
  productNotesDir,
  readDoc,
  readGrowthDocById,
  readProduct,
  readProductState,
  summarizeProduct,
  writeDoc,
  writeGrowthDoc,
  type PlayFrontmatter,
  type PlayRecord,
  initProject,
  isPlainTextChannel,
  listPlays,
  listProducts,
  productPlaysDir,
  productProfileFile,
  productScorecardFile,
  readPlayById,
  readScorecard,
  renderBlock,
  setPlayApproval,
  writeGrowthProfile,
  writePlay,
  type ScorecardChannel,
} from "./core/index.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`ok — ${message}`);
}

/** Assert `fn` rejects with an error whose message contains `fragment`. */
async function rejects(fn: () => Promise<unknown>, fragment: string, message: string): Promise<void> {
  try {
    await fn();
  } catch (err) {
    const text = (err as Error).message;
    assert(text.includes(fragment), `${message} (got: ${text})`);
    return;
  }
  throw new Error(`FAIL: ${message} — expected a rejection containing "${fragment}"`);
}

const DAY = 24 * 60 * 60 * 1000;
// Real time: `growthOverview` reads the clock, so fixtures stay relative to it.
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY).toISOString();
const connector = { name: "x-mcp", read: true, post: false };

function channel(id: string, over: Partial<ScorecardChannel> = {}): ScorecardChannel {
  return {
    id,
    url: `https://example.com/${id}`,
    connector: null,
    lastPostAt: null,
    lastPostSource: null,
    metric: null,
    ...over,
  };
}

const recs = (...channels: string[]) => channels.map((c) => ({ channel: c, reason: `because ${c}` }));

async function main(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-growth-"));
  console.log(`tmp root: ${root}`);
  await initProject(root);

  // 1. Builder-only baseline.
  await createFeature("Builder feature", root);
  const m0 = await buildManifest(root);
  assert(!("products" in m0), "Builder-only manifest has no products key");
  const block0 = await renderBlock(root);
  assert(!block0.includes("Growth products"), "no Growth products line without products");
  const commands0 = block0.split("\n").find((l) => l.includes("`/specmanager-prd`"));
  assert(commands0?.includes("`/specmanager-growth`"), "Commands line lists /specmanager-growth");
  assert(
    await fs.stat(growthDir(root)).then(() => false, () => true),
    "no growth/ folder in a Builder-only project"
  );

  // 2. The slug `init` is refused.
  await rejects(() => createProduct({ title: "Init", site: "https://x.dev", repos: [] }, root), "reserved", "slug init refused");

  // 3. Two independent products.
  const a = await createProduct({ title: "Acme Wallet", site: "https://acme.example", repos: ["../acme"] }, root);
  const b = await createProduct({ title: "Zeta Docs", site: "https://zeta.example", repos: [], code: "ZD" }, root);
  assert(a.id === "product-acme-wallet" && a.code === "AW", "product A id and default code");
  assert(b.id === "product-zeta-docs" && b.code === "ZD", "product B id and given code");
  assert(a.repos[0]?.name === "acme", "repo path resolved to its basename");
  assert(a.auditedAt === null && a.version === 1, "a new product is unaudited at v1");
  const products = await listProducts(root);
  assert(products.length === 2, "listProducts returns both products");
  for (const p of [a, b]) {
    await fs.stat(productProfileFile(p.slug, root));
    await fs.stat(productScorecardFile(p.slug, root));
  }
  assert(true, "each product has its own profile.json and scorecard.json");

  // 4. Recommendation rules.
  await rejects(
    () => writeGrowthProfile({ productId: a.id, profile: { recommendations: recs("x") } }, root),
    "two or three",
    "one recommendation refused"
  );
  await rejects(
    () => writeGrowthProfile({ productId: a.id, profile: { recommendations: recs("x", "blog", "seo", "docs") } }, root),
    "two or three",
    "four recommendations refused"
  );
  await rejects(
    () =>
      writeGrowthProfile(
        { productId: a.id, profile: { recommendations: [{ channel: "x", reason: "ok" }, { channel: "blog", reason: "  " }] } },
        root
      ),
    "has no reason",
    "a blank reason refused"
  );
  assert((await listProducts(root))[0]?.version === 1, "refused audits leave the profile untouched");

  // 5. Audits: A has missing + present; B has connected + active (fresh and decayed).
  const auditA = await writeGrowthProfile(
    {
      productId: a.id,
      baseVersion: 1,
      profile: { audience: "people paid in USD", recommendations: recs("x", "blog") },
      scorecard: {
        checkedAt: daysAgo(1),
        channels: [
          channel("blog", { url: null }),
          channel("x", { metric: { label: "followers", value: 100, asOf: daysAgo(1), source: "public" } }),
        ],
      },
    },
    root
  );
  assert(auditA.profile.version === 2 && auditA.profile.auditedAt !== null, "audit bumps version and stamps auditedAt");
  assert(auditA.scorecard.history.length === 0, "first scorecard write has no prior numbers to keep");

  await writeGrowthProfile(
    {
      productId: b.id,
      profile: { recommendations: recs("github", "hacker-news", "newsletter") },
      scorecard: {
        checkedAt: daysAgo(1),
        channels: [
          channel("github", { connector }),
          channel("newsletter", { lastPostAt: daysAgo(5), lastPostSource: "public" }),
          channel("linkedin", { connector, lastPostAt: daysAgo(31), lastPostSource: "connector" }),
        ],
      },
    },
    root
  );

  // 6. Channel states and the 30-day decay, at a fixed `now`.
  const base = channel("x");
  assert(channelState({ ...base, url: null }, [], NOW) === "missing", "no url → missing");
  assert(channelState(base, [], NOW) === "present", "url, no connector, no recent post → present");
  assert(channelState({ ...base, connector }, [], NOW) === "connected", "url + connector → connected");
  assert(channelState({ ...base, lastPostAt: daysAgo(5) }, [], NOW) === "active", "post 5 days ago → active");
  const edge = new Date(NOW.getTime() - ACTIVE_WINDOW_MS).toISOString();
  assert(channelState({ ...base, lastPostAt: edge }, [], NOW) === "active", "post exactly 30 days ago → still active");
  assert(channelState({ ...base, lastPostAt: daysAgo(31) }, [], NOW) === "present", "post 31 days ago decays to present");
  assert(
    channelState({ ...base, connector, lastPostAt: daysAgo(31) }, [], NOW) === "connected",
    "connected channel with a 31-day-old post decays to connected"
  );
  assert(
    channelState(base, [{ channel: "x", publication: { at: daysAgo(2) } }], NOW) === "active",
    "a recent published play makes the channel active"
  );
  assert(
    channelState(base, [{ channel: "blog", publication: { at: daysAgo(2) } }], NOW) === "present",
    "a play on another channel does not count"
  );

  // 7. Overview: two products, channels covering all four states, recommended first.
  const overview = await growthOverview(undefined, root);
  assert(overview.products.length === 2, "overview has two products");
  const states = new Set<string>();
  for (const p of overview.products) {
    console.log(`  ${p.title} [${p.code}]: ${p.channels.map((c) => `${c.id}=${c.state}`).join(", ")}`);
    for (const c of p.channels) states.add(c.state);
    const firstPlain = p.channels.findIndex((c) => !c.recommended);
    assert(
      firstPlain === -1 || p.channels.slice(firstPlain).every((c) => !c.recommended),
      `${p.title}: recommended channels sort first`
    );
  }
  for (const s of ["missing", "present", "connected", "active"]) assert(states.has(s), `overview covers state ${s}`);
  const pb = overview.products.find((p) => p.id === b.id)!;
  assert(
    pb.channels.find((c) => c.id === "linkedin")?.state === "connected",
    "linkedin's 31-day-old post reads as connected in the overview"
  );

  // 8. Stale baseVersion conflict.
  await rejects(
    () => writeGrowthProfile({ productId: a.id, baseVersion: 1, profile: { pitch: "late" } }, root),
    "version conflict",
    "stale baseVersion refused"
  );

  // 9. Re-audit rewrites both files and appends history, capped at 26.
  const before = await readScorecard(a.id, root);
  const reaudit = await writeGrowthProfile(
    {
      productId: a.id,
      baseVersion: 2,
      profile: { recommendations: recs("x", "seo") },
      scorecard: {
        channels: [
          channel("blog", { url: null }),
          channel("x", { metric: { label: "followers", value: 150, asOf: daysAgo(0), source: "public" } }),
        ],
      },
    },
    root
  );
  assert(reaudit.profile.version === 3, "re-audit bumps the profile to v3");
  assert(reaudit.scorecard.version === before.version + 1, "re-audit bumps the scorecard version");
  assert(
    reaudit.scorecard.history.length === 1 && reaudit.scorecard.history[0]?.values.x === 100,
    "re-audit appends the previous numbers to history"
  );
  const onDisk = JSON.parse(await fs.readFile(productProfileFile(a.slug, root), "utf8"));
  assert(onDisk.recommendations[1].channel === "seo", "profile.json rewritten on disk");
  const cardOnDisk = JSON.parse(await fs.readFile(productScorecardFile(a.slug, root), "utf8"));
  assert(cardOnDisk.channels[1].metric.value === 150, "scorecard.json rewritten on disk");

  for (let i = 0; i < GROWTH_HISTORY_CAP + 4; i++) {
    await writeGrowthProfile(
      {
        productId: a.id,
        scorecard: { channels: [channel("x", { metric: { label: "followers", value: 200 + i, asOf: NOW.toISOString(), source: "public" } })] },
      },
      root
    );
  }
  const capped = await readScorecard(a.id, root);
  assert(capped.history.length === GROWTH_HISTORY_CAP, `history capped at ${GROWTH_HISTORY_CAP}`);
  assert(
    capped.history[capped.history.length - 1]?.values.x === 200 + GROWTH_HISTORY_CAP + 2,
    "history keeps the newest entries"
  );

  // 10. Manifest entry and the CLAUDE.md growth line.
  const m1 = await buildManifest(root);
  assert(
    JSON.stringify(m1.products) ===
      JSON.stringify([
        { id: a.id, slug: a.slug, title: a.title, code: a.code },
        { id: b.id, slug: b.slug, title: b.title, code: b.code },
      ]),
    "manifest products lists both products, oldest first"
  );
  const block1 = await renderBlock(root);
  assert(
    block1.includes(
      "**Growth products:** [Acme Wallet](./.claude/specs/growth/acme-wallet/) · [Zeta Docs](./.claude/specs/growth/zeta-docs/)"
    ),
    "CLAUDE.md block carries the Growth products line"
  );

  await playChecks(root, a.id, a.slug, b.id);
  await docChecks(root);
  await stepChecks(root);
  await consentChecks(root);
  await resultChecks(root);
  await formatChecks(root);
  await shipChecks();
  await gapChecks();
  await insightChecks();
  await sourceProfileChecks();
  await sourceStateChecks();

  await fs.rm(root, { recursive: true, force: true });
  console.log("selftest-growth: all checks passed");
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** Every play byte under a product's plays/, keyed by file name. */
async function playBytes(slug: string, root: string): Promise<Map<string, string>> {
  const dir = productPlaysDir(slug, root);
  const out = new Map<string, string>();
  for (const name of (await fs.readdir(dir)).sort()) out.set(name, await fs.readFile(path.join(dir, name), "utf8"));
  return out;
}

/** 11. Play transitions and refusals; 12. a re-audit keeps every play. */
async function playChecks(root: string, aId: string, aSlug: string, bId: string): Promise<void> {
  // Create gates.
  const fresh = await createProduct({ title: "Unaudited", site: "https://u.example", repos: [] }, root);
  await rejects(
    () => createPlay({ productId: fresh.id, title: "Too early", channel: "x", hook: "h" }, root),
    "no audit yet",
    "createPlay on an unaudited product refused"
  );
  await rejects(() => createPlay({ productId: aId, title: "No hook", channel: "x" }, root), "needs a hook", "a play without a hook refused");
  await rejects(() => createPlay({ productId: aId, title: "No channel", channel: " ", hook: "h" }, root), "needs a channel", "a play without a channel refused");
  const ship = await createPlay(
    { productId: aId, title: "Changelog entry", channel: "changelog", origin: { kind: "ship", featureId: "feat-x", walkthroughId: "wt-x", template: "changelog" } },
    root
  );
  assert(ship.frontmatter.status === "idea" && ship.frontmatter.hook === "", "a ship card needs no hook and starts as an idea");

  // idea → drafted, body byte for byte.
  const idea = await createPlay(
    { productId: aId, title: "Launch thread", channel: "x", hook: "Get paid in dollars", origin: { kind: "notes", docId: "gdoc-acme-wallet-r" } },
    root
  );
  const id = idea.frontmatter.id;
  assert(id === "play-acme-wallet-launch-thread" && idea.frontmatter.status === "idea", "an empty body makes an idea with a play-<product>-<slug> id");
  const social = "#USDC \\_under_ <https://acme.example>\n\n\n1/ no markdown here  \n";
  const drafted = await writePlay({ id, body: social, baseVersion: 1 }, root);
  assert(drafted.frontmatter.status === "drafted" && drafted.frontmatter.version === 2, "a non-empty body moves the idea to drafted");
  assert((await readPlayById(id, root)).body === social, "the social body reads back byte for byte");
  await rejects(() => writePlay({ id, body: "late", baseVersion: 1 }, root), "version conflict", "a stale baseVersion on writePlay refused");
  await rejects(() => readPlayById("play-acme-wallet-nope", root), "not found", "an unknown play id is not found");

  // Approval and its hash.
  await rejects(() => setPlayApproval(ship.frontmatter.id, true, root), "only a drafted play", "approving an idea refused");
  await rejects(() => setPlayApproval(id, false, root), "only an approved play", "Back to draft on a drafted play refused");
  const blank = await createPlay({ productId: aId, title: "Blank", channel: "x", hook: "h", body: "draft" }, root);
  await writePlay({ id: blank.frontmatter.id, body: "   " }, root);
  await rejects(() => setPlayApproval(blank.frontmatter.id, true, root), "empty draft", "approving a blank draft refused");
  const approved = await setPlayApproval(id, true, root);
  assert(approved.frontmatter.status === "approved", "drafted → approved");
  assert(
    approved.frontmatter.approval?.bodyHash === sha256(social) && approved.frontmatter.approval?.version === approved.frontmatter.version,
    "approval stores the SHA-256 of the stored body and the approved version"
  );
  const back = await setPlayApproval(id, false, root);
  assert(back.frontmatter.status === "drafted" && back.frontmatter.approval === undefined, "Back to draft clears the approval");

  // Edit after approval (R21): each of body, title, hook, channel returns the play to drafted.
  for (const [field, patch] of [
    ["body", { body: social + "!" }],
    ["title", { title: "Launch thread v2" }],
    ["hook", { hook: "A new hook" }],
    ["channel", { channel: "linkedin" }],
  ] as const) {
    await setPlayApproval(id, true, root);
    const edited = await writePlay({ id, ...patch }, root);
    assert(
      edited.frontmatter.status === "drafted" && !edited.frontmatter.approval && !edited.frontmatter.confirmation,
      `changing the ${field} of an approved play returns it to drafted`
    );
  }
  const reapproved = await setPlayApproval(id, true, root);
  const same = await writePlay({ id, body: (await readPlayById(id, root)).body }, root);
  assert(same.frontmatter.status === "approved" && same.frontmatter.approval?.bodyHash === reapproved.frontmatter.approval?.bodyHash, "a write that changes nothing keeps the approval");

  // A published play's text is frozen (status set by hand until the publish rows land).
  const frozen = await createPlay({ productId: aId, title: "Posted", channel: "x", hook: "h", body: "posted text" }, root);
  const raw = await fs.readFile(frozen.filePath, "utf8");
  await fs.writeFile(frozen.filePath, raw.replace("status: drafted", "status: published"), "utf8");
  await rejects(() => writePlay({ id: frozen.frontmatter.id, body: "rewrite" }, root), "record of what was posted", "a published play's body refused");
  await rejects(() => writePlay({ id: frozen.frontmatter.id, title: "rename" }, root), "record of what was posted", "a published play's title refused");
  await rejects(() => setPlayApproval(frozen.frontmatter.id, false, root), "only an approved play", "a published play cannot go back to draft");

  // A malformed play file is skipped.
  await fs.writeFile(path.join(productPlaysDir(aSlug, root), "broken.md"), "---\nid: 3\n---\nbody", "utf8");
  const plays = await listPlays(aId, root);
  assert(plays.length === 4 && plays.every((p) => p.frontmatter.productId === aId), "listPlays skips a malformed file");

  // Overview carries the plays and the waiting counts; channel text modes.
  const pa = (await growthOverview(aId, root)).products[0]!;
  assert(pa.plays.length === 4 && pa.plays.some((p) => p.id === id && p.status === "approved"), "the overview lists the product's plays");
  assert(pa.waiting.toApprove === 1 && pa.waiting.toPublish === 1, "waiting counts one draft to approve and one play to publish");
  assert((await growthOverview(bId, root)).products[0]!.plays.length === 0, "another product's plays stay separate");
  assert(isPlainTextChannel("x") && isPlainTextChannel("linkedin") && isPlainTextChannel("my-forum"), "social and custom channels are plain text");
  assert(["seo", "docs", "blog", "changelog", "github"].every((c) => !isPlainTextChannel(c)), "seo, docs, blog, changelog, github are markdown");

  // 12. A re-audit (write_growth_profile) leaves every play file byte for byte.
  const beforeAudit = await playBytes(aSlug, root);
  const profile = (await listProducts(root)).find((p) => p.id === aId)!;
  await writeGrowthProfile(
    {
      productId: aId,
      baseVersion: profile.version,
      profile: { recommendations: recs("x", "linkedin") },
      scorecard: { channels: [channel("x"), channel("linkedin")] },
    },
    root
  );
  const afterAudit = await playBytes(aSlug, root);
  assert(
    afterAudit.size === beforeAudit.size && [...beforeAudit].every(([name, text]) => afterAudit.get(name) === text),
    `a re-audit keeps all ${beforeAudit.size} play files byte for byte`
  );
}

/** 13. Growth docs: gate, dated paths and ids, conflicts, docs[] in the overview. */
async function docChecks(root: string): Promise<void> {
  const p = await createProduct({ title: "Docs Co", site: "https://docs.example", repos: [], code: "DC" }, root);
  await rejects(
    () => createGrowthDoc({ productId: p.id, kind: "research", title: "Too early" }, root),
    "no audit yet",
    "createGrowthDoc on an unaudited product refused"
  );
  await writeGrowthProfile({ productId: p.id, profile: { recommendations: recs("x", "blog") } }, root);
  const date = new Date().toISOString().slice(0, 10);
  const note = await createGrowthDoc({ productId: p.id, kind: "research", title: "What works", body: "# Niche\n" }, root);
  assert(note.frontmatter.id === `gdoc-docs-co-${date}-research`, "a research note's id is gdoc-<product>-<date>-research");
  assert(note.filePath === path.join(productNotesDir(p.slug, root), `${date}-research.md`), "a research note lives at notes/<date>-research.md");
  assert(note.frontmatter.version === 1 && note.frontmatter.kind === "research", "a new note is v1 of its kind");
  const again = await createGrowthDoc({ productId: p.id, kind: "research", title: "Second pass" }, root);
  assert(again.frontmatter.id === `gdoc-docs-co-${date}-research-2`, "a second note of one kind on one day gets a -2 stem");
  for (const kind of ["competitors", "ai-visibility"] as const) {
    const d = await createGrowthDoc({ productId: p.id, kind, title: kind }, root);
    assert(d.filePath === path.join(productNotesDir(p.slug, root), `${date}-${kind}.md`), `a ${kind} note lives at notes/<date>-${kind}.md`);
  }
  const digest = await createGrowthDoc({ productId: p.id, kind: "digest", title: "Week" }, root);
  assert(
    digest.frontmatter.id === `gdoc-docs-co-${date}` && digest.filePath === path.join(productDigestsDir(p.slug, root), `${date}.md`),
    "a digest lives at digests/<date>.md with id gdoc-<product>-<date>"
  );
  await rejects(() => createGrowthDoc({ productId: p.id, kind: "research", title: " " }, root), "needs a title", "a doc without a title refused");

  const written = await writeGrowthDoc({ id: note.frontmatter.id, body: "# Niche v2\n", baseVersion: 1 }, root);
  assert(written.frontmatter.version === 2, "writeGrowthDoc bumps the version");
  assert((await readGrowthDocById(note.frontmatter.id, root)).body.includes("Niche v2"), "the saved body reads back by id");
  await rejects(() => writeGrowthDoc({ id: note.frontmatter.id, body: "late", baseVersion: 1 }, root), "version conflict", "a stale baseVersion on writeGrowthDoc refused");
  await rejects(() => readGrowthDocById("gdoc-docs-co-nope", root), "not found", "an unknown growth doc id is not found");
  await rejects(() => readGrowthDocById("play-docs-co-x", root), "Not a growth doc id", "a non-gdoc id refused");

  const summary = (await growthOverview(p.id, root)).products[0]!;
  assert(summary.docs.length === 5, "docs[] lists the product's five docs");
  assert(summary.docs[0]?.id === note.frontmatter.id && summary.docs[0]?.version === 2, "docs[] is oldest first with the current version");
  assert((await growthOverview(undefined, root)).products.filter((x) => x.id !== p.id).every((x) => x.docs.length === 0), "other products' docs stay separate");
}

/**
 * 15. The publish consent chain: every confirmPlay and recordPublish refusal, the exact body
 * returned, the unrecorded count, both publish paths, the frozen body, and `active` after.
 */
async function consentChecks(root: string): Promise<void> {
  const p = await createProduct({ title: "Consent Co", site: "https://consent.example", repos: [], code: "CC" }, root);
  await writeGrowthProfile(
    { productId: p.id, profile: { recommendations: recs("x", "blog") }, scorecard: { channels: [channel("x"), channel("blog")] } },
    root
  );
  const text = "Ship day.\n\n#USDC \\_raw_ <https://consent.example>  \n";
  const play = await createPlay({ productId: p.id, title: "Ship day", channel: "x", hook: "h", body: text }, root);
  const id = play.frontmatter.id;
  const current = async () => (await readPlayById(id, root)).frontmatter;
  const summary = async () => (await growthOverview(p.id, root)).products[0]!;

  // confirmPlay refusals.
  await rejects(() => confirmPlay({ id, baseVersion: 1 }, root), "only an approved play", "confirmPlay on a drafted play refused");
  await rejects(() => confirmPlay({ id: `play-${p.slug}-nope`, baseVersion: 1 }, root), "not found", "confirmPlay on an unknown play refused");
  let approved = await setPlayApproval(id, true, root);
  await rejects(
    () => confirmPlay({ id, baseVersion: approved.frontmatter.version - 1 }, root),
    "version conflict",
    "confirmPlay with a stale baseVersion refused"
  );
  assert((await current()).confirmation === undefined, "a refused confirm stamps nothing");
  const raw = await fs.readFile(play.filePath, "utf8");
  await fs.writeFile(play.filePath, raw.replace("Ship day.", "Ship night."), "utf8");
  await rejects(
    () => confirmPlay({ id, baseVersion: approved.frontmatter.version }, root),
    "changed after approval",
    "confirmPlay on a body edited outside core refused"
  );
  const reverted = await current();
  assert(reverted.status === "drafted" && !reverted.approval && !reverted.confirmation, "a hash mismatch returns the play to drafted");
  await fs.writeFile(play.filePath, (await fs.readFile(play.filePath, "utf8")).replace("Ship night.", "Ship day."), "utf8");

  // recordPublish refusals before any confirmation.
  approved = await setPlayApproval(id, true, root);
  await rejects(
    () => recordPublish({ id, via: "manual", url: "https://x.example/1" }, root),
    "no confirmation",
    "recordPublish without a confirmation refused"
  );

  // A good confirmation returns the exact approved body.
  const confirmed = await confirmPlay({ id, baseVersion: approved.frontmatter.version }, root);
  assert(confirmed.body === text, "confirmPlay returns the exact body, byte for byte");
  const c = confirmed.frontmatter.confirmation!;
  assert(
    confirmed.frontmatter.status === "approved" && c.bodyHash === sha256(text) && c.version === confirmed.frontmatter.version,
    "confirmPlay stamps confirmation { at, version, bodyHash } and keeps the play approved"
  );
  let s = await summary();
  assert(s.waiting.unrecorded === 1 && s.nextStep === "publish", "a confirmed, unpublished play counts as unrecorded and makes publish next");

  // recordPublish refusals with a confirmation.
  for (const url of ["", "   ", "not a link", "ftp://x.example/1"]) {
    await rejects(() => recordPublish({ id, via: "manual", url }, root), "needs the link", `recordPublish with url ${JSON.stringify(url)} refused`);
  }
  await patchPlay(confirmed, { confirmation: { ...c, at: new Date(Date.now() - CONFIRM_TTL_MS - 1000).toISOString() } });
  await rejects(() => recordPublish({ id, via: "manual", url: "https://x.example/1" }, root), "over an hour old", "a confirmation over an hour old refused");
  await patchPlay(confirmed, { confirmation: { ...c, version: c.version - 1 } });
  await rejects(() => recordPublish({ id, via: "manual", url: "https://x.example/1" }, root), "no confirmation", "a confirmation of an older version refused");
  await patchPlay(confirmed, { confirmation: { ...c, bodyHash: sha256("other") } });
  await rejects(() => recordPublish({ id, via: "manual", url: "https://x.example/1" }, root), "no confirmation", "a confirmation of other text refused");
  assert((await current()).status === "approved", "refused records leave the play approved");

  // Manual path: confirm again, then record with the pasted link.
  const again = await confirmPlay({ id, baseVersion: (await current()).version }, root);
  assert(again.frontmatter.confirmation!.at >= c.at, "an expired play can be confirmed again");
  const published = await recordPublish({ id, via: "manual", url: "https://x.example/status/1" }, root);
  const pub = published.frontmatter;
  assert(
    pub.status === "published" && pub.publication?.via === "manual" && pub.publication.url === "https://x.example/status/1",
    "recordPublish (manual) moves the play to published with the link"
  );
  assert((await readPlayById(id, root)).body === text, "the published body is the confirmed text, byte for byte");
  await rejects(() => writePlay({ id, body: "rewrite" }, root), "record of what was posted", "a published play's body is frozen");
  await rejects(() => recordPublish({ id, via: "manual", url: "https://x.example/2" }, root), "is published", "a second record on a published play refused");
  await rejects(() => confirmPlay({ id, baseVersion: pub.version }, root), "is published", "confirming a published play refused");
  s = await summary();
  const x = s.channels.find((ch) => ch.id === "x")!;
  assert(s.waiting.unrecorded === 0 && s.plays.find((q) => q.id === id)?.url === "https://x.example/status/1", "after the record nothing is unrecorded and the card carries the url");
  assert(x.state === "active" && x.lastPostAt === pub.publication!.at, "the channel is active after a publish, dated by the publication");

  // Connector path names the connector.
  const second = await createPlay({ productId: p.id, title: "Blog post", channel: "blog", hook: "h", body: "# Post\n" }, root);
  const ok2 = await setPlayApproval(second.frontmatter.id, true, root);
  await confirmPlay({ id: second.frontmatter.id, baseVersion: ok2.frontmatter.version }, root);
  const viaConnector = await recordPublish({ id: second.frontmatter.id, via: "connector", url: "https://blog.example/post", connector: "blog-mcp" }, root);
  assert(
    viaConnector.frontmatter.publication?.via === "connector" && viaConnector.frontmatter.publication.connector === "blog-mcp",
    "recordPublish (connector) stores the connector"
  );

  // An edit after confirming clears the confirmation, so the old one cannot be recorded.
  const third = await createPlay({ productId: p.id, title: "Edited", channel: "x", hook: "h", body: "v1" }, root);
  const ok3 = await setPlayApproval(third.frontmatter.id, true, root);
  await confirmPlay({ id: third.frontmatter.id, baseVersion: ok3.frontmatter.version }, root);
  const edited = await writePlay({ id: third.frontmatter.id, body: "v2" }, root);
  assert(edited.frontmatter.status === "drafted" && !edited.frontmatter.confirmation, "an edit after confirming clears the confirmation");
  await rejects(
    () => recordPublish({ id: third.frontmatter.id, via: "manual", url: "https://x.example/3" }, root),
    "only an approved",
    "recordPublish after an edit refused"
  );
}

/**
 * 16. Results: the published gate, the stored fields, `usual` (median of the channel's earlier
 * measured plays for one metric, null under two), a scorecard refresh that appends `history`,
 * and research as the next step after a result.
 */
async function resultChecks(root: string): Promise<void> {
  const p = await createProduct({ title: "Result Co", site: "https://result.example", repos: [], code: "RC" }, root);
  const metric = (value: number) => ({ label: "likes", value, asOf: new Date().toISOString(), source: "x analytics" });
  await writeGrowthProfile(
    {
      productId: p.id,
      profile: { recommendations: recs("x", "blog") },
      scorecard: { channels: [channel("x", { metric: metric(50) }), channel("blog")] },
    },
    root
  );
  await createGrowthDoc({ productId: p.id, kind: "research", title: "What works" }, root);
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const publish = async (title: string, channelId = "x") => {
    const play = await createPlay({ productId: p.id, title, channel: channelId, hook: "h", body: `${title} text` }, root);
    const ok = await setPlayApproval(play.frontmatter.id, true, root);
    await confirmPlay({ id: play.frontmatter.id, baseVersion: ok.frontmatter.version }, root);
    return recordPublish({ id: play.frontmatter.id, via: "manual", url: `https://x.example/${play.frontmatter.id}` }, root);
  };
  const usualOf = async (id: string) => (await growthOverview(p.id, root)).products[0]!.plays.find((x) => x.id === id)!.usual;
  const good = { metrics: { likes: 10 }, source: "x analytics", worked: true };

  // The gate: only a published play takes a result.
  const draft = await createPlay({ productId: p.id, title: "Draft", channel: "x", hook: "h", body: "t" }, root);
  await rejects(() => recordResult({ id: draft.frontmatter.id, ...good }, root), "only a published play", "recordResult on a drafted play refused");
  await setPlayApproval(draft.frontmatter.id, true, root);
  await rejects(() => recordResult({ id: draft.frontmatter.id, ...good }, root), "only a published play", "recordResult on an approved play refused");
  await rejects(() => recordResult({ id: `play-${p.slug}-nope`, ...good }, root), "not found", "recordResult on an unknown play refused");

  const first = await publish("First");
  const id1 = first.frontmatter.id;
  assert((await usualOf(id1)) === null, "a published play with no measured plays on its channel has usual null");
  await rejects(() => recordResult({ id: id1, ...good, metrics: {} }, root), "at least one metric", "a result with no metrics refused");
  await rejects(() => recordResult({ id: id1, ...good, metrics: { likes: Number.NaN } }, root), "finite number", "a non-finite metric refused");
  await rejects(() => recordResult({ id: id1, ...good, source: "  " }, root), "source", "a result without a source refused");
  assert((await readPlayById(id1, root)).frontmatter.status === "published", "refused results leave the play published");

  // Stored fields.
  const measured = await recordResult({ id: id1, metrics: { likes: 10, replies: 2 }, source: "x analytics", worked: true, note: "Above usual" }, root);
  const r = measured.frontmatter.result!;
  assert(measured.frontmatter.status === "measured" && measured.frontmatter.version === first.frontmatter.version + 1, "recordResult moves the play to measured and bumps the version");
  assert(
    r.metrics.likes === 10 && r.metrics.replies === 2 && r.source === "x analytics" && r.worked === true && r.note === "Above usual" && typeof r.at === "string",
    "the result stores metrics, source, the worked mark, the note and its time"
  );
  assert((await readPlayById(id1, root)).body === "First text", "the measured body is the published text");
  await rejects(() => writePlay({ id: id1, body: "rewrite" }, root), "record of what was posted", "a measured play's body is frozen");
  await rejects(() => recordResult({ id: id1, ...good }, root), "is measured", "a second result on a measured play refused");
  const card = (await growthOverview(p.id, root)).products[0]!.plays.find((x) => x.id === id1)!;
  assert(card.status === "measured" && card.worked === true && card.usual === null, "the card carries measured, worked and usual null for the first result");

  // usual: median of the same metric over the channel's earlier measured plays; null under two.
  await tick();
  const second = await publish("Second");
  await recordResult({ id: second.frontmatter.id, metrics: { likes: 30 }, source: "x analytics", worked: false }, root);
  assert((await usualOf(second.frontmatter.id)) === null, "one earlier measured play → usual null");
  await tick();
  const third = await publish("Third");
  assert((await usualOf(third.frontmatter.id)) === 20, "a published play's usual is the median of two earlier results (10, 30 → 20)");
  await recordResult({ id: third.frontmatter.id, metrics: { likes: 50 }, source: "x analytics", worked: true }, root);
  assert((await usualOf(third.frontmatter.id)) === 20, "a measured play's usual counts only plays measured before it");
  const fourth = await publish("Fourth");
  assert((await usualOf(fourth.frontmatter.id)) === 30, "the median of three results is the middle one (10, 30, 50 → 30)");
  assert((await playUsual(await readPlayById(fourth.frontmatter.id, root), root)) === 30, "playUsual (the play payload) agrees with the card");
  const blogPost = await publish("Blog", "blog");
  assert((await usualOf(blogPost.frontmatter.id)) === null, "another channel's results do not count");
  await tick();
  await recordResult({ id: fourth.frontmatter.id, metrics: { views: 900 }, source: "x analytics", worked: true }, root);
  assert((await usualOf(fourth.frontmatter.id)) === null, "a metric no earlier play measured → usual null");

  // A scorecard refresh appends the previous numbers to history.
  const before = await readScorecard(p.id, root);
  await writeGrowthProfile({ productId: p.id, scorecard: { channels: [channel("x", { metric: metric(80) }), channel("blog")] } }, root);
  const after = await readScorecard(p.id, root);
  assert(
    after.history.length === before.history.length + 1 && after.history.at(-1)!.values.x === 50 && after.channels[0]!.metric?.value === 80,
    "a scorecard refresh after measuring appends the previous number to history"
  );

  // A result newer than the newest research note makes research the next step.
  await setPlayApproval(draft.frontmatter.id, false, root);
  const s = await stepsOf(p.id, root);
  assert(s.next === "research" && s.summary.nextStep === "research", "research is the next step after a result");
}

/**
 * 17. Voice, origins and dated docs: voice.md's path, id and in-place rewrite; `fanout` and
 * `launch` origins and `scheduledFor` through create, read, write, list and the card; dated names.
 */
async function formatChecks(root: string): Promise<void> {
  const p = await createProduct({ title: "Format Co", site: "https://format.example", repos: [], code: "FC" }, root);
  await rejects(() => createGrowthDoc({ productId: p.id, kind: "voice", title: "Voice" }, root), "no audit yet", "a voice file on an unaudited product refused");
  await writeGrowthProfile({ productId: p.id, profile: { recommendations: recs("x", "blog") } }, root);

  // Voice: one file per product, rewritten in place.
  const voice = await createGrowthDoc({ productId: p.id, kind: "voice", title: "Voice", body: "Plain, short.\n" }, root);
  assert(voice.filePath === path.join(growthDir(root), p.slug, "voice.md"), "the voice file lives at growth/<product>/voice.md");
  assert(voice.frontmatter.id === `voice-${p.slug}` && voice.frontmatter.kind === "voice" && voice.frontmatter.version === 1, "the voice file's id is voice-<product-slug>, at v1");
  const rewritten = await createGrowthDoc({ productId: p.id, kind: "voice", title: "Voice v2", body: "## x\nShorter.\n" }, root);
  assert(
    rewritten.filePath === voice.filePath &&
      rewritten.frontmatter.id === voice.frontmatter.id &&
      rewritten.frontmatter.version === 2 &&
      rewritten.frontmatter.createdAt === voice.frontmatter.createdAt,
    "a second voice call rewrites the same file in place, keeping id and createdAt and bumping the version"
  );
  const read = await readGrowthDocById(`voice-${p.slug}`, root);
  assert(read.body === "## x\nShorter.\n" && read.frontmatter.title === "Voice v2", "the voice file reads back by id with the new body");
  const edited = await writeGrowthDoc({ id: read.frontmatter.id, body: "Edited.\n", baseVersion: 2 }, root);
  assert(edited.frontmatter.version === 3 && edited.filePath === voice.filePath, "writeGrowthDoc edits the voice file in place");
  const voiceDocs = (await growthOverview(p.id, root)).products[0]!.docs.filter((d) => d.kind === "voice");
  assert(voiceDocs.length === 1 && voiceDocs[0]!.id === `voice-${p.slug}`, "docs[] lists one voice doc");
  await rejects(() => readGrowthDocById("voice-nope", root), "not found", "an unknown voice id is not found");
  await rejects(() => readGrowthDocById("play-format-co-x", root), "Not a growth doc id", "a play id is not a growth doc id");

  // Dated docs: UTC date names, a -2 stem on the same day, and nothing dated for the voice file.
  const date = new Date().toISOString().slice(0, 10);
  const d1 = await createGrowthDoc({ productId: p.id, kind: "digest", title: "Week" }, root);
  const d2 = await createGrowthDoc({ productId: p.id, kind: "digest", title: "Week again" }, root);
  assert(
    path.basename(d1.filePath) === `${date}.md` && path.basename(d2.filePath) === `${date}-2.md` && d2.frontmatter.id === `gdoc-${p.slug}-${date}-2`,
    "digests are named by UTC date, a second one on a day gets -2"
  );
  const w = await createGrowthDoc({ productId: p.id, kind: "competitors", title: "Watch" }, root);
  assert(w.frontmatter.id === `gdoc-${p.slug}-${date}-competitors` && path.dirname(w.filePath) === productNotesDir(p.slug, root), "a watch note is notes/<date>-competitors.md");
  assert(!(await fs.readdir(productNotesDir(p.slug, root))).some((n) => n.includes("voice")), "no dated file is written for the voice");
  const order = (await growthOverview(p.id, root)).products[0]!.docs.map((d) => d.id);
  assert(order.join(",") === [voice.frontmatter.id, d1.frontmatter.id, d2.frontmatter.id, w.frontmatter.id].join(","), "docs[] lists in creation order");

  // Origins and scheduledFor survive a round trip.
  const parent = await createPlay({ productId: p.id, title: "Parent", channel: "blog", hook: "h", body: "# Long post\n" }, root);
  const child = await createPlay(
    { productId: p.id, title: "Thread from post", channel: "x", hook: "h", origin: { kind: "fanout", parentId: parent.frontmatter.id } },
    root
  );
  const launch = await createPlay(
    { productId: p.id, title: "Show HN", channel: "hacker-news", hook: "h", origin: { kind: "launch", venue: "hacker-news" }, scheduledFor: "2027-01-12" },
    root
  );
  await writePlay({ id: child.frontmatter.id, body: "thread text" }, root);
  await writePlay({ id: launch.frontmatter.id, body: "Show HN: Format Co", baseVersion: 1 }, root);
  const c = (await readPlayById(child.frontmatter.id, root)).frontmatter;
  const l = (await readPlayById(launch.frontmatter.id, root)).frontmatter;
  assert(c.origin?.kind === "fanout" && c.origin.parentId === parent.frontmatter.id && c.status === "drafted", "a fanout origin survives create, write and read");
  assert(l.origin?.kind === "launch" && l.origin.venue === "hacker-news" && l.scheduledFor === "2027-01-12", "a launch origin and scheduledFor survive create, write and read");
  const listed = await listPlays(p.id, root);
  assert(listed.find((x) => x.frontmatter.id === launch.frontmatter.id)?.frontmatter.scheduledFor === "2027-01-12", "listPlays keeps scheduledFor");
  const cards = (await growthOverview(p.id, root)).products[0]!.plays;
  const lc = cards.find((x) => x.id === launch.frontmatter.id)!;
  const cc = cards.find((x) => x.id === child.frontmatter.id)!;
  assert(
    lc.scheduledFor === "2027-01-12" && lc.origin?.kind === "launch" && cc.origin?.kind === "fanout" && cards.find((x) => x.id === parent.frontmatter.id)?.scheduledFor === null,
    "cards carry origins and scheduledFor (null when unset)"
  );
  const approved = await setPlayApproval(launch.frontmatter.id, true, root);
  assert(approved.frontmatter.scheduledFor === "2027-01-12" && approved.frontmatter.origin?.kind === "launch", "approval keeps the launch origin and date");
}

/** Rewrite a play's frontmatter by hand, for states whose core rows land later (publish, result). */
async function patchPlay(play: PlayRecord, patch: Partial<PlayFrontmatter>): Promise<void> {
  const current = await readDoc(play.filePath, PlayFrontmatterSchema);
  await writeDoc(play.filePath, { ...current.frontmatter, ...patch }, current.body, PlayFrontmatterSchema);
}

async function stepsOf(productId: string, root: string) {
  const state = await readProductState(productId, root);
  return { state, steps: growthSteps(state), next: nextGrowthStep(state), summary: summarizeProduct(state) };
}

/** 14. One case per `nextGrowthStep` branch, the rule order, both measure windows, waiting counts. */
async function stepChecks(root: string): Promise<void> {
  const p = await createProduct({ title: "Steps Co", site: "https://steps.example", repos: [], code: "SC" }, root);
  let s = await stepsOf(p.id, root);
  assert(s.next === "init" && s.steps.length === 1, "no audit → init, alone");

  await writeGrowthProfile({ productId: p.id, profile: { recommendations: recs("x", "blog") } }, root);
  s = await stepsOf(p.id, root);
  assert(s.next === "research", "audited, no research note → research");

  const note = await createGrowthDoc({ productId: p.id, kind: "research", title: "Notes" }, root);
  s = await stepsOf(p.id, root);
  assert(s.next === "plays" && s.summary.nextStep === "plays", "a research note and nothing else to do → plays");

  const idea = await createPlay({ productId: p.id, title: "Thread", channel: "x", hook: "h" }, root);
  s = await stepsOf(p.id, root);
  assert(s.next === "draft", "an idea with an empty body → draft");

  await writePlay({ id: idea.frontmatter.id, body: "the draft" }, root);
  s = await stepsOf(p.id, root);
  assert(s.next === "plays" && s.summary.waiting.toApprove === 1, "a draft waiting for approval is counted, not a step");

  const approved = await setPlayApproval(idea.frontmatter.id, true, root);
  s = await stepsOf(p.id, root);
  assert(s.next === "publish" && s.summary.waiting.toPublish === 1, "an approved play → publish");

  const stamp = { at: new Date().toISOString(), version: approved.frontmatter.version, bodyHash: approved.frontmatter.approval!.bodyHash };
  await patchPlay(approved, { confirmation: stamp });
  s = await stepsOf(p.id, root);
  assert(s.next === "publish" && s.summary.waiting.unrecorded === 1, "a confirmed, unpublished play → publish, counted unrecorded");

  // 7-day window on a social channel.
  const publishedAt = daysAgo(3);
  await patchPlay(approved, { status: "published", publication: { at: publishedAt, via: "manual", url: "https://x.example/1" } });
  s = await stepsOf(p.id, root);
  const play = s.state.plays.find((x) => x.frontmatter.id === idea.frontmatter.id)!;
  assert(measureDueAt(play) === new Date(Date.parse(publishedAt) + 7 * DAY).toISOString(), "an x play is due 7 days after publishing");
  const card = s.summary.plays.find((x) => x.id === idea.frontmatter.id)!;
  assert(card.measureDueAt === measureDueAt(play) && card.due === false, "the card carries measureDueAt and is not due at 3 days");
  assert(s.next === "plays" && s.summary.waiting.toMeasure === 0 && s.summary.waiting.unrecorded === 0, "published, not yet due → no measure step");

  await patchPlay(approved, { publication: { at: daysAgo(8), via: "manual", url: "https://x.example/1" } });
  s = await stepsOf(p.id, root);
  assert(s.next === "measure" && s.summary.waiting.toMeasure === 1, "a published play past its due date → measure");
  assert(s.summary.plays.find((x) => x.id === idea.frontmatter.id)?.due === true, "the card is due at 8 days");

  // 30-day window for seo, docs and blog.
  const blog = await createPlay({ productId: p.id, title: "Post", channel: "blog", hook: "h", body: "text" }, root);
  await patchPlay(blog, { status: "published", publication: { at: daysAgo(8), via: "manual", url: "https://b.example/1" } });
  s = await stepsOf(p.id, root);
  const blogPlay = s.state.plays.find((x) => x.frontmatter.id === blog.frontmatter.id)!;
  assert(measureDueAt(blogPlay) === new Date(Date.parse(daysAgo(8)) + 30 * DAY).toISOString(), "a blog play is due 30 days after publishing");
  assert(s.summary.waiting.toMeasure === 1, "a blog play published 8 days ago is not yet due");
  for (const channel of ["seo", "docs"]) {
    const rec = { ...blogPlay, frontmatter: { ...blogPlay.frontmatter, channel } };
    assert(measureDueAt(rec) === measureDueAt(blogPlay), `${channel} uses the 30-day window`);
  }
  await patchPlay(blog, { publication: { at: daysAgo(31), via: "manual", url: "https://b.example/1" } });
  s = await stepsOf(p.id, root);
  assert(s.summary.waiting.toMeasure === 2, "a blog play published 31 days ago is due");
  assert(measureDueAt(idea) === null, "an unpublished play has no measure date");

  // Measured before the newest note → no research; after it → research.
  const noteAt = Date.parse(note.frontmatter.createdAt);
  const result = (at: number) => ({ at: new Date(at).toISOString(), metrics: { likes: 3 }, source: "public", worked: true });
  await patchPlay(approved, { status: "measured", result: result(noteAt - DAY) });
  await patchPlay(blog, { status: "measured", result: result(noteAt - DAY) });
  s = await stepsOf(p.id, root);
  assert(s.next === "plays" && s.summary.waiting.toMeasure === 0, "plays measured before the newest note → plays; measured plays are not due");
  await patchPlay(blog, { result: result(noteAt + 60_000) });
  s = await stepsOf(p.id, root);
  assert(s.next === "research", "a play measured after the newest note → research");

  // Rule order: publish, measure, draft, research.
  await createPlay({ productId: p.id, title: "Idea", channel: "x", hook: "h" }, root);
  const due = await createPlay({ productId: p.id, title: "Due", channel: "x", hook: "h", body: "t" }, root);
  await patchPlay(due, { status: "published", publication: { at: daysAgo(10), via: "manual", url: "https://x.example/2" } });
  const toPublish = await createPlay({ productId: p.id, title: "Ready", channel: "x", hook: "h", body: "t" }, root);
  await setPlayApproval(toPublish.frontmatter.id, true, root);
  s = await stepsOf(p.id, root);
  assert(
    JSON.stringify(s.steps) === JSON.stringify(["publish", "measure", "draft", "research"]) && s.next === "publish",
    "steps follow the rule order: publish, measure, draft, research"
  );
}

/** A fresh temp root for one ship-to-content scenario. */
async function shipRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-ship-"));
  await initProject(root);
  return root;
}

/** An audited product with the given repo folder names and recommended channels. */
async function shipProduct(root: string, title: string, repos: string[], channels = ["x", "blog"]) {
  const p = await createProduct({ title, site: "https://x.example", repos: repos.map((r) => `../${r}`) }, root);
  await writeGrowthProfile({ productId: p.id, profile: { recommendations: channels.map((channel) => ({ channel, reason: "r" })) } }, root);
  return p;
}

/** Approve a feature's final walkthrough (body may carry project lessons); returns its id. */
async function shipFeature(root: string, feature: Feature, body = "", phase = "final"): Promise<string> {
  const wt = await createDocument({ featureId: feature.id, stage: "walkthrough", title: "Final", phase, body }, root);
  await setStatus(wt.frontmatter.id, "approved", root);
  return wt.frontmatter.id;
}

/** A walkthrough body with one project lesson per repo tag. */
function lessonsBody(repos: string[]): string {
  const bullets = repos.map((r) => `- **Lesson on ${r}** · 2026-12-16 · ${r} · \`src/\` — a fact.`);
  return ["## Lessons learned", "", "### Project lessons", "", ...bullets, ""].join("\n");
}

/** Ship origins of a product's plays as "template@channel", sorted (the three share a millisecond). */
async function shipCards(root: string, productId: string, featureId: string): Promise<string[]> {
  return (await listPlays(productId, root))
    .filter((p) => p.frontmatter.origin?.kind === "ship" && p.frontmatter.origin.featureId === featureId)
    .map((p) => `${(p.frontmatter.origin as { template: string }).template}@${p.frontmatter.channel}`)
    .sort();
}

/** Ship-to-content (R18): each mapping rule, the pending list, null, idempotence and refusals. */
async function shipChecks(): Promise<void> {
  // Zero products: nothing created, nothing queued.
  let root = await shipRoot();
  const lone = await createFeature("Lone feature", root);
  assert((await readFeature(lone.slug, root)).growthProduct === undefined, "a feature.json without growthProduct parses as undecided");
  await shipFeature(root, lone);
  assert((await readPendingShips(root)).length === 0, "a feature shipping with zero products queues nothing");
  await rejects(() => fs.stat(growthPendingFile(root)), "ENOENT", "zero products writes no pending.json");

  // The only product: three empty ideas with a ship origin; the launch post on the first eligible channel.
  root = await shipRoot();
  const only = await shipProduct(root, "Only App", [], ["short-video", "x", "linkedin"]);
  const f1 = await createFeature("Fast checkout", root);
  assert((await shipToContent(f1.id, root)).created.length === 0, "an unshipped feature gets no ideas");
  const wt1 = await shipFeature(root, f1);
  assert(
    JSON.stringify(await shipCards(root, only.id, f1.id)) === JSON.stringify(["changelog@changelog", "demo-script@short-video", "launch-post@x"]),
    "approving the final walkthrough adds changelog, launch-post on the first recommended non-changelog/short-video channel, and demo-script"
  );
  const cards = (await listPlays(only.id, root)).filter((p) => p.frontmatter.origin?.kind === "ship");
  assert(
    cards.every((p) => p.frontmatter.status === "idea" && p.body === "" && p.frontmatter.hook === "") &&
      cards.every((p) => p.frontmatter.origin?.kind === "ship" && p.frontmatter.origin.walkthroughId === wt1),
    "ship ideas have empty bodies and hooks and name the shipping walkthrough"
  );
  await setStatus(wt1, "draft", root);
  await setStatus(wt1, "approved", root);
  assert((await shipCards(root, only.id, f1.id)).length === 3, "a re-approved walkthrough adds nothing");
  assert((await shipToContent(f1.id, root)).created.length === 0, "shipToContent is idempotent per feature and template");

  // No eligible recommended channel → blog; the only phase's walkthrough ships a one-phase feature.
  root = await shipRoot();
  const narrow = await shipProduct(root, "Narrow App", [], ["changelog", "short-video"]);
  const f2 = await createFeature("One phase", root);
  await createTask({ featureId: f2.id, title: "Do it", phase: "core" }, root);
  await shipFeature(root, f2, "", "core");
  assert(
    (await shipCards(root, narrow.id, f2.id)).includes("launch-post@blog"),
    "the launch post falls back to blog, and a one-phase feature ships on its only phase's walkthrough"
  );

  // Two products: growthProduct, lesson repo tags, ambiguity and the pending list.
  root = await shipRoot();
  const alpha = await shipProduct(root, "Alpha App", ["alpha", "shared"]);
  const beta = await shipProduct(root, "Beta App", ["beta", "shared"]);
  const named = await createFeature("Named", root);
  await setFeatureProduct(named.id, beta.id, root);
  await shipFeature(root, named);
  assert((await shipCards(root, beta.id, named.id)).length === 3 && (await shipCards(root, alpha.id, named.id)).length === 0, "growthProduct picks the product");

  const tagged = await createFeature("Tagged", root);
  await shipFeature(root, tagged, lessonsBody(["beta", "shared"]));
  assert((await shipCards(root, beta.id, tagged.id)).length === 3, "the product whose repos cover every lesson repo tag gets the ideas");

  const both = await createFeature("Both", root);
  await shipFeature(root, both, lessonsBody(["shared"]));
  const bare = await createFeature("Bare", root);
  const bareWt = await shipFeature(root, bare);
  const mixed = await createFeature("Mixed", root);
  await shipFeature(root, mixed, lessonsBody(["alpha", "beta"]));
  let pending = await readPendingShips(root);
  assert(
    pending.map((e) => e.featureId).join(",") === [both.id, bare.id, mixed.id].join(","),
    "tags two products cover, no lessons, and tags no one product covers all wait in pending.json"
  );
  assert(pending[1]!.walkthroughId === bareWt && typeof pending[1]!.at === "string", "a pending entry records the feature, walkthrough and time");
  await setStatus(bareWt, "draft", root);
  await setStatus(bareWt, "approved", root);
  assert((await readPendingShips(root)).length === 3, "re-approving a pending feature adds no second entry");
  const overview = await growthOverview(undefined, root);
  assert(overview.pendingShips.map((e) => e.title).join(",") === "Both,Bare,Mixed", "growthOverview lists pendingShips with feature titles");

  const picked = await setFeatureProduct(both.id, alpha.id, root);
  assert(picked.created.length === 3 && (await shipCards(root, alpha.id, both.id)).length === 3, "picking a product creates the three ideas");
  await setFeatureProduct(bare.id, null, root);
  assert((await readFeature(bare.slug, root)).growthProduct === null, "null is stored as growthProduct null");
  pending = await readPendingShips(root);
  assert(pending.map((e) => e.featureId).join(",") === mixed.id, "a pick and a null both clear their pending entries");
  await setStatus(bareWt, "draft", root);
  await setStatus(bareWt, "approved", root);
  assert(
    (await shipCards(root, alpha.id, bare.id)).length + (await shipCards(root, beta.id, bare.id)).length === 0 &&
      (await readPendingShips(root)).length === 1,
    "a feature set to null creates and queues nothing when re-approved"
  );

  await rejects(() => setFeatureProduct("feat-nope", alpha.id, root), "Feature not found", "setFeatureProduct on an unknown feature refused");
  await rejects(() => setFeatureProduct(mixed.id, "product-nope", root), "Product not found", "setFeatureProduct with an unknown product refused");
  const raw = await createProduct({ title: "Raw App", site: "https://x.example", repos: [] }, root);
  await rejects(() => setFeatureProduct(mixed.id, raw.id, root), "no audit yet", "setFeatureProduct with an unaudited product refused");

  // A deleted product folder: its growthProduct resolves as undecided.
  root = await shipRoot();
  const keep = await shipProduct(root, "Keep App", []);
  const gone = await shipProduct(root, "Gone App", []);
  const orphan = await createFeature("Orphan", root);
  await setFeatureProduct(orphan.id, gone.id, root);
  await fs.rm(path.join(growthDir(root), gone.slug), { recursive: true });
  await shipFeature(root, orphan);
  assert((await shipCards(root, keep.id, orphan.id)).length === 3, "a dangling growthProduct resolves as undecided (the only product left)");

  // The only product, unaudited: the feature waits.
  root = await shipRoot();
  await createProduct({ title: "Fresh App", site: "https://x.example", repos: [] }, root);
  const early = await createFeature("Early", root);
  await shipFeature(root, early);
  assert((await readPendingShips(root)).map((e) => e.featureId).join(",") === early.id, "an unaudited product's feature waits in pending.json");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

/** Profile areas with the given checks under analytics and seo, the other areas empty. */
function gapAreas(analytics: { id: string; label: string; result: "ok" | "gap" | "unknown" }[], seo: typeof analytics = []) {
  const area = (checks: typeof analytics) => ({ summary: "", checks: checks.map((c) => ({ ...c, evidence: `evidence for ${c.id}` })) });
  return { analytics: area(analytics), seo: area(seo), channels: area([]), connected: area([]), positioning: area([]) };
}

/**
 * 18. Gap handoff (R28): gaps[] lists only `gap` checks; one draft feature per picked gap with
 * its growth origin; idempotent per product and gap; an unknown id fails the whole call; the
 * same check id on another product is its own gap; a re-audit does not offer a handed-off gap again.
 */
async function gapChecks(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-gaps-"));
  await initProject(root);
  const p = await createProduct({ title: "Gap Co", site: "https://gap.example", repos: [] }, root);
  const q = await createProduct({ title: "Other Co", site: "https://other.example", repos: [] }, root);
  const audit = (productId: string, areas: ReturnType<typeof gapAreas>) =>
    writeGrowthProfile({ productId, profile: { recommendations: recs("x", "blog"), areas } }, root);
  const { profile } = await audit(
    p.id,
    gapAreas(
      [
        { id: "no-signup-event", label: "Track sign-ups", result: "gap" },
        { id: "ga4", label: "GA4 installed", result: "ok" },
      ],
      [{ id: "no-sitemap", label: "Publish a sitemap", result: "gap" }, { id: "robots", label: "robots.txt", result: "unknown" }]
    )
  );
  await audit(q.id, gapAreas([{ id: "no-signup-event", label: "Track sign-ups", result: "gap" }]));

  const gapsOf = async (id: string) => (await growthOverview(id, root)).products[0]!.gaps;
  const before = await gapsOf(p.id);
  assert(
    before.map((g) => `${g.area}/${g.id}`).join(",") === "analytics/no-signup-event,seo/no-sitemap" &&
      before.every((g) => g.featureId === null && g.slug === null) &&
      before[0]!.label === "Track sign-ups" && before[0]!.evidence === "evidence for no-signup-event",
    "gaps[] lists only gap checks, in area order, with no feature before a handoff"
  );

  const count = async () => (await listFeatures(root)).length;
  const n0 = await count();
  await rejects(
    () => handoffGrowthGaps({ productId: p.id, gapIds: ["no-sitemap", "ga4"] }, root),
    "not a gap of",
    "handing off a check that is not a gap fails the whole call"
  );
  assert((await count()) === n0, "a failed gap handoff creates no feature");

  const first = await handoffGrowthGaps({ productId: p.id, gapIds: ["no-signup-event"] }, root);
  const made = first.created[0]!;
  assert(first.created.length === 1 && first.skipped.length === 0 && made.currentStage === "prd" && made.title === "Track sign-ups", "a gap handoff creates one draft feature titled by the gap");
  const stored = await readFeature(made.slug, root);
  assert(
    stored.origin !== undefined &&
      "gapId" in stored.origin &&
      stored.origin.productId === p.id &&
      stored.origin.gapId === "no-signup-event" &&
      stored.origin.item === "Track sign-ups" &&
      stored.origin.profileVersion === profile.version,
    "feature.json stores the growth origin (product, gap, item, profile version)"
  );
  assert(!("studyId" in stored.origin), "a growth origin carries no study fields");

  const again = await handoffGrowthGaps({ productId: p.id, gapIds: ["no-signup-event", "no-sitemap"] }, root);
  assert(
    again.skipped.length === 1 && again.skipped[0]!.gapId === "no-signup-event" && again.skipped[0]!.featureId === made.id &&
      again.created.length === 1 && again.created[0]!.title === "Publish a sitemap",
    "a second handoff skips the handed-off gap with its feature and creates only the new one"
  );
  assert((await count()) === n0 + 2, "idempotence: two gaps, two features");

  const other = await handoffGrowthGaps({ productId: q.id, gapIds: ["no-signup-event"] }, root);
  assert(other.created.length === 1 && other.created[0]!.id !== made.id, "the same check id on another product is its own gap and feature");

  const after = await gapsOf(p.id);
  assert(
    after.find((g) => g.id === "no-signup-event")?.featureId === made.id && after.find((g) => g.id === "no-signup-event")?.slug === made.slug,
    "gaps[] names the feature each gap became"
  );

  // Re-audit: the handed-off gap is still a gap, keeps its feature, and is not handed off again.
  await audit(
    p.id,
    gapAreas([
      { id: "no-signup-event", label: "Track sign-ups (still missing)", result: "gap" },
      { id: "no-utm", label: "Tag campaign links", result: "gap" },
    ])
  );
  const reaudit = await gapsOf(p.id);
  const offered = reaudit.filter((g) => g.featureId === null).map((g) => g.id);
  assert(
    reaudit.find((g) => g.id === "no-signup-event")?.featureId === made.id && offered.join(",") === "no-utm",
    "after a re-audit the handed-off gap keeps its feature; only the new gap is offered"
  );
  const third = await handoffGrowthGaps({ productId: p.id, gapIds: ["no-signup-event"] }, root);
  assert(third.created.length === 0 && third.skipped[0]!.featureId === made.id, "a re-audited gap already handed off is skipped, not handed off again");
  assert((await count()) === n0 + 3, "no feature is created twice for one product and gap");

  await rejects(() => handoffGrowthGaps({ productId: "product-nope", gapIds: ["x"] }, root), "not found", "a gap handoff on an unknown product fails");
  await fs.rm(root, { recursive: true, force: true });
}

/**
 * 19. Visibility and digest (R29, R31): the visibility doc's dated path and id, the `ai-assistants`
 * metric stored as N with "named in N of M" as its label, the previous value kept in `history`
 * for the digest, and digests filed by date after the docs they follow.
 */
async function insightChecks(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-insights-"));
  await initProject(root);
  const p = await createProduct({ title: "Seen Co", site: "https://seen.example", repos: [] }, root);
  await writeGrowthProfile({ productId: p.id, profile: { recommendations: recs("x", "ai-assistants") } }, root);
  const date = new Date().toISOString().slice(0, 10);

  const vis = await createGrowthDoc({ productId: p.id, kind: "ai-visibility", title: `AI visibility ${date}`, body: "## At a glance\n" }, root);
  assert(
    vis.frontmatter.id === `gdoc-${p.slug}-${date}-ai-visibility` && vis.filePath === path.join(productNotesDir(p.slug, root), `${date}-ai-visibility.md`),
    "a visibility doc lives at notes/<date>-ai-visibility.md with id gdoc-<product>-<date>-ai-visibility"
  );
  assert((await readGrowthDocById(vis.frontmatter.id, root)).frontmatter.kind === "ai-visibility", "the visibility doc reads back by id with kind ai-visibility");

  const metric = (n: number, m: number) => ({ label: `named in ${n} of ${m}`, value: n, asOf: NOW.toISOString(), source: vis.frontmatter.id });
  const v1 = (await readProduct(p.id, root)).version;
  const first = await writeGrowthProfile(
    { productId: p.id, scorecard: { channels: [channel("x"), channel("ai-assistants", { url: null, metric: metric(1, 3) })] }, baseVersion: v1 },
    root
  );
  const seen = first.scorecard.channels.find((c) => c.id === "ai-assistants");
  assert(seen?.metric?.value === 1 && seen.metric.label === "named in 1 of 3", "the ai-assistants metric stores N as the value and \"named in N of M\" as the label");
  const second = await writeGrowthProfile(
    { productId: p.id, scorecard: { channels: [channel("x"), channel("ai-assistants", { url: null, metric: metric(2, 3) })] }, baseVersion: first.profile.version },
    root
  );
  assert(second.scorecard.history.at(-1)?.values["ai-assistants"] === 1, "a second visibility run keeps the previous number in history for the digest");
  await rejects(
    () => writeGrowthProfile({ productId: p.id, scorecard: { channels: [] }, baseVersion: v1 }, root),
    "version conflict",
    "a visibility metric write on a stale baseVersion refused"
  );
  const summary = (await growthOverview(p.id, root)).products[0]!;
  assert(summary.channels.find((c) => c.id === "ai-assistants")?.metric?.value === 2, "the overview shows the newest ai-assistants number");

  const d1 = await createGrowthDoc({ productId: p.id, kind: "digest", title: `Digest ${date}`, body: "## What moved\n" }, root);
  assert(
    d1.frontmatter.id === `gdoc-${p.slug}-${date}` && d1.filePath === path.join(productDigestsDir(p.slug, root), `${date}.md`),
    "a digest lives at digests/<date>.md with id gdoc-<product>-<date>"
  );
  assert(Date.parse(d1.frontmatter.createdAt) > Date.parse(vis.frontmatter.createdAt), "a digest's createdAt is after the docs before it, so the next window starts there");
  const d2 = await createGrowthDoc({ productId: p.id, kind: "digest", title: `Digest ${date}` }, root);
  const digests = (await growthOverview(p.id, root)).products[0]!.docs.filter((d) => d.kind === "digest");
  assert(
    digests.map((d) => d.id).join(",") === [d1.frontmatter.id, d2.frontmatter.id].join(",") && digests.at(-1)!.createdAt === d2.frontmatter.createdAt,
    "docs[] lists digests oldest first, so the newest digest is the window's start"
  );
  assert(!(await fs.readdir(productNotesDir(p.slug, root))).some((n) => !n.endsWith("-ai-visibility.md")), "a digest writes nothing under notes/");
  await fs.rm(root, { recursive: true, force: true });
}

/** Every surface, present unless `over` says otherwise. */
function surfaceList(over: Partial<Record<string, boolean | null>> = {}): Surface[] {
  return SURFACE_IDS.map((id) => ({ id, present: id in over ? over[id]! : true, evidence: `evidence for ${id}` }));
}

/** Every data source, missing (no tool) unless `over` sets its fields. */
function sourceList(over: Record<string, Partial<DataSourceEntry>> = {}): DataSourceEntry[] {
  return DATA_SOURCES.map(({ id }) => ({ id, tool: null, access: false, hint: "", evidence: "", ...over[id] }));
}

/**
 * 20. Data sources: profile and write rules (R40, R46, R47). A profile written before the source
 * lists parses with both empty and `dataSources: []` in the summary; `present: null` parses; a full
 * audit is accepted; a missing, unknown or repeated id is refused, and so is one list alone; a
 * data-source id in areas is refused; an audit with neither list keeps the stored ones.
 */
async function sourceProfileChecks(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-sources-"));
  await initProject(root);
  const p = await createProduct({ title: "Source Co", site: "https://source.example", repos: [] }, root);

  const file = productProfileFile(p.slug, root);
  const legacy = JSON.parse(await fs.readFile(file, "utf8"));
  delete legacy.surfaces;
  delete legacy.dataSources;
  await fs.writeFile(file, JSON.stringify(legacy, null, 2), "utf8");
  const old = await readProduct(p.id, root);
  assert(old.surfaces.length === 0 && old.dataSources.length === 0, "a profile written before the source lists parses with both empty");
  const oldSummary = (await growthOverview(p.id, root)).products[0]!;
  assert(Array.isArray(oldSummary.dataSources) && oldSummary.dataSources.length === 0, "an old profile's summary carries dataSources: []");

  const audit = (profile: Parameters<typeof writeGrowthProfile>[0]["profile"]) =>
    writeGrowthProfile({ productId: p.id, profile: { recommendations: recs("x", "seo"), ...profile } }, root);

  const bare = sourceList().map(({ access: _omit, ...rest }) => rest) as DataSourceEntry[];
  const full = await audit({ surfaces: surfaceList({ app: null, paid: false }), dataSources: bare });
  assert(
    full.profile.surfaces.length === SURFACE_IDS.length && full.profile.dataSources.length === DATA_SOURCES.length,
    `a full audit with ${SURFACE_IDS.length} surfaces and ${DATA_SOURCES.length} sources is accepted`
  );
  assert(full.profile.surfaces.find((s) => s.id === "app")?.present === null, "a surface with present: null parses and is stored");
  assert(full.profile.surfaces.find((s) => s.id === "paid")?.present === false, "a surface with present: false parses and is stored");
  const raw = JSON.parse(await fs.readFile(file, "utf8"));
  assert(raw.dataSources.every((d: { access: boolean }) => d.access === false), "an entry without access is stored with access: false");

  const v = full.profile.version;
  const dropped = sourceList().filter((d) => d.id !== "connected.revenue");
  await rejects(() => audit({ surfaces: surfaceList(), dataSources: dropped }), "connected.revenue", "a source list missing an id is refused, naming it");
  await rejects(
    () => audit({ surfaces: surfaceList(), dataSources: [...sourceList(), { id: "connected.mystery", tool: null, access: false, hint: "", evidence: "" }] }),
    "Unknown data source id: connected.mystery",
    "an unknown source id is refused"
  );
  await rejects(
    () => audit({ surfaces: surfaceList(), dataSources: [...sourceList(), sourceList()[0]!] }),
    "Repeated data source id: connected.search-console",
    "a repeated source id is refused"
  );
  await rejects(
    () => audit({ surfaces: surfaceList().filter((s) => s.id !== "tiktok"), dataSources: sourceList() }),
    "Missing surface id: tiktok",
    "a surface list missing an id is refused"
  );
  await rejects(() => audit({ dataSources: sourceList() }), "together", "dataSources without surfaces is refused");
  await rejects(() => audit({ surfaces: surfaceList() }), "together", "surfaces without dataSources is refused");
  const sourceInAreas = gapAreas([{ id: "connected.ai-assistants", label: "AI assistants", result: "gap" }]);
  await rejects(() => audit({ areas: sourceInAreas }), "data sources go in dataSources", "a data-source id in areas is refused");
  assert((await readProduct(p.id, root)).version === v, "refused source-list writes leave the profile untouched");

  const kept = await audit({ pitch: "still here" });
  assert(
    kept.profile.surfaces.length === SURFACE_IDS.length && kept.profile.dataSources.length === DATA_SOURCES.length,
    "an audit that sets neither list keeps the stored ones"
  );
  await fs.rm(root, { recursive: true, force: true });
}

/**
 * 21. Data sources: five states, search, gaps and reddit (R40–R42, R44, R46). Each state from its
 * rule; `where` falls back to the pointer; the `seo` channel reads present with an analytics
 * connector or a no-access search source and connected once a search source is connected; a
 * legacy `connected.ai-assistants` gap is not in gaps[] and cannot be handed off; a re-audit
 * replaces both lists; `reddit` is a preset, plain text and due 7 days after publishing.
 */
async function sourceStateChecks(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-source-states-"));
  await initProject(root);
  const p = await createProduct({ title: "State Co", site: "https://state.example", repos: [] }, root);
  const analytics = { name: "posthog", read: true, post: false };
  const audit = (surfaces: Surface[], dataSources: DataSourceEntry[]) =>
    writeGrowthProfile(
      {
        productId: p.id,
        profile: { recommendations: recs("seo", "x"), surfaces, dataSources },
        scorecard: { channels: [channel("seo", { connector: analytics }), channel("x")] },
      },
      root
    );
  const summary = async () => (await growthOverview(p.id, root)).products[0]!;
  const stateOf = (s: Awaited<ReturnType<typeof summary>>, id: string) => s.dataSources.find((d) => d.id === id);

  // Search Console connected without access; analytics connected; app unknown; paid not needed; the rest missing.
  await audit(surfaceList({ app: null, "mobile-app": null, paid: false }), sourceList({
    "connected.search-console": { tool: "gsc", access: false, evidence: "list_sites: no state.example property" },
    "connected.product-analytics": { tool: "posthog", access: true, evidence: "project State Co" },
    "connected.email": { hint: "/email setup" },
  }));
  const s1 = await summary();
  console.log(`  ${s1.title} sources: ${s1.dataSources.map((d) => `${d.id.replace("connected.", "")}=${d.state}`).join(", ")}`);
  assert(s1.dataSources.map((d) => d.id).join(",") === DATA_SOURCES.map((d) => d.id).join(","), "summary dataSources follow table order");
  assert(stateOf(s1, "connected.product-analytics")?.state === "connected", "a tool with access reads connected");
  const gsc = stateOf(s1, "connected.search-console");
  assert(gsc?.state === "connected-no-access" && gsc.tool === "gsc", "a tool with access: false reads connected-no-access");
  assert(stateOf(s1, "connected.keywords")?.state === "missing", "a due source with no tool reads missing");
  assert(stateOf(s1, "connected.revenue")?.state === "not-needed", "a source whose surface is present: false reads not-needed");
  assert(
    stateOf(s1, "connected.app-stores")?.state === "unknown" && stateOf(s1, "connected.attribution")?.state === "unknown",
    "a source whose surface is present: null reads unknown"
  );
  const seen = new Set(s1.dataSources.map((d) => d.state));
  for (const st of ["connected", "connected-no-access", "missing", "not-needed", "unknown"]) assert(seen.has(st as never), `summary covers source state ${st}`);
  assert(stateOf(s1, "connected.email")?.where === "/email setup", "where is the hint when one is given");
  assert(
    stateOf(s1, "connected.keywords")?.where === DATA_SOURCES.find((d) => d.id === "connected.keywords")!.pointer,
    "where falls back to the pointer when the hint is empty"
  );
  const unlisted = dataSourceStates({ ...(await readProduct(p.id, root)), surfaces: [] });
  assert(unlisted.every((d) => d.state === "unknown"), "a source whose surface is not listed reads unknown");

  // seo: present with an analytics connector and a no-access search source; connected once one is connected.
  const seo1 = s1.channels.find((c) => c.id === "seo")!;
  assert(!searchConnected(await readProduct(p.id, root)), "a no-access search source does not count as search connected");
  assert(seo1.state === "present" && seo1.connector === null, "seo reads present with an analytics connector and a no-access search source");
  assert(s1.channels.find((c) => c.id === "x")?.state === "present", "other channels are unaffected");
  await audit(surfaceList(), sourceList({ "connected.keywords": { tool: "dataforseo", access: true } }));
  const s2 = await summary();
  const seo2 = s2.channels.find((c) => c.id === "seo")!;
  assert(seo2.state === "connected" && seo2.connector?.name === "posthog", "seo reads connected once a search source is connected");

  // A re-audit replaces both lists whole.
  assert(
    stateOf(s2, "connected.search-console")?.state === "missing" && stateOf(s2, "connected.revenue")?.state === "missing" &&
      stateOf(s2, "connected.app-stores")?.state === "missing" && stateOf(s2, "connected.email")?.where !== "/email setup",
    "a re-audit replaces both lists"
  );

  // A legacy source gap (written before core refused it) is not a gap and cannot be handed off.
  const file = productProfileFile(p.slug, root);
  const legacy = JSON.parse(await fs.readFile(file, "utf8"));
  legacy.areas.connected.checks = [
    { id: "connected.ai-assistants", label: "Connect an assistant", result: "gap", evidence: "none" },
    { id: "connected.x", label: "Connect X", result: "gap", evidence: "none" },
  ];
  await fs.writeFile(file, JSON.stringify(legacy, null, 2), "utf8");
  const gaps = (await summary()).gaps.map((g) => g.id);
  assert(!gaps.includes("connected.ai-assistants") && gaps.includes("connected.x"), "a legacy connected.ai-assistants gap is not in gaps[]; a channel connector gap still is");
  await rejects(
    () => handoffGrowthGaps({ productId: p.id, gapIds: ["connected.ai-assistants"] }, root),
    "not a gap of",
    "handoffGrowthGaps refuses a data-source id"
  );

  // Reddit: a preset after discord, plain text, measured at 7 days.
  const presets: readonly string[] = CHANNEL_PRESETS;
  assert(presets.includes("reddit") && presets.indexOf("reddit") === presets.indexOf("discord") + 1, "reddit is a channel preset, right after discord");
  assert(isPlainTextChannel("reddit"), "reddit is a plain-text channel");
  const at = daysAgo(1);
  const redditPlay = { frontmatter: { channel: "reddit", publication: { at } } } as unknown as PlayRecord;
  assert(measureDueAt(redditPlay) === new Date(Date.parse(at) + 7 * DAY).toISOString(), "a reddit play is due 7 days after publishing");
  await fs.rm(root, { recursive: true, force: true });
}
