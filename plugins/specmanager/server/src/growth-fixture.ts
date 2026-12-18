// Growth fixture: tmp projects that seed every Growth-mode UI-check state, served on
// 127.0.0.1:4398 for the reviewer's UI check (plan row 2.22).
//
// Four boards: the main one (two audited products, Pesso and SpecManager, plus one with no
// audit yet, plays in the columns, three Pesso tracking gaps and two shipped features waiting
// for a product), one with a single product right after init, one with no product, and one with
// six waiting features. Prints one URL per state with what to press. Serves until Ctrl-C, then
// deletes the tmp projects.
//
// Usage: node dist/growth-fixture.js

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  initProject,
  createProduct,
  writeGrowthProfile,
  createPlay,
  writePlay,
  setPlayApproval,
  createFeature,
  createDocument,
  setStatus,
  setFeatureProduct,
  createGrowthDoc,
  confirmPlay,
  recordPublish,
  recordResult,
  readPlayById,
  DATA_SOURCES,
  SURFACE_IDS,
} from "./core/index.js";
import type { RecordResultInput } from "./core/index.js";
import type { ScorecardChannel } from "./core/index.js";
import { startBoardServer } from "./board-server.js";
import type { BoardServer } from "./board-server.js";

const PORT = 4398;
const DAY_MS = 24 * 60 * 60 * 1000;

const ago = (days: number): string => new Date(Date.now() - days * DAY_MS).toISOString();

function channel(id: string, o: Partial<ScorecardChannel> = {}): ScorecardChannel {
  return { id, url: `https://example.com/${id}`, connector: null, lastPostAt: null, lastPostSource: null, metric: null, ...o };
}

/** Channels with no presence at all, so the strip folds them into the dashed missing tile. */
const missing = (...ids: string[]): ScorecardChannel[] => ids.map((id) => channel(id, { url: null }));

const check = (id: string, label: string, result: "ok" | "gap", evidence: string) => ({ id, label, result, evidence });

/** Pesso's audit areas on the main board: three tracking gaps for the gaps list, one ok check. */
const PESSO_AREAS = {
  analytics: {
    summary: "PostHog is set up; no sign-up or activation event is sent.",
    checks: [
      check("analytics.sdk", "Analytics SDK", "ok", "src/app/providers.tsx"),
      check("analytics.signup-event", "Send a sign-up event", "gap", "No sign-up capture in src/app/api/welcome/route.ts"),
      check("analytics.activation-event", "Send an activation event", "gap", "No first-send capture in src/lib/send.ts"),
    ],
  },
  seo: {
    summary: "Titles and meta are set; there is no sitemap.",
    checks: [check("seo.sitemap", "Publish a sitemap", "gap", "https://pesso.xyz/sitemap.xml returns 404")],
  },
};

/**
 * Pesso's surfaces (mockups 14–16): the site, sign-ups, payments and X are seen; the app is not
 * (unknown, as the site does not link one); the rest are not needed. Every SURFACE_IDS id once.
 */
const PESSO_PRESENT: Record<string, boolean | null> = { site: true, signups: true, paid: true, x: true, app: null, "mobile-app": null };
const PESSO_SURFACES = SURFACE_IDS.map((id) => ({
  id,
  present: id in PESSO_PRESENT ? (PESSO_PRESENT[id] ?? null) : false,
  evidence: id in PESSO_PRESENT ? `${id} on https://pesso.xyz` : "",
}));

/**
 * Pesso's 17 sources, all five states: Product database connected through neon, Sign-up events
 * connected with no access, Search Console missing with a setup hint, the rest missing, not needed
 * or unknown by their surface.
 */
