// Growth fixture: tmp projects that seed every Growth-mode UI-check state, served on
// 127.0.0.1:4398 for the reviewer's UI check (plan row 2.22).
//
// Four boards: the main one (two audited products, Pesso and SpecManager, plus one with no
// audit yet, plays in the columns and two shipped features waiting for a product), one with a
// single product right after init, one with no product, and one with six waiting features. Prints one URL per state with what to press. Serves until Ctrl-C, then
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
  readPlayById,
} from "./core/index.js";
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

async function seedPesso(root: string): Promise<string> {
  const p = await createProduct({ title: "Pesso", site: "https://pesso.xyz", repos: [], code: "PES" }, root);
  await writeGrowthProfile(
    {
      productId: p.id,
      profile: {
        audience: "People in the US who send money to family abroad.",
        pitch: "Send dollars to anyone with an email address.",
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
          ...missing("blog", "changelog", "github", "linkedin", "youtube", "newsletter", "discord", "product-hunt", "hacker-news", "directories", "ai-assistants"),
        ],
      },
    },
    root
  );
  return p.id;
}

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
          ...missing("seo", "blog", "changelog", "linkedin", "youtube", "short-video", "newsletter", "discord", "product-hunt", "hacker-news", "directories", "ai-assistants"),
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
  const text = await fs.readFile(rec.filePath, "utf8");
  await fs.writeFile(rec.filePath, text.replaceAll(rec.frontmatter.publication!.at, ago(daysAgo)), "utf8");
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

  const pesso = await seedPesso(mainRoot);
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
    ["pending-strip", g, "mockup 12; the amber strip under the scorecard"],
    ["pending-picked", g, "mockup 12; press PES on the first row (Pesso balance charts)"],
    ["pending-many", `${many.url}/#growth`, "mockup 12; six waiting, five shown and +1 more"],
    ["pending-error", g, "mockup 12; stop the fixture (Ctrl-C), then press a pill on the still-open page"],
  ];

  console.log(`tmp projects: ${base}`);
  console.log(`board: ${board.url}${board.port === PORT ? "" : ` (port ${PORT} was taken)`}`);
  for (const [state, url, how] of states) console.log(`  ${state.padEnd(18)} ${url}  ${how}`);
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
