import {
  Board,
  DocFull,
  DocStatus,
  GapHandoffResult,
  GateResult,
  GrowthDocFull,
  GrowthOverview,
  HandoffResult,
  PhaseEvidence,
  PhaseUiCheck,
  PlayFull,
  PolishFile,
  ResearchDocFull,
  Stage,
  Study,
  StudySummary,
  Task,
  TaskStatus,
  WsEvent,
} from "./types";

export async function fetchBoard(): Promise<Board> {
  const res = await fetch("/api/board");
  if (!res.ok) throw new Error(`/api/board → ${res.status}`);
  return (await res.json()) as Board;
}

export async function fetchDoc(id: string): Promise<DocFull> {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`/api/documents/${id} → ${res.status}`);
  return (await res.json()) as DocFull;
}

export interface PutDocOk { ok: true; doc: DocFull; }
export interface PutDocConflict { ok: false; status: number; error: string; }

export async function putDoc(
  id: string,
  body: string,
  baseVersion: number,
  title?: string
): Promise<PutDocOk | PutDocConflict> {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, baseVersion, title }),
  });
  if (res.ok) return { ok: true, doc: (await res.json()) as DocFull };
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: false, status: res.status, error: data.error ?? `HTTP ${res.status}` };
}

export async function postDocStatus(id: string, status: DocStatus): Promise<DocFull> {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}/status`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as DocFull;
}

export async function fetchTasks(featureId: string): Promise<Task[]> {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/tasks`);
  if (!res.ok) throw new Error(`/api/features/${featureId}/tasks → ${res.status}`);
  return (await res.json()) as Task[];
}

export async function createTaskApi(
  featureId: string,
  title: string
): Promise<Task> {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(`create task → ${res.status}`);
  return (await res.json()) as Task;
}

export async function patchTask(
  featureId: string,
  taskId: string,
  patch: {
    status?: TaskStatus;
    title?: string;
    artifacts?: { commits?: string[]; files?: string[]; pr?: string | null };
  }
): Promise<Task> {
  const res = await fetch(
    `/api/features/${encodeURIComponent(featureId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) throw new Error(`patch task → ${res.status}`);
  return (await res.json()) as Task;
}

/** Evidence runs per phase (only phases with runs), oldest run first. */
export async function fetchEvidence(featureId: string): Promise<PhaseEvidence[]> {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/evidence`);
  if (!res.ok) throw new Error(`/api/features/${featureId}/evidence → ${res.status}`);
  return (await res.json()) as PhaseEvidence[];
}

/** Every phase's parsed UI check; `uiCheck` is null when the plan has none. */
export async function fetchUiChecks(featureId: string): Promise<PhaseUiCheck[]> {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/ui-checks`);
  if (!res.ok) throw new Error(`/api/features/${featureId}/ui-checks → ${res.status}`);
  return (await res.json()) as PhaseUiCheck[];
}

/** The feature's polish record: suggestion rounds and the backlog. */
export async function fetchPolish(featureId: string): Promise<PolishFile> {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/polish`);
  if (!res.ok) throw new Error(`/api/features/${featureId}/polish → ${res.status}`);
  return (await res.json()) as PolishFile;
}

/** URL of one evidence PNG (a capture or a mockup) in a run folder. */
export function evidenceImageUrl(featureId: string, phase: string, run: string, file: string): string {
  const e = encodeURIComponent;
  return `/api/features/${e(featureId)}/evidence/${e(phase)}/${e(run)}/${e(file)}`;
}

export async function fetchGate(featureId: string, stage: Stage): Promise<GateResult> {
  const res = await fetch(
    `/api/features/${encodeURIComponent(featureId)}/gate?stage=${stage}`
  );
  if (!res.ok) throw new Error(`gate check → ${res.status}`);
  return (await res.json()) as GateResult;
}

async function errorOf(res: Response): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return data.error ?? `HTTP ${res.status}`;
}

export async function fetchStudies(studyId?: string): Promise<StudySummary[]> {
  const qs = studyId ? `?studyId=${encodeURIComponent(studyId)}` : "";
  const res = await fetch(`/api/studies${qs}`);
  if (!res.ok) throw new Error(`/api/studies → ${res.status}`);
  return (await res.json()) as StudySummary[];
}

export async function createStudyApi(title: string, idea: string): Promise<Study> {
  const res = await fetch("/api/studies", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title, idea }),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as Study;
}