const PESSO_SOURCE_TOOLS: Record<string, { tool: string; access: boolean; evidence: string }> = {
  "connected.database": { tool: "neon", access: true, evidence: "neon list_projects shows pesso" },
  "connected.product-analytics": { tool: "posthog", access: false, evidence: "posthog cannot see pesso.xyz" },
};
const PESSO_SOURCES = DATA_SOURCES.map(({ id }) => ({
  id,
  tool: PESSO_SOURCE_TOOLS[id]?.tool ?? null,
  access: PESSO_SOURCE_TOOLS[id]?.access ?? false,
  hint: id === "connected.search-console" ? "/seo google setup or a Search Console connector" : "",
  evidence: PESSO_SOURCE_TOOLS[id]?.evidence ?? "",
}));

async function seedPesso(root: string, withGaps = false): Promise<string> {
  const p = await createProduct({ title: "Pesso", site: "https://pesso.xyz", repos: [], code: "PES" }, root);
  await writeGrowthProfile(
    {
      productId: p.id,
      profile: {
        audience: "People in the US who send money to family abroad.",
        pitch: "Send dollars to anyone with an email address.",
        ...(withGaps ? { areas: PESSO_AREAS } : {}),
        surfaces: PESSO_SURFACES,
        dataSources: PESSO_SOURCES,
        recommendations: [
          { channel: "short-video", reason: "Short clips show the send flow in seconds." },
          { channel: "seo", reason: "People search for a way to send dollars home, and the landing page answers that search." },
          { channel: "x", reason: "Stablecoin builders talk there every day." },
        ],
      },
      scorecard: {
        checkedAt: ago(1),
        channels: [
          channel("short-video", { url: null }),
          channel("seo", {
            connector: { name: "PostHog", read: true, post: false },
            metric: { label: "visits", value: 412, asOf: ago(2), source: "PostHog" },
          }),
          channel("x", { lastPostAt: ago(41), lastPostSource: "public" }),
          channel("docs", { lastPostAt: ago(6), lastPostSource: "connector", connector: { name: "mintlify", read: true, post: false } }),
          ...missing("blog", "changelog", "github", "linkedin", "youtube", "newsletter", "discord", "reddit", "product-hunt", "hacker-news", "directories", "ai-assistants"),
        ],
      },
    },
    root
  );
  return p.id;
}

/** SpecManager is audited with no source lists, as before data sources existed (mockup 17). */
async function seedSpecManager(root: string): Promise<string> {
  const p = await createProduct({ title: "SpecManager", site: "https://specmanager.org", repos: [], code: "SM" }, root);
  await writeGrowthProfile(
    {
      productId: p.id,
      profile: {
        audience: "Developers who build with Claude Code.",
        pitch: "Specs, plans and builds on one local board.",
        recommendations: [
          { channel: "github", reason: "Developers find Claude Code plugins on GitHub." },
          { channel: "docs", reason: "The docs rank for the commands people search." },
          { channel: "x", reason: "Builders share their setups there." },
        ],
      },
      scorecard: {
        checkedAt: ago(1),
        channels: [
          channel("github", { lastPostAt: ago(3), lastPostSource: "public", metric: { label: "stars", value: 212, asOf: ago(1), source: "GitHub" } }),
          channel("docs"),
          channel("x", { url: null }),
          ...missing("seo", "blog", "changelog", "linkedin", "youtube", "short-video", "newsletter", "discord", "reddit", "product-hunt", "hacker-news", "directories", "ai-assistants"),
        ],
      },
    },
    root
  );
  return p.id;
}

const README_SECTION = `##### Growth mode

SpecManager already takes a product from an idea to shipped. Growth mode covers what comes next: who knows about it, and what to post this week.

- \`/specmanager-growth init\` checks your analytics, SEO basics and channels, with no accounts connected.
- Every shipped feature becomes three ideas: a changelog entry, a launch post and a demo script.
- Nothing is posted until you confirm the exact text in your own session.
`;

const SEND_BY_EMAIL = `Send dollars to anyone with an email address.

If they are not on Pesso yet, they get an invite and the money waits for them. No wallet address to copy, no network to pick.

pesso.xyz
`;

