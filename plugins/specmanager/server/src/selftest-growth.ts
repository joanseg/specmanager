// Growth mode self-test — runs against @specmanager/core in a throwaway temp root.
// Exits non-zero on the first failure.
//
// Usage: node dist/selftest-growth.js
//
// Covers: Builder-only baseline (no manifest `products`, no growth line, Commands line
// lists /specmanager-growth); two independent products; the slug `init` refused; all four
// channel states and the 30-day decay; the 2–3 recommendations rule and a blank reason;
// a re-audit that rewrites both files and appends `history` (cap 26); a stale
// `baseVersion` conflict; the manifest entry and the CLAUDE.md growth line.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  ACTIVE_WINDOW_MS,
  GROWTH_HISTORY_CAP,
  buildManifest,
  channelState,
  createFeature,
  createProduct,
  growthDir,
  growthOverview,
  initProject,
  listProducts,
  productProfileFile,
  productScorecardFile,
  readScorecard,
  renderBlock,
  writeGrowthProfile,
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

  await fs.rm(root, { recursive: true, force: true });
  console.log("selftest-growth: all checks passed");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