export async function fetchResearchDoc(id: string): Promise<ResearchDocFull> {
  const res = await fetch(`/api/research/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`/api/research/${id} → ${res.status}`);
  return (await res.json()) as ResearchDocFull;
}

export interface PutResearchOk { ok: true; doc: ResearchDocFull; }

export async function putResearchDoc(
  id: string,
  body: string,
  baseVersion: number,
  title?: string
): Promise<PutResearchOk | PutDocConflict> {
  const res = await fetch(`/api/research/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, baseVersion, title }),
  });
  if (res.ok) return { ok: true, doc: (await res.json()) as ResearchDocFull };
  return { ok: false, status: res.status, error: await errorOf(res) };
}

export async function postHandoff(studyId: string, itemIds: string[]): Promise<HandoffResult> {
  const res = await fetch(`/api/studies/${encodeURIComponent(studyId)}/handoff`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ itemIds }),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as HandoffResult;
}

/** Every product (or one, by id) with channels and plays. */
export async function fetchProducts(productId?: string): Promise<GrowthOverview> {
  const qs = productId ? `?productId=${encodeURIComponent(productId)}` : "";
  const res = await fetch(`/api/products${qs}`);
  if (!res.ok) throw new Error(`/api/products → ${res.status}`);
  return (await res.json()) as GrowthOverview;
}

export async function fetchPlay(id: string): Promise<PlayFull> {
  const res = await fetch(`/api/growth/plays/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`/api/growth/plays/${id} → ${res.status}`);
  return (await res.json()) as PlayFull;
}

export interface PlayEdit {
  body?: string;
  title?: string;
  hook?: string;
  channel?: string;
}

export interface PutPlayOk { ok: true; play: PlayFull; }

/** Save a play; a 409 means the file moved past `baseVersion`. */
export async function putPlay(id: string, edit: PlayEdit, baseVersion: number): Promise<PutPlayOk | PutDocConflict> {
  const res = await fetch(`/api/growth/plays/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...edit, baseVersion }),
  });
  if (res.ok) return { ok: true, play: (await res.json()) as PlayFull };
  return { ok: false, status: res.status, error: await errorOf(res) };
}

/** Approve a play, or send it back to draft; the board can do nothing else. */
export async function postPlayStatus(id: string, status: "approved" | "drafted"): Promise<PlayFull> {
  const res = await fetch(`/api/growth/plays/${encodeURIComponent(id)}/status`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as PlayFull;
}

export async function fetchGrowthDoc(id: string): Promise<GrowthDocFull> {
  const res = await fetch(`/api/growth/docs/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`/api/growth/docs/${id} → ${res.status}`);
  return (await res.json()) as GrowthDocFull;
}

export interface PutGrowthDocOk { ok: true; doc: GrowthDocFull; }

/** Save a growth doc's body; a 409 means the file moved past `baseVersion`. */
export async function putGrowthDoc(id: string, body: string, baseVersion: number): Promise<PutGrowthDocOk | PutDocConflict> {
  const res = await fetch(`/api/growth/docs/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, baseVersion }),
  });
  if (res.ok) return { ok: true, doc: (await res.json()) as GrowthDocFull };
  return { ok: false, status: res.status, error: await errorOf(res) };
}

export interface FeatureProductResult {
  featureId: string;
  productId: string | null;
  created: PlayFull[];
}

/** Pick a product for a shipped feature (its three ideas are created), or null for none. */
export async function setFeatureProduct(featureId: string, productId: string | null): Promise<FeatureProductResult> {
  const res = await fetch(`/api/features/${encodeURIComponent(featureId)}/product`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ productId }),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as FeatureProductResult;
}

/** Hand off a product's tracking gaps: one draft feature per gap not handed off yet. */
export async function postGapHandoff(productId: string, gapIds: string[]): Promise<GapHandoffResult> {
  const res = await fetch(`/api/products/${encodeURIComponent(productId)}/gaps/handoff`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ gapIds }),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as GapHandoffResult;
}

export function openWebSocket(onEvent: (event: WsEvent) => void): () => void {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.addEventListener("message", (msg) => {
    try {
      onEvent(JSON.parse(msg.data) as WsEvent);
    } catch {
      // ignore malformed payloads
    }
  });
  return () => ws.close();
}