// Plain text the markdown editor would change: a hashtag, underscores, a bare URL, two blank lines.
const THREAD = `Sending money home should not need a wallet address. #stablecoins


Type their email, pick the amount, done. Their money waits under their_name@ until they sign in.

https://pesso.xyz/send
`;

/**
 * Take an approved play through the board-less consent chain (confirm, then record the post),
 * as the publish step does, then move the publication date back `daysAgo` days in the file.
 */
async function publish(
  id: string,
  url: string,
  daysAgo: number,
  root: string,
  connector?: string
): Promise<void> {
  const play = await readPlayById(id, root);
  await confirmPlay({ id, baseVersion: play.frontmatter.version }, root);
  const rec = await recordPublish({ id, url, via: connector ? "connector" : "manual", connector }, root);
  await backdate(rec.filePath, rec.frontmatter.publication!.at, daysAgo);
}

/** Move a timestamp in a play's file back to `daysAgo` days, everywhere it appears. */
async function backdate(filePath: string, at: string, daysAgo: number): Promise<void> {
  const text = await fs.readFile(filePath, "utf8");
  await fs.writeFile(filePath, text.replaceAll(at, ago(daysAgo)), "utf8");
}

/** Record a published play's result as the measure step does, dated `daysAgo` days back. */
async function measure(result: RecordResultInput, daysAgo: number, root: string): Promise<void> {
  const rec = await recordResult(result, root);
  await backdate(rec.filePath, rec.frontmatter.result!.at, daysAgo);
}

