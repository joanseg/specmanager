// Phase 2 smoke test — boots board server against a tmp project,
// hits REST endpoints, opens a WS, and asserts file-change → event.

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";

import {
  confirmPlay,
  createFeature,
  createGrowthDoc,
  createPlay,
  createProduct,
  createDocument,
  createResearchDoc,
  createTask,
  DATA_SOURCES,
  featureDir,
  initProject,
  nextEvidenceRun,
  pidFilePath,
  readFeature,
  recordUiEvidence,
  setStatus,
  studyNotesDir,
  writeGrowthProfile,
  writeResearchDoc,
} from "./core/index.js";
import { startBoardServer, type BoardServer } from "./board-server.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok — ${msg}`);
}

async function pickPort(): Promise<number> {
  // Use a port unlikely to collide with the default 4317.
  return 4317 + Math.floor(Math.random() * 1000);
}

/** JSON request against the board; returns status and parsed body. */
async function call<T>(
  url: string,
  method = "GET",
  body?: unknown
): Promise<{ status: number; json: T }> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}

/** Resolve on the first WS `file.changed` event whose path matches, after `trigger` runs. */
function awaitFileChanged(
  port: number,
  match: (filePath: string) => boolean,
  trigger: () => Promise<void>
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error("timed out waiting for file.changed event"));
    }, 4000);
    ws.on("open", () => void trigger());
    ws.on("message", (data) => {
      const event = JSON.parse(String(data)) as { type: string; filePath?: string };
      if (event.type === "file.changed" && match(event.filePath ?? "")) {
        clearTimeout(timer);
        ws.close();
        resolve(event.filePath!);
      }
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Research REST routes: create a study, read/save a doc (incl. 409), hand off
 * `[S<n>]` build items (created, then skipped), unknown ids → 404, and a WS
 * `file.changed` for a note dropped in the study's `notes/`.
 */
async function researchChecks(board: BoardServer, root: string): Promise<void> {
  const api = board.url;

  const missing = await call<{ error: string }>(`${api}/api/studies`, "POST", { title: "x" });
  assert(missing.status === 400, "POST /api/studies without idea → 400");

  const created = await call<{ id: string; slug: string }>(`${api}/api/studies`, "POST", {
    title: "Oposiciones",
    idea: "Exam prep app",
  });
  assert(created.status === 200, "POST /api/studies → 200");
  const study = created.json;
  assert(study.id === "study-oposiciones", "study id derives from the title");

  const listed = await call<Array<{ id: string; nextStep: string }>>(`${api}/api/studies`);
  assert(listed.status === 200 && listed.json.length === 1, "GET /api/studies lists the study");
  assert(listed.json[0]!.nextStep === "market", "new study's next step is market");

  const one = await call<Array<{ id: string }>>(`${api}/api/studies?studyId=${study.id}`);
  assert(one.json.length === 1 && one.json[0]!.id === study.id, "GET /api/studies?studyId= filters");

  const unknownStudy = await call<{ error: string }>(`${api}/api/studies?studyId=study-nope`);
  assert(unknownStudy.status === 404, "GET /api/studies?studyId=<unknown> → 404");

  // Seed market → user-research (+ findings) through core, so strategy's gate opens.
  const market = await createResearchDoc(
    { studyId: study.id, kind: "market", title: "Market", body: "## Size\nsmall\n" },
    root
  );
  const marketId = market.frontmatter.id;

  const read = await call<{ id: string; body: string; version: number }>(
    `${api}/api/research/${marketId}`
  );
  assert(read.status === 200 && read.json.body.includes("small"), "GET /api/research/:id → body");

  const saved = await call<{ version: number; generatedBy: string }>(
    `${api}/api/research/${marketId}`,
    "PUT",
    { body: "## Size\nedited\n", baseVersion: 1 }
  );
  assert(saved.status === 200 && saved.json.version === 2, "PUT /api/research/:id bumps version");
  assert(saved.json.generatedBy === "human", "PUT /api/research/:id records generatedBy human");

  const stale = await call<{ error: string }>(`${api}/api/research/${marketId}`, "PUT", {
    body: "should fail",
    baseVersion: 1,
  });
  assert(stale.status === 409, "PUT /api/research/:id with stale baseVersion → 409");

  const unknownDoc = await call<{ error: string }>(`${api}/api/research/market-nope`);
  assert(unknownDoc.status === 404, "GET /api/research/<unknown> → 404");

  const dep = { dependsOn: [marketId], basedOn: { [marketId]: 2 } };
  const ur = await createResearchDoc(
    { studyId: study.id, kind: "user-research", title: "UR", ...dep },
    root
  );
  await writeResearchDoc(
    { id: ur.frontmatter.id, findings: ["2026-10-01-P1.md"], baseVersion: 1 },
    root
  );
  await createResearchDoc(
    {
      studyId: study.id,
      kind: "strategy",
      title: "Strategy",
      body: [
        "## What to build",
        "",
        "1. [S1] **Mock exams** — the core loop",
        "2. [S2] **Spaced repetition** — retention",
        "",
      ].join("\n"),
      dependsOn: [ur.frontmatter.id],
      basedOn: { [ur.frontmatter.id]: 2 },
    },
    root
  );

  type Handoff = { created: Array<{ id: string }>; skipped: Array<{ itemId: string }> };
  const handoffUrl = `${api}/api/studies/${study.id}/handoff`;
  const first = await call<Handoff>(handoffUrl, "POST", { itemIds: ["S1"] });
  assert(first.status === 200 && first.json.created.length === 1, "handoff S1 creates a feature");

  const second = await call<Handoff>(handoffUrl, "POST", { itemIds: ["S1", "S2"] });
  assert(
    second.json.created.length === 1 &&
      second.json.skipped.length === 1 &&
      second.json.skipped[0]!.itemId === "S1",
    "re-handoff skips S1 and creates S2"
  );

  const emptyIds = await call<{ error: string }>(handoffUrl, "POST", { itemIds: [] });
  assert(emptyIds.status === 400, "handoff with empty itemIds → 400");

  const badItem = await call<{ error: string }>(handoffUrl, "POST", { itemIds: ["S7"] });
  assert(badItem.status === 400, "handoff with an unknown build item → 400");

  const unknownHandoff = await call<{ error: string }>(
    `${api}/api/studies/study-nope/handoff`,
    "POST",
    { itemIds: ["S1"] }
  );
  assert(unknownHandoff.status === 404, "handoff on an unknown study → 404");

  const notePath = path.join(studyNotesDir(study.slug, root), "2026-10-02-P2.md");
  const changed = await awaitFileChanged(
    board.port,
    (p) => p.includes(`${path.sep}notes${path.sep}`),
    () => fs.writeFile(notePath, "masked note\n", "utf8")
  );
  assert(changed.endsWith("2026-10-02-P2.md"), "WS file.changed fires for a note dropped in notes/");
}

/** Resolve with the first WS event `match` accepts, after `trigger` runs. */
function awaitEvent<E extends { type: string }>(
  port: number,
  match: (event: E) => boolean,
  trigger: () => Promise<unknown>
): Promise<E> {
  return new Promise<E>((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error("timed out waiting for a WS event"));
    }, 4000);
    ws.on("open", () => void trigger());
    ws.on("message", (data) => {
      const event = JSON.parse(String(data)) as E;
      if (match(event)) {
        clearTimeout(timer);
        ws.close();
        resolve(event);
      }
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Growth routes: products overview, read/save a play (a social body byte for byte, 409, 404),
 * the status route accepting approved/drafted only (published and measured → 400), no
 * confirm/publish/result route, and growth events plus growth/ file changes over WS.
 */
async function growthChecks(board: BoardServer, root: string): Promise<void> {
  const api = board.url;
  type Overview = {
    products: Array<{ id: string; plays: Array<{ id: string; status: string }>; dataSources: Array<{ id: string; state: string }> }>;
  };
  type Play = { id: string; status: string; version: number; body: string; plainText: boolean; generatedBy: string };

  const empty = await call<Overview>(`${api}/api/products`);
  assert(empty.status === 200 && empty.json.products.length === 0, "GET /api/products with no products → empty list");

  const created = await awaitEvent<{ type: string; productId?: string }>(
    board.port,
    (e) => e.type === "product.created",
    () => createProduct({ title: "Acme Wallet", site: "https://acme.example", repos: [] }, root)
  );
  const productId = created.productId!;
  assert(productId === "product-acme-wallet", "WS forwards product.created");
  await writeGrowthProfile(
    { productId, profile: { recommendations: [{ channel: "x", reason: "a" }, { channel: "blog", reason: "b" }] } },
    root
  );
  const idea = await createPlay({ productId, title: "Launch thread", channel: "x", hook: "Get paid" }, root);
  const id = idea.frontmatter.id;

  const listed = await call<Overview>(`${api}/api/products`);
  assert(listed.json.products[0]?.plays[0]?.id === id, "GET /api/products lists the product's plays");
  const one = await call<Overview>(`${api}/api/products?productId=${productId}`);
  assert(one.status === 200 && one.json.products.length === 1, "GET /api/products?productId= filters");
  assert(
    Array.isArray(one.json.products[0]?.dataSources) && one.json.products[0]!.dataSources.length === 0,
    "GET /api/products carries dataSources: [] before an audit records sources"
  );
  await writeGrowthProfile(
    {
      productId,
      profile: {
        surfaces: ["site", "signups", "app", "mobile-app", "paid", "newsletter", "x", "linkedin", "youtube", "tiktok", "instagram", "community", "support"]
          .map((id) => ({ id, present: id !== "paid", evidence: "" })),
        dataSources: DATA_SOURCES.map(({ id }) => ({ id, tool: id === "connected.search-console" ? "gsc" : null, access: true, hint: "", evidence: "" })),
      },
    },
    root
  );
  const sourced = (await call<Overview>(`${api}/api/products?productId=${productId}`)).json.products[0]!.dataSources;
  assert(
    sourced.map((d) => d.id).join(",") === DATA_SOURCES.map((d) => d.id).join(",") &&
      sourced[0]!.state === "connected" && sourced.find((d) => d.id === "connected.revenue")?.state === "not-needed",
    "GET /api/products returns dataSources[] per product in table order, with computed states"
  );
  const unknownProduct = await call<{ error: string }>(`${api}/api/products?productId=product-nope`);
  assert(unknownProduct.status === 404, "GET /api/products?productId=<unknown> → 404");

  const read = await call<Play>(`${api}/api/growth/plays/${id}`);
  assert(read.status === 200 && read.json.status === "idea" && read.json.plainText, "GET /api/growth/plays/:id → an idea on a plain-text channel");
  assert((await call<{ error: string }>(`${api}/api/growth/plays/play-acme-wallet-nope`)).status === 404, "GET an unknown play → 404");
  assert((await call<{ error: string }>(`${api}/api/growth/plays/nope`)).status === 404, "GET a non-play id → 404");

  const ideaApprove = await call<{ error: string }>(`${api}/api/growth/plays/${id}/status`, "POST", { status: "approved" });
  assert(ideaApprove.status === 400, "approving an idea → 400");

  const social = "#USDC \\_under_ <https://acme.example>\n\n\n1/ plain text  \n";
  const updated = await awaitEvent<{ type: string; playId?: string; version?: number }>(
    board.port,
    (e) => e.type === "play.updated" && e.playId === id,
    () => call(`${api}/api/growth/plays/${id}`, "PUT", { body: social, baseVersion: 1 })
  );
  assert(updated.version === 2, "PUT /api/growth/plays/:id emits play.updated over WS");
  const saved = await call<Play>(`${api}/api/growth/plays/${id}`);
  assert(saved.json.body === social, "a social body reads back byte for byte");
  assert(saved.json.status === "drafted" && saved.json.generatedBy === "human", "PUT moves the idea to drafted as a human edit");
  const stale = await call<{ error: string }>(`${api}/api/growth/plays/${id}`, "PUT", { body: "late", baseVersion: 1 });
  assert(stale.status === 409, "PUT with a stale baseVersion → 409");
  const unknownPut = await call<{ error: string }>(`${api}/api/growth/plays/play-acme-wallet-nope`, "PUT", { body: "x" });
  assert(unknownPut.status === 404, "PUT an unknown play → 404");

  const statusUrl = `${api}/api/growth/plays/${id}/status`;
  for (const status of ["published", "measured", "idea", undefined]) {
    const refused = await call<{ error: string }>(statusUrl, "POST", { status });
    assert(refused.status === 400, `status route refuses ${status ?? "a missing status"} with 400`);
  }
  assert((await call<Play>(`${api}/api/growth/plays/${id}`)).json.status === "drafted", "refused moves leave the play drafted");
  const approved = await call<Play>(statusUrl, "POST", { status: "approved" });
  assert(approved.status === 200 && approved.json.status === "approved", "POST status approved → approved");
  const back = await call<Play>(statusUrl, "POST", { status: "drafted" });
  assert(back.status === 200 && back.json.status === "drafted", "POST status drafted → back to draft");
  const unknownStatus = await call<{ error: string }>(`${api}/api/growth/plays/play-acme-wallet-nope/status`, "POST", { status: "approved" });
  assert(unknownStatus.status === 404, "status on an unknown play → 404");

  const reapproved = await call<Play>(statusUrl, "POST", { status: "approved" });
  await confirmPlay({ id, baseVersion: reapproved.json.version }, root);
  const confirmedPublish = await call<{ error: string }>(statusUrl, "POST", { status: "published" });
  assert(confirmedPublish.status === 400, "status route still refuses published on a confirmed play (400)");
  const stillApproved = (await call<Play & { publication?: unknown }>(`${api}/api/growth/plays/${id}`)).json;
  assert(stillApproved.status === "approved" && stillApproved.publication === undefined, "the confirmed play stays approved and unpublished");

  for (const route of ["confirm", "publish", "result"]) {
    const res = await fetch(`${api}/api/growth/plays/${id}/${route}`, { method: "POST" });
    assert(res.status === 404, `no /${route} route on the board (404)`);
  }

  type Doc = { id: string; version: number; title: string; body: string; generatedBy: string };
  const note = await createGrowthDoc({ productId, kind: "research", title: "What works", body: "# Niche\n" }, root);
  const docUrl = `${api}/api/growth/docs/${note.frontmatter.id}`;
  const docRead = await call<Doc>(docUrl);
  assert(docRead.status === 200 && docRead.json.body === "# Niche\n" && docRead.json.version === 1, "GET /api/growth/docs/:id → the doc and its body");
  const docSaved = await call<Doc>(docUrl, "PUT", { body: "# Niche v2\n", baseVersion: 1 });
  assert(docSaved.status === 200 && docSaved.json.version === 2 && docSaved.json.generatedBy === "human", "PUT /api/growth/docs/:id saves as a human edit, v2");
  assert((await call<Doc>(docUrl)).json.body === "# Niche v2\n", "a saved growth doc reads back");
  const docStale = await call<{ error: string }>(docUrl, "PUT", { body: "late", baseVersion: 1 });
  assert(docStale.status === 409, "PUT a growth doc with a stale baseVersion → 409");
  assert((await call<{ error: string }>(`${api}/api/growth/docs/gdoc-acme-wallet-nope`)).status === 404, "GET an unknown growth doc → 404");
  assert((await call<{ error: string }>(`${api}/api/growth/docs/gdoc-acme-wallet-nope`, "PUT", { body: "x" })).status === 404, "PUT an unknown growth doc → 404");
  assert((await call<{ error: string }>(`${api}/api/growth/docs/nope`)).status === 404, "GET a non-gdoc id → 404");

  await sleep(500); // let the route writes' own file.changed events flush first
  const changed = await awaitFileChanged(
    board.port,
    (p) => p.includes(`${path.sep}growth${path.sep}`),
    () => fs.appendFile(idea.filePath, "hand edit", "utf8")
  );
  assert(changed === idea.filePath, `WS file.changed fires for a play edited under growth/ (got ${changed})`);
}

/**
 * Ship-to-content route: with two products a shipped feature waits in pendingShips; picking a
 * product adds its three ideas and clears the entry, null skips it, an unknown feature is 404.
 */
async function shipChecks(board: BoardServer, root: string): Promise<void> {
  const api = board.url;
  type Overview = { pendingShips: Array<{ featureId: string; title: string }> };
  type Picked = { productId: string | null; created: Array<{ origin: { kind: string; template: string } }> };
  const second = await createProduct({ title: "Beta Tool", site: "https://beta.example", repos: [] }, root);
  await writeGrowthProfile(
    { productId: second.id, profile: { recommendations: [{ channel: "x", reason: "a" }, { channel: "blog", reason: "b" }] } },
    root
  );
  const ship = async (title: string) => {
    const f = await createFeature(title, root);
    const wt = await createDocument({ featureId: f.id, stage: "walkthrough", title: "Final", phase: "final" }, root);
    await setStatus(wt.frontmatter.id, "approved", root);
    return f;
  };
  const picked = await ship("Ship pick");
  const skipped = await ship("Ship skip");
  const waiting = await call<Overview>(`${api}/api/products`);
  assert(
    waiting.json.pendingShips.map((e) => e.title).join(",") === "Ship pick,Ship skip",
    "GET /api/products lists shipped features with no certain product in pendingShips"
  );

  const pick = await call<Picked>(`${api}/api/features/${picked.id}/product`, "POST", { productId: second.id });
  assert(
    pick.status === 200 && pick.json.created.map((p) => p.origin.template).join(",") === "changelog,launch-post,demo-script",
    "POST /api/features/:id/product with a product adds its three ship ideas"
  );
  assert((await readFeature(picked.slug, root)).growthProduct === second.id, "the pick is stored as growthProduct");
  const skip = await call<Picked>(`${api}/api/features/${skipped.id}/product`, "POST", { productId: null });
  assert(skip.status === 200 && skip.json.created.length === 0, "POST /api/features/:id/product with null skips");
  assert((await readFeature(skipped.slug, root)).growthProduct === null, "the skip is stored as growthProduct null");
  const after = await call<Overview>(`${api}/api/products`);
  assert(after.json.pendingShips.length === 0, "a pick and a skip both clear pendingShips");

  const unknown = await call<{ error: string }>(`${api}/api/features/feat-nope/product`, "POST", { productId: null });
  assert(unknown.status === 404, "POST /api/features/:id/product on an unknown feature → 404");
  const absent = await call<{ error: string }>(`${api}/api/features/${picked.id}/product`, "POST", {});
  assert(absent.status === 400, "POST /api/features/:id/product without productId → 400");
}

/**
 * Gap handoff route: a picked gap becomes a draft feature with a growth origin, a second pick is
 * skipped, gaps[] names the feature, and bad input is 400 or 404.
 */
async function gapChecks(board: BoardServer, root: string): Promise<void> {
  const api = board.url;
  type Handoff = { created: Array<{ id: string; currentStage: string; origin?: Record<string, unknown> }>; skipped: Array<{ gapId: string; featureId: string }> };
  type Overview = { products: Array<{ gaps: Array<{ id: string; featureId: string | null }> }> };
  const p = await createProduct({ title: "Gap Co", site: "https://gap.example", repos: [] }, root);
  const { profile } = await writeGrowthProfile(
    {
      productId: p.id,
      profile: {
        recommendations: [{ channel: "x", reason: "a" }, { channel: "blog", reason: "b" }],
        areas: {
          analytics: { summary: "", checks: [{ id: "no-conversion-events", label: "Track sign-ups", result: "gap", evidence: "no events" }] },
          seo: { summary: "", checks: [{ id: "sitemap", label: "Sitemap", result: "ok", evidence: "present" }] },
          channels: { summary: "", checks: [] },
          connected: { summary: "", checks: [] },
          positioning: { summary: "", checks: [] },
        },
      },
    },
    root
  );
  const url = `${api}/api/products/${p.id}/gaps/handoff`;
  const first = await call<Handoff>(url, "POST", { gapIds: ["no-conversion-events"] });
  const made = first.json.created[0];
  assert(
    first.status === 200 && first.json.created.length === 1 && made?.currentStage === "prd" &&
      made.origin?.productId === p.id && made.origin.gapId === "no-conversion-events" &&
      made.origin.item === "Track sign-ups" && made.origin.profileVersion === profile.version,
    "POST /api/products/:id/gaps/handoff creates a draft feature with a growth origin"
  );
  const again = await call<Handoff>(url, "POST", { gapIds: ["no-conversion-events"] });
  assert(
    again.status === 200 && again.json.created.length === 0 && again.json.skipped[0]?.featureId === made?.id,
    "a second gap handoff is skipped with the existing feature"
  );
  const overview = await call<Overview>(`${api}/api/products?productId=${p.id}`);
  const gaps = overview.json.products[0]?.gaps ?? [];
  assert(
    gaps.length === 1 && gaps[0]!.id === "no-conversion-events" && gaps[0]!.featureId === made?.id,
    "GET /api/products lists the gap with the feature it became (an ok check is not a gap)"
  );
  assert((await call<{ error: string }>(url, "POST", { gapIds: ["sitemap"] })).status === 400, "handing off a check that is not a gap → 400");
  assert((await call<{ error: string }>(url, "POST", { gapIds: [] })).status === 400, "gap handoff with no gapIds → 400");
  assert((await call<{ error: string }>(url, "POST", {})).status === 400, "gap handoff without gapIds → 400");
  const unknown = await call<{ error: string }>(`${api}/api/products/product-nope/gaps/handoff`, "POST", { gapIds: ["x"] });
  assert(unknown.status === 404, "gap handoff on an unknown product → 404");
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Raw GET that sends `rawPath` byte-for-byte (fetch would normalise `..`). */
function rawGet(port: number, rawPath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: rawPath, method: "GET" }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("error", reject);
    req.end();
  });
}

/** Request with an explicit `Host` header (fetch drops it); returns the status code. */
function hostRequest(port: number, host: string, method: string, rawPath: string, body?: unknown): Promise<number> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers: Record<string, string> = { host };
    if (payload) headers["content-type"] = "application/json";
    const req = http.request({ host: "127.0.0.1", port, path: rawPath, method, headers }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("error", reject);
    req.end(payload);
  });
}

