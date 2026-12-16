import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import Fastify, { FastifyInstance, FastifyReply } from "fastify";
import fastifyStatic from "@fastify/static";
import { WebSocketServer, WebSocket } from "ws";
import chokidar from "chokidar";

import {
  buildManifest,
  checkGate,
  createStudy,
  growthOverview,
  GrowthDocRecord,
  handoffGrowthGaps,
  isPlainTextChannel,
  playUsual,
  PlayRecord,
  readGrowthDocById,
  readPlayById,
  setPlayApproval,
  writeGrowthDoc,
  writePlay,
  handoffStudyItems,
  listStudySummaries,
  readResearchDocById,
  writeResearchDoc,
  createTask,
  events,
  getSpecSlice,
  getUiEvidence,
  listPhases,
  listDocuments,
  listFeatures,
  listStale,
  listTasks,
  pidFilePath,
  projectRoot,
  readDocumentById,
  readPolish,
  reapStalePid,
  removePidFile,
  resolveEvidenceFile,
  setFeatureProduct,
  setStatus,
  SpecEvent,
  specsDir,
  syncDesignMd,
  TaskComplexity,
  TaskStatus,
  updateTask,
  writeDocument,
  writePidFile,
} from "./core/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// dist/board-server.js → plugin root → ui/dist
const UI_DIST = path.resolve(here, "..", "..", "ui", "dist");
// dist/board-server.js → plugin root → .claude-plugin/plugin.json
const PLUGIN_VERSION: string = JSON.parse(
  readFileSync(path.resolve(here, "..", "..", ".claude-plugin", "plugin.json"), "utf8"),
).version;

/** Map a research core error to 409 (version conflict), 404 (not found) or 400. */
function researchError(reply: FastifyReply, err: unknown): { error: string } {
  const message = (err as Error).message;
  const notFound =
    (err as NodeJS.ErrnoException).code === "ENOENT" ||
    message.includes("not found") ||
    message.startsWith("not a study id");
  reply.code(message.startsWith("version conflict") ? 409 : notFound ? 404 : 400);
  return { error: message };
}

/** Map a growth core error to 409 (version conflict), 404 (not found or not an id) or 400. */
function growthError(reply: FastifyReply, err: unknown): { error: string } {
  const message = (err as Error).message;
  const notFound = /not found/i.test(message) || message.startsWith("Not a ");
  reply.code(message.startsWith("version conflict") ? 409 : notFound ? 404 : 400);
  return { error: message };
}

/** A play as the board reads it: frontmatter, the exact body, and whether it is plain text. */
async function playPayload(p: PlayRecord, root: string) {
  return {
    ...p.frontmatter,
    body: p.body,
    plainText: isPlainTextChannel(p.frontmatter.channel),
    usual: await playUsual(p, root),
    filePath: p.filePath,
  };
}

/** A growth doc as the board reads it: frontmatter, body and file path. */
function growthDocPayload(d: GrowthDocRecord) {
  return { ...d.frontmatter, body: d.body, filePath: d.filePath };
}

/**
 * True when a `Host` header names loopback (`127.0.0.1`, `localhost` or `[::1]`, any port).
 * The board refuses every other Host, so a DNS-rebinding page cannot reach it.
 */
export function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = host.toLowerCase().replace(/:\d+$/, "");
  return name === "127.0.0.1" || name === "localhost" || name === "[::1]";
}

export interface BoardServer {
  url: string;
  port: number;
  stop: () => Promise<void>;
}

// Bind the board to `preferred`, falling forward through `preferred+1..+scanBound`
// and finally an ephemeral `{ port: 0 }` (guaranteed last resort) whenever a
// candidate is already taken or refused. Re-`listen` on the same Fastify
// instance after EADDRINUSE is supported (verified against Fastify's own
// test/listen.5.test.js). Returns the real bound port — read back from the
// server address so the ephemeral `0` case reports its assigned port too.
// Throws only if even the ephemeral bind fails, or on any non-bind error.
async function bindWithFallback(
  app: FastifyInstance,
  host: string,
  preferred: number,
  scanBound: number,
): Promise<number> {
  const candidates: number[] = [];
  for (let p = preferred; p <= preferred + scanBound; p++) candidates.push(p);
  candidates.push(0); // ephemeral — guaranteed last resort

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      await app.listen({ port: candidate, host });
      return (app.server.address() as AddressInfo).port;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      const isLast = i === candidates.length - 1;
      if (!isLast && (code === "EADDRINUSE" || code === "EACCES")) continue;
      throw err;
    }
  }

  // Unreachable: the ephemeral candidate either binds or throws above.
  throw new Error("bindWithFallback: exhausted all candidates");
}