/** Plays in the columns; returns the ids the printed states point at. */
async function seedPlays(pesso: string, sm: string, root: string): Promise<Record<string, string>> {
  const play = (productId: string, title: string, ch: string, hook: string, extra = {}) =>
    createPlay({ productId, title, channel: ch, hook, ...extra }, root);
  const draft = async (productId: string, title: string, ch: string, hook: string, body: string) => {
    const p = await play(productId, title, ch, hook);
    return (await writePlay({ id: p.frontmatter.id, body }, root)).frontmatter.id;
  };

  const idea = await play(pesso, "Request money with a link", "x", "One link, and anyone can pay you.");
  const draftId = await draft(sm, "README growth section", "github", "Your specs already say what shipped. Growth mode turns that into posts.", README_SECTION);
  const conflict = await draft(pesso, "Payment links quickstart", "docs", "Take a payment in five minutes.", "## Create a link\n\nOne call returns a link you can share.\n");
  const plain = await draft(pesso, "Send home without a wallet", "x", "Their email is enough.", THREAD);
  const approved = await draft(pesso, "Send USD by email", "x", "All you need is their email.", SEND_BY_EMAIL);
  await setPlayApproval(approved, true, root);
  // Published: a docs guide still inside its 30-day window, and an X post past its 7 days.
  const posted = async (productId: string, title: string, ch: string, hook: string, body: string) => {
    const id = await draft(productId, title, ch, hook, body);
    await setPlayApproval(id, true, root);
    return id;
  };
  const published = await posted(pesso, "Payment links guide", "docs", "Take a payment in five minutes.", "## Create a link\n\nOne call returns a link you can share.\n");
  await publish(published, "https://docs.pesso.xyz/guides/payment-links", 9, root);
  const due = await posted(pesso, "Fees, side by side", "x", "See the fee before you send.", "Every fee, before you send.\n\npesso.xyz/fees\n");
  await publish(due, "https://x.com/pesso/status/1867000000000000000", 10, root, "X");
  // Measured: two earlier SEO pages give the channel a usual (median 620 visits) for the third;
  // a first GitHub result has no usual; a LinkedIn post that did not work carries a typed number.
  const seoPages: [string, number, number][] = [
    ["Fees explained page", 540, 80],
    ["Send to Mexico page", 700, 50],
  ];
  for (const [title, visits, days] of seoPages) {
    const id = await posted(pesso, title, "seo", "Send dollars home and see the fee first.", `## ${title}\n`);
    await publish(id, `https://pesso.xyz/${title.toLowerCase().replaceAll(" ", "-")}`, days + 30, root);
    await measure({ id, metrics: { visits }, source: "PostHog", worked: visits > 600 }, days, root);
  }
  const measured = await posted(pesso, "Send money home page", "seo", "Send dollars home in minutes, and see the fee before you send.", "## Send money home with Pesso\n\nAdd dollars with Apple Pay, then send them to a bank account. You see the rate and every fee before you confirm.\n");
  await publish(measured, "https://pesso.xyz/send-money-home", 43, root);
  await measure({ id: measured, metrics: { visits: 1840, signups: 37 }, source: "PostHog", worked: true, note: "Three times the usual SEO page." }, 13, root);
  const noUsual = await posted(sm, "v1.10 release notes", "github", "Minimal UIs and split lessons.", "## v1.10\n\nMinimal UIs, review polish and split lessons.\n");
  await publish(noUsual, "https://github.com/specmanager/specmanager/releases/tag/v1.10.0", 12, root, "GitHub");
  await measure({ id: noUsual, metrics: { stars: 38 }, source: "GitHub", worked: true }, 4, root);
  const notWorked = await posted(pesso, "Request money with a link, LinkedIn", "linkedin", "One link, and anyone can pay you.", "One link, and anyone can pay you.\n\npesso.xyz/request\n");
  await publish(notWorked, "https://www.linkedin.com/feed/update/urn:li:activity:7270000000000000000", 15, root);
  await measure({ id: notWorked, metrics: { impressions: 140 }, source: "owner (typed)", worked: false, note: "Few impressions; LinkedIn reach was low that week." }, 7, root);
  // Unrecorded: confirmed for posting, no link recorded yet; it stays in Approved.
  const unrecorded = await posted(pesso, "Pay a request with Apple Pay", "linkedin", "Pay in two taps.", "Pay a request in two taps with Apple Pay.\n");
  await confirmPlay({ id: unrecorded, baseVersion: (await readPlayById(unrecorded, root)).frontmatter.version }, root);
  // Formats: a launch play with only a date (scheduledFor), and two fan-out children of the approved play.
  const launch = await play(pesso, "Pesso on Product Hunt", "product-hunt", "Send dollars with an email.", {
    origin: { kind: "launch", venue: "product-hunt" },
    scheduledFor: new Date(Date.now() + 23 * DAY_MS).toISOString(),
  });
  const fanout = { origin: { kind: "fanout", parentId: approved } };
  const child = await play(pesso, "Send USD by email, for LinkedIn", "linkedin", "All you need is their email.", fanout);
  await play(pesso, "Send USD by email, the long version", "blog", "All you need is their email.", fanout);
  return {
    idea: idea.frontmatter.id,
    draft: draftId,
    conflict,
    plain,
    approved,
    published,
    due,
    unrecorded,
    measured,
    noUsual,
    notWorked,
    launch: launch.frontmatter.id,
    child: child.frontmatter.id,
  };
}

const RESEARCH_NOTE = `## What moved

The send-money-home page brought 412 visits in two weeks (PostHog). X posts reach builders, not senders.

## Next ideas

- A short clip of the send flow, under 30 seconds.
- A docs quickstart for payment links.
`;

const VOICE = `Plain, short sentences. Say what the money does, never "seamless" or "revolutionary".
`;

/** Pesso's notes list: a research note and the voice file; returns the research note's id. */
async function seedNotes(pesso: string, root: string): Promise<string> {
  const note = await createGrowthDoc({ productId: pesso, kind: "research", title: "Research, week 50", body: RESEARCH_NOTE }, root);
  await createGrowthDoc({ productId: pesso, kind: "voice", title: "Pesso voice", body: VOICE }, root);
  return note.frontmatter.id;
}

/**
 * Ship a feature for real: a feature, a `final` walkthrough, then its approval. With a product
 * picked first the approval adds its three ship ideas; with none, and more than one product and
 * no lessons to match on, it leaves a pending entry for the strip.
 */