/** WebSocket upgrade with an explicit `Host`; resolves "open" or the refusal status. */
function hostUpgrade(port: number, host: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { host } });
    ws.on("open", () => {
      ws.close();
      resolve("open");
    });
    ws.on("unexpected-response", (_req, res) => {
      res.resume();
      resolve(String(res.statusCode));
    });
    ws.on("error", reject);
  });
}

/** Host check: loopback passes on any port; a foreign Host gets 403 on GET, PUT, the status POST and WS. */
async function hostChecks(board: BoardServer, port: number, docId: string): Promise<void> {
  for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`, "localhost"]) {
    assert((await hostRequest(port, host, "GET", "/api/features")) === 200, `Host ${host} → GET 200`);
  }
  assert((await hostUpgrade(port, `localhost:${port}`)) === "open", "Host localhost → WS upgrade opens");

  const before = (await (await fetch(`${board.url}/api/documents/${docId}`)).json()) as { version: number; status: string };
  for (const host of ["evil.example", `evil.example:${port}`, "127.0.0.1.evil.example"]) {
    assert((await hostRequest(port, host, "GET", "/api/features")) === 403, `Host ${host} → GET 403`);
    assert((await hostRequest(port, host, "GET", "/")) === 403, `Host ${host} → GET / 403`);
    const put = await hostRequest(port, host, "PUT", `/api/documents/${docId}`, {
      body: "# PRD\nRebound edit.",
      baseVersion: before.version,
    });
    assert(put === 403, `Host ${host} → PUT document 403`);
    const status = await hostRequest(port, host, "POST", `/api/documents/${docId}/status`, { status: "approved" });
    assert(status === 403, `Host ${host} → POST status 403`);
    assert((await hostUpgrade(port, host)) === "403", `Host ${host} → WS upgrade 403`);
  }
  const after = (await (await fetch(`${board.url}/api/documents/${docId}`)).json()) as { version: number; status: string };
  assert(
    after.version === before.version && after.status === before.status,
    "refused requests changed nothing (version and status unchanged)",
  );
}

/** Evidence routes: JSON list, PNG serve, and 404 on unknown or traversal input. */
async function evidenceChecks(board: BoardServer, port: number, root: string): Promise<void> {
  const f = await createFeature("Evidence board", root);
  await createTask({ featureId: f.id, title: "UI work", phase: "ui", complexity: 1 }, root);
  const { run, dir } = await nextEvidenceRun(f.id, "ui", root);
  await fs.mkdir(dir, { recursive: true });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await fs.writeFile(path.join(dir, "ready--light--390.png"), png);
  await fs.writeFile(path.join(dir, "stray.png"), png);
  await recordUiEvidence(
    {
      featureId: f.id,
      phase: "ui",
      run,
      manifest: {
        featureId: f.id,
        phase: "ui",
        run,
        createdAt: "2026-12-01T00:00:00.000Z",
        verdict: "pass",
        platform: "web",
        tools: "chrome-devtools",
        mockups: [],
        cells: [
          {
            state: "ready",
            theme: "light",
            width: "390",
            screenshot: "ready--light--390.png",
            mockupScreen: null,
            reached: { how: "real", detail: "opened the app" },
            uncaptured: null,
            issues: [],
          },
        ],
      },
    },
    root
  );

  const base = `${board.url}/api/features/${f.id}/evidence`;
  const list = await call<Array<{ phase: string; runs: Array<{ run: string }> }>>(base);
  assert(list.status === 200, "GET /api/features/:id/evidence → 200");
  assert(
    list.json.length === 1 && list.json[0]!.phase === "ui" && list.json[0]!.runs[0]!.run === "r1",
    "evidence list names phase ui with run r1"
  );
  const unknownFeature = await call<{ error: string }>(`${board.url}/api/features/feat-nope/evidence`);
  assert(unknownFeature.status === 404, "GET evidence for an unknown feature → 404");

  const img = await fetch(`${base}/ui/r1/ready--light--390.png`);
  assert(img.status === 200, "GET evidence PNG → 200");
  assert(img.headers.get("content-type") === "image/png", "evidence PNG served as image/png");
  assert(Buffer.from(await img.arrayBuffer()).equals(png), "evidence PNG bytes round-trip");

  const p = `/api/features/${f.id}/evidence`;
  const misses: [string, string][] = [
    [`/api/features/feat-nope/evidence/ui/r1/ready--light--390.png`, "an unknown feature"],
    [`${p}/nope/r1/ready--light--390.png`, "an unknown phase"],
    [`${p}/ui/r0/ready--light--390.png`, "a malformed run id"],
    [`${p}/ui/rx/ready--light--390.png`, "a non-numeric run id"],
    [`${p}/ui/r2/ready--light--390.png`, "a run that does not exist"],
    [`${p}/ui/r1/stray.png`, "a PNG the manifest does not name"],
    [`${p}/ui/r1/manifest.json`, "the manifest itself"],
    [`${p}/../r1/ready--light--390.png`, "a raw .. phase segment"],
    [`${p}/ui/../ready--light--390.png`, "a raw .. run segment"],
    [`${p}/ui/r1/..`, "a raw .. file segment"],
    [`${p}/ui/r1/%2e%2e%2fr1%2fready--light--390.png`, "an encoded ../ file"],
    [`${p}/ui/r1/..%2F..%2F..%2Fplan%2Ftasks.json`, "an encoded traversal to tasks.json"],
    [`${p}/%2e%2e/r1/ready--light--390.png`, "an encoded .. phase"],
    [`${p}/ui/%2e%2e%2fr1/ready--light--390.png`, "an encoded ../ run"],
  ];
  for (const [raw, why] of misses) {
    const status = await rawGet(port, raw);
    assert(status === 404, `GET evidence PNG → 404 for ${why} (got ${status})`);
  }

  const checks = await call<Array<{ phase: string; uiCheck: unknown }>>(
    `${board.url}/api/features/${f.id}/ui-checks`
  );
  assert(
    checks.status === 200 && checks.json.length === 1 && checks.json[0]!.phase === "ui" && checks.json[0]!.uiCheck === null,
    "GET /api/features/:id/ui-checks lists every phase, uiCheck null with no plan block"
  );
  const unknownChecks = await call<{ error: string }>(`${board.url}/api/features/feat-nope/ui-checks`);
  assert(unknownChecks.status === 404, "GET ui-checks for an unknown feature → 404");

  await polishChecks(board, root, f.id, f.slug);
}

/** Polish route: 404 for an unknown feature, empty default with no file, the file's rounds otherwise. */
async function polishChecks(board: BoardServer, root: string, id: string, slug: string): Promise<void> {
  const url = `${board.url}/api/features/${id}/polish`;
  const unknown = await call<{ error: string }>(`${board.url}/api/features/feat-nope/polish`);
  assert(unknown.status === 404, "GET polish for an unknown feature → 404");

  const empty = await call<{ rounds: unknown[]; backlog: unknown[] }>(url);
  assert(
    empty.status === 200 && JSON.stringify(empty.json) === JSON.stringify({ rounds: [], backlog: [] }),
    "GET polish with no polish.json → { rounds: [], backlog: [] }"
  );

  const suggestion = { id: "p1", rank: 1, reason: "Tighten the header gap", screenshots: ["ready--light--390.png"] };
  await fs.writeFile(
    path.join(featureDir(slug, root), "polish.json"),
    JSON.stringify({
      rounds: [{ phase: "ui", run: "r1", createdAt: "2026-12-01T00:00:00.000Z", suggestions: [suggestion] }],
    })
  );
  const filled = await call<{ rounds: Array<{ run: string; picked: unknown; suggestions: unknown[] }>; backlog: unknown[] }>(url);
  assert(
    filled.status === 200 &&
      filled.json.rounds.length === 1 &&
      filled.json.rounds[0]!.run === "r1" &&
      filled.json.rounds[0]!.picked === null &&
      JSON.stringify(filled.json.rounds[0]!.suggestions) === JSON.stringify([suggestion]) &&
      filled.json.backlog.length === 0,
    "GET polish returns the file's rounds with schema defaults filled"
  );
}

/**
 * Phase B reap/rebind assertion.
 *
 * Seeds a stale board.pid for a spawned-then-killed process, starts the board,
 * and asserts it reaps the stale PID and binds, that board.pid then names the
 * new live owner (this process), and that stop() removes the file.
 */
async function reapRebindCheck(): Promise<void> {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-pid-"));
  const prevEnv = process.env.CLAUDE_PLUGIN_DATA;
  process.env.CLAUDE_PLUGIN_DATA = dataDir;
  try {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-reap-"));
    await initProject(root);

    // Spawn a short-lived child, kill it, and record its (now stale) PID.
    const child = spawn("node", ["-e", "setTimeout(() => {}, 60000)"], {
      stdio: "ignore",
    });
    const stalePid = child.pid!;
    child.kill("SIGKILL");
    await sleep(50);
    // pidFilePath() is keyed on sha1(root), so it MUST be passed this test's
    // tmp `root` — the same one startBoardServer gets below. Calling it bare
    // resolves to projectRoot(), i.e. the real repo, so the test would write
    // and read the *live session's* pidfile while the board under test wrote
    // a different one, and the owner assertion could never pass. That bug was
    // masked until now: bare pidFilePath() threw on an unset
    // SPECMANAGER_PROJECT_DIR/CLAUDE_PROJECT_DIR before reaching the assert.
    await fs.writeFile(pidFilePath(root), String(stalePid), "utf8");

    const port = await pickPort();
    const board = await startBoardServer({ root, port });
    assert(board, `board reaped stale board.pid and bound on port ${port}`);
    if (!board) return;

    const owner = (await fs.readFile(pidFilePath(root), "utf8")).trim();
    assert(
      Number.parseInt(owner, 10) === process.pid,
      "board.pid now holds the new live owner (this process)"
    );

    await board.stop();
    let stillThere = true;
    try {
      await fs.access(pidFilePath(root));
    } catch {
      stillThere = false;
    }
    assert(!stillThere, "stop() removed board.pid");
  } finally {
    if (prevEnv === undefined) delete process.env.CLAUDE_PLUGIN_DATA;
    else process.env.CLAUDE_PLUGIN_DATA = prevEnv;
  }
}

async function main(): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "specmanager-board-"));
  console.log(`tmp project: ${root}`);

  await initProject(root);
  const feature = await createFeature("Checkout corridor", root);
  await createDocument(
    {
      featureId: feature.id,
      stage: "prd",
      title: "Checkout corridor PRD",
      body: "# PRD\nDraft.",
    },
    root
  );

  const port = await pickPort();
  const board = await startBoardServer({ root, port });
  assert(board, `board server bound on port ${port}`);
  if (!board) return;

  try {
    // GET /api/board
    const boardRes = await fetch(`${board.url}/api/board`);
    assert(boardRes.ok, "GET /api/board → 200");
    const boardJson = (await boardRes.json()) as { features: Array<{ id: string; documents: unknown[] }> };
    assert(boardJson.features.length === 1, "board has 1 feature");
    assert(boardJson.features[0]!.documents.length === 1, "feature has 1 doc");

    // GET /api/features
    const featuresRes = await fetch(`${board.url}/api/features`);
    assert(featuresRes.ok, "GET /api/features → 200");

    // GET /api/features/:id
    const featureRes = await fetch(`${board.url}/api/features/${feature.id}`);
    assert(featureRes.ok, "GET /api/features/:id → 200");
    const featureJson = (await featureRes.json()) as { documents: Array<{ id: string }>; tasks: unknown[] };
    assert(featureJson.documents.length === 1, "feature view has 1 doc");
    assert(Array.isArray(featureJson.tasks), "feature view returns tasks array");

    // GET /api/documents/:id
    const docId = featureJson.documents[0]!.id;
    const docRes = await fetch(`${board.url}/api/documents/${docId}`);
    assert(docRes.ok, "GET /api/documents/:id → 200");
    const docJson = (await docRes.json()) as { body: string };
    assert(docJson.body.includes("PRD"), "doc body returned");

    // GET /api/stale
    const staleRes = await fetch(`${board.url}/api/stale`);
    assert(staleRes.ok, "GET /api/stale → 200");

    // PUT /api/documents/:id — successful update bumps version
    const putRes = await fetch(`${board.url}/api/documents/${docId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "# PRD\nEdited via REST.", baseVersion: 1 }),
    });
    assert(putRes.ok, "PUT /api/documents/:id → 200");
    const putJson = (await putRes.json()) as { version: number };
    assert(putJson.version === 2, "PUT bumps version to 2");

    // PUT with stale baseVersion → 409
    const conflictRes = await fetch(`${board.url}/api/documents/${docId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "should fail", baseVersion: 1 }),
    });
    assert(conflictRes.status === 409, "PUT with stale baseVersion → 409");

    // POST /api/documents/:id/status — approve, then reopen
    const approveRes = await fetch(`${board.url}/api/documents/${docId}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    });
    assert(approveRes.ok, "POST status=approved → 200");
    const approveJson = (await approveRes.json()) as { status: string };
    assert(approveJson.status === "approved", "approve persisted");

    const reopenRes = await fetch(`${board.url}/api/documents/${docId}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "draft" }),
    });
    assert(reopenRes.ok, "POST status=draft (reopen) → 200");

    // POST with bad status → 400
    const badRes = await fetch(`${board.url}/api/documents/${docId}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "nope" }),
    });
    assert(badRes.status === 400, "POST status=nope → 400");

    await hostChecks(board, port, docId);

    // GET /api/features/:id/gate — architecture gate fails because PRD is draft
    const gateRes = await fetch(
      `${board.url}/api/features/${feature.id}/gate?stage=architecture`
    );
    assert(gateRes.ok, "GET /api/features/:id/gate → 200");
    const gateJson = (await gateRes.json()) as { ok: boolean };
    assert(gateJson.ok === false, "architecture gate is closed when PRD is draft");

    // POST /api/features/:id/tasks — create a task
    const newTaskRes = await fetch(`${board.url}/api/features/${feature.id}/tasks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Wire it up" }),
    });
    assert(newTaskRes.ok, "POST /api/features/:id/tasks → 200");
    const newTask = (await newTaskRes.json()) as { id: string; status: string };
    assert(newTask.status === "todo", "new task starts todo");

    // PATCH /api/features/:featureId/tasks/:taskId — set in_progress with artifacts
    const patchRes = await fetch(
      `${board.url}/api/features/${feature.id}/tasks/${newTask.id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: "in_progress",
          artifacts: { commits: ["abc1234"], files: ["src/foo.ts"] },
        }),
      }
    );
    assert(patchRes.ok, "PATCH tasks → 200");
    const patched = (await patchRes.json()) as {
      status: string;
      artifacts: { commits: string[]; files: string[] };
    };
    assert(patched.status === "in_progress", "task status updated");
    assert(patched.artifacts.commits[0] === "abc1234", "task commit recorded");
    assert(patched.artifacts.files[0] === "src/foo.ts", "task file recorded");

    // PATCH to done → walkthrough gate now opens
    await fetch(`${board.url}/api/features/${feature.id}/tasks/${newTask.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    });
    const wgateRes = await fetch(
      `${board.url}/api/features/${feature.id}/gate?stage=walkthrough`
    );
    const wgateJson = (await wgateRes.json()) as { ok: boolean };
    assert(wgateJson.ok === true, "walkthrough gate opens when all tasks done");

    // PATCH unknown task → 404
    const missingRes = await fetch(
      `${board.url}/api/features/${feature.id}/tasks/task-999`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "done" }),
      }
    );
    assert(missingRes.status === 404, "PATCH unknown task → 404");

    // ── Phase A: design stage round-trip + compound plan gate ────────────
    // Re-approve the PRD so design's gate (which mirrors architecture's) is open.
    await fetch(`${board.url}/api/documents/${docId}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    });

    // Create an architecture draft.
    const archDoc = await createDocument(
      {
        featureId: feature.id,
        stage: "architecture",
        title: "Checkout corridor architecture",
        body: "# Architecture\nDraft.",
      },
      root
    );
    assert(archDoc.frontmatter.status === "draft", "architecture starts draft");

    // Gate state 1 — architecture draft, no design → plan CLOSED.
    let planGate = (await (
      await fetch(`${board.url}/api/features/${feature.id}/gate?stage=plan`)
    ).json()) as { ok: boolean; reason?: string };
    assert(planGate.ok === false, "plan gate closed when architecture draft (no design)");
    assert(
      (planGate.reason ?? "").includes("architecture"),
      "plan gate reason names architecture"
    );

    // Approve architecture.
    await fetch(`${board.url}/api/documents/${archDoc.frontmatter.id}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    });

    // Gate state 2 — architecture approved, no design → plan OPEN.
    planGate = (await (
      await fetch(`${board.url}/api/features/${feature.id}/gate?stage=plan`)
    ).json()) as { ok: boolean; reason?: string };
    assert(planGate.ok === true, "plan gate open when architecture approved + no design");

    // Design stage gate must be open now that the PRD is approved.
    const designGate = (await (
      await fetch(`${board.url}/api/features/${feature.id}/gate?stage=design`)
    ).json()) as { ok: boolean };
    assert(designGate.ok === true, "design gate opens when PRD approved");

    // Create a design draft. Default filename should be mockups.html.
    const designDoc = await createDocument(
      {
        featureId: feature.id,
        stage: "design",
        title: "Checkout corridor mockups",
        body: '<section class="sm-screen"><h1>List view</h1></section>',
      },
      root
    );
    assert(
      designDoc.filePath.endsWith("/design/mockups.html"),
      "design doc lands at design/mockups.html"
    );

    // Gate state 3 — architecture approved, design draft → plan CLOSED.
    planGate = (await (
      await fetch(`${board.url}/api/features/${feature.id}/gate?stage=plan`)
    ).json()) as { ok: boolean; reason?: string };
    assert(
      planGate.ok === false,
      "plan gate closed when design is draft (design exists → must approve)"
    );
    assert(
      (planGate.reason ?? "").includes("design"),
      "plan gate reason names design when design is the blocker"
    );

    // Approve design.
    await fetch(`${board.url}/api/documents/${designDoc.frontmatter.id}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    });

    // Gate state 4 — architecture approved, design approved → plan OPEN.
    planGate = (await (
      await fetch(`${board.url}/api/features/${feature.id}/gate?stage=plan`)
    ).json()) as { ok: boolean };
    assert(planGate.ok === true, "plan gate open when architecture + design both approved");

    // Design doc round-trip via REST: list_documents, read_document.
    const designListRes = await fetch(`${board.url}/api/board`);
    const designList = (await designListRes.json()) as {
      features: Array<{ documents: Array<{ id: string; stage: string }> }>;
    };
    const designOnBoard = designList.features[0]!.documents.find(
      (d) => d.stage === "design"
    );
    assert(
      designOnBoard?.id === designDoc.frontmatter.id,
      "design doc appears in /api/board features[].documents"
    );

    const designReadRes = await fetch(
      `${board.url}/api/documents/${designDoc.frontmatter.id}`
    );
    assert(designReadRes.ok, "GET /api/documents/:id returns design doc");
    const designRead = (await designReadRes.json()) as { stage: string; body: string };
    assert(designRead.stage === "design", "design doc round-trips stage field");
    assert(designRead.body.includes("sm-screen"), "design doc round-trips body");

    // ── Phase B: DESIGN.md sync via REST ───────────────────────────────
    const designSyncRes = await fetch(`${board.url}/api/design/sync`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "refresh" }),
    });
    assert(designSyncRes.ok, "POST /api/design/sync → 200");
    const designSyncJson = (await designSyncRes.json()) as {
      path: string;
      created: boolean;
      mode: string;
    };
    assert(designSyncJson.mode === "refresh", "design sync echoes refresh mode");
    assert(designSyncJson.path.endsWith("docs/DESIGN.md"), "design sync returns DESIGN.md path");
    const designOnDisk = await fs.readFile(designSyncJson.path, "utf8");
    assert(
      designOnDisk.includes("<!-- specmanager:design:start -->"),
      "DESIGN.md on disk has the design start marker"
    );

    // WS event on file change
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error("timed out waiting for file.changed event"));
      }, 4000);

      ws.on("open", async () => {
        // touch a spec file to trigger chokidar
        const docPath = path.join(
          root,
          ".claude/specs/features/checkout-corridor/prd/prd.md"
        );
        await fs.appendFile(docPath, "\n<!-- touched -->\n", "utf8");
      });
      ws.on("message", (data) => {
        const event = JSON.parse(String(data)) as { type: string };
        if (event.type === "file.changed") {
          console.log("ok — WS received file.changed event");
          clearTimeout(timer);
          ws.close();
          resolve();
        }
      });
      ws.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    await researchChecks(board, root);
    await evidenceChecks(board, port, root);
    await growthChecks(board, root);
    await shipChecks(board, root);
    await gapChecks(board, root);

    console.log("\nPhase 2 board-server assertions passed.");
    console.log(`Inspect the tmp project at: ${root}`);
  } finally {
    await board.stop();
  }

  // ── Phase B: reap stale board.pid + rebind, then stop() removes it ──────
  await reapRebindCheck();
  console.log("\nPhase B reap/rebind assertions passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