export async function startBoardServer(opts: {
  root?: string;
  port?: number;
} = {}): Promise<BoardServer | null> {
  const root = opts.root ?? projectRoot();
  const port = opts.port ?? Number(process.env.SPECMANAGER_BOARD_PORT ?? 4317);

  const app: FastifyInstance = Fastify({ logger: false });

  // Loopback Host only, on every route; the WebSocket upgrade checks the same below.
  app.addHook("onRequest", async (req, reply) => {
    if (!isLoopbackHost(req.headers.host)) return reply.code(403).send({ error: "host not allowed" });
  });

  // REST -------------------------------------------------------------------
  app.get("/api/board", async () => ({
    ...(await buildManifest(root)),
    projectName: path.basename(root),
    pluginVersion: PLUGIN_VERSION,
  }));

  app.get("/api/features", async () => listFeatures(root));

  app.get<{ Params: { id: string } }>("/api/features/:id", async (req, reply) => {
    const features = await listFeatures(root);
    const feature = features.find((f) => f.id === req.params.id);
    if (!feature) {
      reply.code(404);
      return { error: "feature not found" };
    }
    const docs = await listDocuments({ featureId: feature.id }, root);
    const tasks = await listTasks(feature.id, root);
    return {
      ...feature,
      documents: docs.map((d) => ({ ...d.frontmatter, filePath: d.filePath })),
      tasks,
    };
  });

  app.get<{ Params: { id: string } }>("/api/documents/:id", async (req, reply) => {
    try {
      const doc = await readDocumentById(req.params.id, root);
      return { ...doc.frontmatter, body: doc.body, filePath: doc.filePath };
    } catch (err) {
      reply.code(404);
      return { error: (err as Error).message };
    }
  });

  app.put<{
    Params: { id: string };
    Body: { body?: string; title?: string; baseVersion?: number };
  }>("/api/documents/:id", async (req, reply) => {
    try {
      const updated = await writeDocument(
        {
          id: req.params.id,
          body: req.body?.body,
          title: req.body?.title,
          baseVersion: req.body?.baseVersion,
          generatedBy: "human",
        },
        root
      );
      return { ...updated.frontmatter, body: updated.body, filePath: updated.filePath };
    } catch (err) {
      const message = (err as Error).message;
      if (message.startsWith("version conflict")) {
        reply.code(409);
        return { error: message };
      }
      if (message.startsWith("document not found")) {
        reply.code(404);
        return { error: message };
      }
      reply.code(400);
      return { error: message };
    }
  });

  app.post<{
    Params: { id: string };
    Body: { status: "draft" | "approved" };
  }>("/api/documents/:id/status", async (req, reply) => {
    const next = req.body?.status;
    if (next !== "draft" && next !== "approved") {
      reply.code(400);
      return { error: `status must be 'draft' or 'approved' (got ${JSON.stringify(next)})` };
    }
    try {
      const updated = await setStatus(req.params.id, next, root);
      return { ...updated.frontmatter, body: updated.body, filePath: updated.filePath };
    } catch (err) {
      reply.code(404);
      return { error: (err as Error).message };
    }
  });

  app.get<{
    Params: { id: string };
    Querystring: { stage?: string; phase?: string };
  }>("/api/features/:id/gate", async (req, reply) => {
    const stage = req.query.stage as
      | "prd"
      | "architecture"
      | "plan"
      | "walkthrough"
      | undefined;
    if (!stage) {
      reply.code(400);
      return { error: "missing query param: stage" };
    }
    return checkGate(req.params.id, stage, root, { phase: req.query.phase });
  });

  app.get("/api/stale", async () => {
    const docs = await listStale(root);
    return docs.map((d) => ({ ...d.frontmatter, filePath: d.filePath }));
  });

  app.get<{ Querystring: { featureId?: string } }>("/api/tasks", async (req) => {
    if (req.query.featureId) return listTasks(req.query.featureId, root);
    const features = await listFeatures(root);
    const out: unknown[] = [];
    for (const f of features) out.push(...(await listTasks(f.id, root)));
    return out;
  });

  app.get<{ Params: { id: string } }>("/api/features/:id/tasks", async (req) =>
    listTasks(req.params.id, root)
  );

  // Evidence (read-only): the reviewer's UI check runs per phase, and their PNGs.
  app.get<{ Params: { id: string } }>("/api/features/:id/evidence", async (req, reply) => {
    const features = await listFeatures(root);
    if (!features.some((f) => f.id === req.params.id)) {
      reply.code(404);
      return { error: "feature not found" };
    }
    return getUiEvidence(req.params.id, undefined, root);
  });

  // Each phase's parsed UI check (null when the plan has none), so the board can
  // tell "no UI check" from "no runs yet" and size the empty state.
  app.get<{ Params: { id: string } }>("/api/features/:id/ui-checks", async (req, reply) => {
    const features = await listFeatures(root);
    if (!features.some((f) => f.id === req.params.id)) {
      reply.code(404);
      return { error: "feature not found" };
    }
    const phases = await listPhases(req.params.id, root);
    return Promise.all(
      phases.map(async (p) => ({
        phase: p.name,
        uiCheck: (await getSpecSlice(req.params.id, p.name, root))?.uiCheck ?? null,
      }))
    );
  });

  app.get<{ Params: { id: string; phase: string; run: string; file: string } }>(
    "/api/features/:id/evidence/:phase/:run/:file",
    async (req, reply) => {
      const { id, phase, run, file } = req.params;
      const full = await resolveEvidenceFile(id, phase, run, file, root);
      if (!full) {
        reply.code(404);
        return { error: "evidence file not found" };
      }
      reply.type("image/png");
      return readFile(full);
    }
  );

  // Polish record (read-only): suggestion rounds and the backlog. Thumbnails use
  // the evidence PNG route above.
  app.get<{ Params: { id: string } }>("/api/features/:id/polish", async (req, reply) => {
    const features = await listFeatures(root);
    if (!features.some((f) => f.id === req.params.id)) {
      reply.code(404);
      return { error: "feature not found" };
    }
    return readPolish(req.params.id, root);
  });

  app.post<{
    Params: { id: string };
    Body: {
      title: string;
      stageRef?: string;
      phase?: string;
      complexity?: TaskComplexity | null;
      dependsOn?: string[];
    };
  }>("/api/features/:id/tasks", async (req, reply) => {
    if (!req.body?.title || typeof req.body.title !== "string") {
      reply.code(400);
      return { error: "title is required" };
    }
    try {
      const t = await createTask(
        {
          featureId: req.params.id,
          title: req.body.title,
          stageRef: req.body.stageRef,
          phase: req.body.phase,
          complexity: req.body.complexity,
          dependsOn: req.body.dependsOn,
        },
        root
      );
      return t;
    } catch (err) {
      reply.code(400);
      return { error: (err as Error).message };
    }
  });

  // Research studies — same core calls (and so the same events) as the MCP tools.
  app.get<{ Querystring: { studyId?: string } }>("/api/studies", async (req, reply) => {
    try {
      return await listStudySummaries(req.query.studyId, root);
    } catch (err) {
      return researchError(reply, err);
    }
  });

  app.post<{ Body: { title?: string; idea?: string } }>("/api/studies", async (req, reply) => {
    const { title, idea } = req.body ?? {};
    if (!title || !idea) {
      reply.code(400);
      return { error: "title and idea are required" };
    }
    try {
      return await createStudy({ title, idea }, root);
    } catch (err) {
      return researchError(reply, err);
    }
  });

  app.get<{ Params: { id: string } }>("/api/research/:id", async (req, reply) => {
    try {
      const doc = await readResearchDocById(req.params.id, root);
      return { ...doc.frontmatter, body: doc.body, filePath: doc.filePath };
    } catch (err) {
      return researchError(reply, err);
    }
  });

  app.put<{
    Params: { id: string };
    Body: { body?: string; title?: string; baseVersion?: number };
  }>("/api/research/:id", async (req, reply) => {
    try {
      const updated = await writeResearchDoc(
        {
          id: req.params.id,
          body: req.body?.body,
          title: req.body?.title,
          baseVersion: req.body?.baseVersion,
          generatedBy: "human",
        },
        root
      );
      return { ...updated.frontmatter, body: updated.body, filePath: updated.filePath };
    } catch (err) {
      return researchError(reply, err);
    }
  });

  app.post<{ Params: { id: string }; Body: { itemIds?: string[] } }>(
    "/api/studies/:id/handoff",
    async (req, reply) => {
      const itemIds = req.body?.itemIds;
      if (!Array.isArray(itemIds) || itemIds.length === 0) {
        reply.code(400);
        return { error: "itemIds must be a non-empty array" };
      }
      try {
        return await handoffStudyItems({ studyId: req.params.id, itemIds }, root);
      } catch (err) {
        return researchError(reply, err);
      }
    }
  );

  // Growth mode — same core calls (and so the same events) as the MCP tools. There is no
  // route that confirms, publishes or records a result: the board only edits and approves.
  app.get<{ Querystring: { productId?: string } }>("/api/products", async (req, reply) => {
    try {
      return await growthOverview(req.query.productId, root);
    } catch (err) {
      return growthError(reply, err);
    }
  });

  app.get<{ Params: { id: string } }>("/api/growth/plays/:id", async (req, reply) => {
    try {
      return playPayload(await readPlayById(req.params.id, root), root);
    } catch (err) {
      return growthError(reply, err);
    }
  });

  app.put<{
    Params: { id: string };
    Body: { body?: string; title?: string; hook?: string; channel?: string; baseVersion?: number };
  }>("/api/growth/plays/:id", async (req, reply) => {
    const b = req.body ?? {};
    try {
      const updated = await writePlay(
        {
          id: req.params.id,
          body: b.body,
          title: b.title,
          hook: b.hook,
          channel: b.channel,
          baseVersion: b.baseVersion,
          generatedBy: "human",
        },
        root
      );
      return playPayload(updated, root);
    } catch (err) {
      return growthError(reply, err);
    }
  });

  app.post<{ Params: { id: string }; Body: { status?: string } }>(
    "/api/growth/plays/:id/status",
    async (req, reply) => {
      const status = req.body?.status;
      if (status !== "approved" && status !== "drafted") {
        reply.code(400);
        return { error: `status must be "approved" or "drafted", got ${JSON.stringify(status ?? null)}` };
      }
      try {
        return playPayload(await setPlayApproval(req.params.id, status === "approved", root), root);
      } catch (err) {
        return growthError(reply, err);
      }
    }
  );

  app.get<{ Params: { id: string } }>("/api/growth/docs/:id", async (req, reply) => {
    try {
      return growthDocPayload(await readGrowthDocById(req.params.id, root));
    } catch (err) {
      return growthError(reply, err);
    }
  });

  app.put<{ Params: { id: string }; Body: { body?: string; title?: string; baseVersion?: number } }>(
    "/api/growth/docs/:id",
    async (req, reply) => {
      const b = req.body ?? {};
      try {
        const updated = await writeGrowthDoc(
          { id: req.params.id, body: b.body, title: b.title, baseVersion: b.baseVersion, generatedBy: "human" },
          root
        );
        return growthDocPayload(updated);
      } catch (err) {
        return growthError(reply, err);
      }
    }
  );

  // Ship-to-content: pick a product for a feature (a shipped one gets its three ideas), or
  // null for none; either resolves a pending ship.
  app.post<{ Params: { id: string }; Body: { productId?: string | null } }>(
    "/api/features/:id/product",
    async (req, reply) => {
      const productId = req.body?.productId;
      if (productId !== null && typeof productId !== "string") {
        reply.code(400);
        return { error: `productId must be a product id or null, got ${JSON.stringify(productId ?? "absent")}` };
      }
      try {
        const { created } = await setFeatureProduct(req.params.id, productId, root);
        return { featureId: req.params.id, productId, created: await Promise.all(created.map((p) => playPayload(p, root))) };
      } catch (err) {
        return growthError(reply, err);
      }
    }
  );

  // Tracking gaps: one draft feature per picked gap, idempotent per product and gap.
  app.post<{ Params: { id: string }; Body: { gapIds?: string[] } }>(
    "/api/products/:id/gaps/handoff",
    async (req, reply) => {
      const gapIds = req.body?.gapIds;
      if (!Array.isArray(gapIds) || gapIds.length === 0 || !gapIds.every((g) => typeof g === "string")) {
        reply.code(400);
        return { error: "gapIds must be a non-empty array of gap ids" };
      }
      try {
        return await handoffGrowthGaps({ productId: req.params.id, gapIds }, root);
      } catch (err) {
        return growthError(reply, err);
      }
    }
  );

  app.post<{ Body: { mode?: "init" | "refresh" } }>(
    "/api/design/sync",
    async (req) => {
      const mode = req.body?.mode === "init" ? "init" : "refresh";
      return syncDesignMd(root, { mode });
    }
  );

  app.patch<{
    Params: { featureId: string; taskId: string };
    Body: {
      status?: TaskStatus;
      title?: string;
      phase?: string;
      complexity?: TaskComplexity | null;
      artifacts?: { commits?: string[]; files?: string[]; pr?: string | null };
    };
  }>("/api/features/:featureId/tasks/:taskId", async (req, reply) => {
    try {
      const updated = await updateTask(
        {
          id: req.params.taskId,
          featureId: req.params.featureId,
          status: req.body?.status,
          title: req.body?.title,
          phase: req.body?.phase,
          complexity: req.body?.complexity,
          artifacts: req.body?.artifacts,
        },
        root
      );
      return updated;
    } catch (err) {
      const message = (err as Error).message;
      if (message.startsWith("task not found") || message.startsWith("feature not found")) {
        reply.code(404);
        return { error: message };
      }
      reply.code(400);
      return { error: message };
    }
  });

  // Static UI (optional — only if it has been built)
  if (existsSync(UI_DIST)) {
    await app.register(fastifyStatic, { root: UI_DIST, prefix: "/", index: ["index.html"] });
  } else {
    app.get("/", async (_req, reply) => {
      reply.type("text/html");
      return `<!doctype html><html><body style="font-family:system-ui;padding:2rem;max-width:40rem;margin:auto">
<h1>SpecManager board</h1>
<p>The UI bundle hasn't been built yet. From the plugin source dir:</p>
<pre>cd plugins/specmanager/ui &amp;&amp; npm install &amp;&amp; npm run build</pre>
<p>REST endpoints are live now:</p>
<ul>
  <li><a href="/api/board">/api/board</a></li>
  <li><a href="/api/features">/api/features</a></li>
  <li><a href="/api/stale">/api/stale</a></li>
</ul>
</body></html>`;
    });
  }

  // Listen ----------------------------------------------------------------
  // Reap a stale predecessor (e.g. a kill -9'd board) so a fresh boot can
  // reclaim the port. Falls forward through preferred+1..+20, then ephemeral.
  await reapStalePid(port, root);
  let boundPort: number;
  try {
    boundPort = await bindWithFallback(app, "127.0.0.1", port, 20);
  } catch (err) {
    // Name the PID still holding the port, if the pid file records one, so the
    // failure is diagnosable. Fall through to the unchanged `return null`.
    let holder = "";
    try {
      const recorded = readFileSync(pidFilePath(root), "utf8").trim();
      if (recorded) holder = ` (board.pid still holds PID ${recorded})`;
    } catch {
      // no readable pid file — nothing extra to report
    }
    // eslint-disable-next-line no-console
    console.error(`specmanager: board server failed to bind 127.0.0.1:${port}: ${(err as Error).message}${holder}`);
    return null;
  }

  // Record this process as the live owner of the port. Written only after a
  // successful bind, so board.pid never names a non-owner.
  await writePidFile(root);

  // WS --------------------------------------------------------------------
  const wss = new WebSocketServer({
    server: app.server,
    path: "/ws",
    verifyClient: (info, done) => done(isLoopbackHost(info.req.headers.host), 403),
  });
  const clients = new Set<WebSocket>();
  wss.on("connection", (ws) => {
    clients.add(ws);
    ws.on("close", () => clients.delete(ws));
  });

  // Every core event reaches clients, the growth ones (product.created, growth.updated,
  // play.created, play.updated) included; the UI mirrors them in its WsEvent.
  const broadcast = (event: SpecEvent): void => {
    const payload = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState === ws.OPEN) ws.send(payload);
    }
  };
  const unsubscribe = events.on(broadcast);

  // File watcher -> file.changed core event (debounced) -------------------
  // The whole specs tree, so growth/ (profiles, scorecards, plays edited by hand) is covered,
  // including a growth/ folder created after the board started.
  const watchTarget = specsDir(root);
  const pendingChanges = new Set<string>();
  let flushTimer: NodeJS.Timeout | null = null;
  const flush = (): void => {
    flushTimer = null;
    for (const p of pendingChanges) events.emit({ type: "file.changed", filePath: p });
    pendingChanges.clear();
  };
  const schedule = (p: string): void => {
    pendingChanges.add(p);
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 120);
  };
  const watcher = chokidar.watch(watchTarget, {
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 80, pollInterval: 30 },
  });
  watcher.on("add", schedule).on("change", schedule).on("unlink", schedule);

  const url = `http://127.0.0.1:${boundPort}`;
  return {
    url,
    port: boundPort,
    stop: async () => {
      unsubscribe();
      if (flushTimer) clearTimeout(flushTimer);
      wss.close();
      await watcher.close();
      await app.close();
      // Last: a clean teardown leaves no stale board.pid behind.
      await removePidFile(root);
    },
  };
}