async function ship(title: string, root: string, productId?: string): Promise<string> {
  const feature = await createFeature(title, root);
  if (productId) await setFeatureProduct(feature.id, productId, root);
  const wt = await createDocument(
    { featureId: feature.id, stage: "walkthrough", phase: "final", title: `${title} walkthrough`, body: `## What shipped\n\n${title}.\n` },
    root
  );
  await setStatus(wt.frontmatter.id, "approved", root);
  return feature.id;
}

/** Shipped features no product matched: two on the main board (mockup 12), six on the pending-many board. */
const PENDING = ["Pesso balance charts", "Stop-gate fixes"];
const PENDING_MANY = [...PENDING, "Payment links", "Send by email", "Board host check", "Weekly digest"];

async function project(base: string, name: string): Promise<string> {
  const root = path.join(base, name);
  await fs.mkdir(root, { recursive: true });
  await initProject(root);
  return root;
}

async function serve(root: string, port: number): Promise<BoardServer> {
  const board = await startBoardServer({ root, port });
  if (!board) throw new Error(`the board for ${root} did not start`);
  return board;
}

async function main(): Promise<void> {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-growth-fixture-"));
  const mainRoot = await project(base, "growth-fixture");
  const oneRoot = await project(base, "growth-fixture-one");
  const emptyRoot = await project(base, "growth-fixture-empty");
  const manyRoot = await project(base, "growth-fixture-pending");
  process.env.SPECMANAGER_PROJECT_DIR = mainRoot;

  const pesso = await seedPesso(mainRoot, true);
  const sm = await seedSpecManager(mainRoot);
  await createProduct({ title: "Field Notes", site: "https://fieldnotes.example", repos: [], code: "FN" }, mainRoot);
  const ids = await seedPlays(pesso, sm, mainRoot);
  const note = await seedNotes(pesso, mainRoot);
  await ship("Balance charts", mainRoot, pesso);
  for (const title of PENDING) await ship(title, mainRoot);
  await seedPesso(oneRoot);
  await seedPesso(manyRoot);
  await seedSpecManager(manyRoot);
  for (const title of PENDING_MANY) await ship(title, manyRoot);

  const board = await serve(mainRoot, PORT);
  const one = await serve(oneRoot, PORT - 2);
  const empty = await serve(emptyRoot, PORT - 1);
  const many = await serve(manyRoot, PORT - 3);
  const g = `${board.url}/#growth`;
  const states: [string, string, string][] = [
    ["empty", `${empty.url}/#growth`, "mockup 1"],
    ["one-product", `${one.url}/#growth`, "mockup 2"],
    ["unaudited-product", g, "mockup 2; the Field Notes row"],
    ["cards", g, "mockup 3"],
    ["two-products", g, "mockup 4"],
    ["narrowed", `${g}/pesso`, "mockup 5"],
    ["tile-open", g, "mockup 6; press the SEO tile on the Pesso row"],
    ["missing-open", g, "mockup 7; press the dashed missing tile on the Pesso row"],
    ["panel-idea", g, `mockup 8; press "Request money with a link" (${ids.idea})`],
    ["panel-draft", g, `mockup 8; press "README growth section" (${ids.draft})`],
    [
      "panel-conflict",
      g,
      `mockup 8; open "Payment links quickstart", edit, run: curl -s -X PUT -H 'content-type: application/json' -d '{"hook":"Changed on disk"}' ${board.url}/api/growth/plays/${ids.conflict} ; then Save`,
    ],
    ["panel-approved", g, `mockup 9; press "Send USD by email" (${ids.approved})`],
    ["panel-plain-text", g, `mockup 9; press "Send home without a wallet" (${ids.plain})`],
    ["panel-published", g, `mockup 10; press "Payment links guide" (${ids.published})`],
    ["panel-published-due", g, `mockup 10; press "Fees, side by side" (${ids.due}), measure date already passed`],
    ["card-published", g, 'mockup 3; the clock and date on "Payment links guide" in Published'],
    ["card-published-due", g, 'mockup 3; the clock and date in the due colour on "Fees, side by side"'],
    ["unrecorded", g, `no mockup; "Pay a request with Apple Pay" is confirmed with no link yet, still in Approved (${ids.unrecorded})`],
    ["panel-measured", g, `mockup 11; press "Send money home page" (${ids.measured}): 1,840 visits, worked, bars against the SEO usual of 620`],
    ["panel-measured-no-usual", g, `mockup 11; press "v1.10 release notes" (${ids.noUsual}), the first GitHub result, so no bars`],
    ["panel-measured-not-worked", g, `mockup 11; press "Request money with a link, LinkedIn" (${ids.notWorked}): grey chip, typed by you`],
    ["card-worked", g, 'mockup 3; the "worked" badge on "Send money home page" in Measured'],
    ["card-not-worked", g, 'mockup 3; the plain "didn\'t work" badge on "Request money with a link, LinkedIn"'],
    ["card-shipped", g, 'mockup 3; the up-arrow mark on "Changelog: Balance charts" in Ideas (hover for its title)'],
    ["panel-shipped-origin", g, 'mockup 8; press "Changelog: Balance charts", then its "from shipped" link opens the walkthrough'],
    ["card-scheduled", g, `mockup 3; the date alone on "Pesso on Product Hunt" (${ids.launch})`],
    ["card-fanout", g, `no mockup; the branch mark on "Send USD by email, for LinkedIn" (${ids.child})`],
    ["panel-fanout-origin", g, 'mockup 8; press "Send USD by email, for LinkedIn", then "fan-out of" opens the parent'],
    ["notes-list", g, 'no mockup; press the "notes 2" chip under the Pesso label'],
    ["doc-panel", g, 'no mockup; in the notes list press "Research, week 50"'],
    [
      "doc-conflict",
      g,
      `no mockup; open "Research, week 50", edit, run: curl -s -X PUT -H 'content-type: application/json' -d '{"body":"Changed on disk"}' ${board.url}/api/growth/docs/${note} ; then Save`,
    ],
    ["portfolio", g, "no mockup; press Portfolio, left of All: one row per product, one column per channel"],
    ["gaps-list", g, 'no mockup; press the dashed "gaps 3" chip under the Pesso label'],
    ["gap-handed-off", g, 'no mockup; in the gaps list press Hand off on "Send a sign-up event": the row names the draft feature'],
    ["builder-origin-chip", `${board.url}/#builder`, 'no mockup; after the hand-off, the "from Pesso tracking gap" chip on the "Send a sign-up event" row'],
    ["pending-strip", g, "mockup 12; the amber strip under the scorecard"],
    ["pending-picked", g, "mockup 12; press PES on the first row (Pesso balance charts)"],
    ["pending-many", `${many.url}/#growth`, "mockup 12; six waiting, five shown and +1 more"],
    ["sources-row", g, "mockup 14; Pesso's data-sources row: a no-access Sign-up events chip, \"7 not needed · 2 unknown\", SEO tile present"],
    ["missing-source-title", g, "mockup 15; hover or focus the Search Console chip on the Pesso row"],
    ["sources-open", g, "mockup 16; press any Pesso source chip: 1 of 8 connected, no-access and unknown rows"],
    ["sources-unchecked", g, 'mockup 17; the "Data sources not checked" chip on the SpecManager row'],
    ["pending-error", g, "mockup 12; stop the fixture (Ctrl-C), then press a pill on the still-open page"],
  ];

  console.log(`tmp projects: ${base}`);
  console.log(`board: ${board.url}${board.port === PORT ? "" : ` (port ${PORT} was taken)`}`);
  for (const [state, url, how] of states) console.log(`  ${state.padEnd(25)} ${url}  ${how}`);
  console.log("Ctrl-C to stop.");

  const stop = async (): Promise<void> => {
    await Promise.all([board.stop(), one.stop(), empty.stop(), many.stop()]);
    await fs.rm(base, { recursive: true, force: true });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
