// Mirror of the server's manifest shape (see core/manifest.ts).
// Kept lean so the UI can read /api/board without pulling server types.

export type Stage = "prd" | "architecture" | "design" | "plan" | "walkthrough";
export const STAGES: Stage[] = ["prd", "architecture", "design", "plan", "walkthrough"];
export const COLUMNS = [...STAGES, "build" as const] as const;
export type Column = (typeof COLUMNS)[number];

export type DocStatus = "draft" | "approved";

export interface DocCard {
  id: string;
  stage: Stage;
  status: DocStatus;
  stale: boolean;
  version: number;
  title: string;
  phase?: string;
  // "interview" = pre-PRD interview artifact in the prd stage; rendered as a
  // chip beneath the PRD card, never as the column's primary card.
  kind?: "interview";
}

export interface DocFull {
  id: string;
  featureId: string;
  stage: Stage;
  status: DocStatus;
  stale: boolean;
  kind?: "interview";
  title: string;
  body: string;
  version: number;
  dependsOn: string[];
  basedOn: Record<string, number>;
  generatedBy: "agent" | "human";
  createdAt: string;
  updatedAt: string;
  filePath: string;
}

export interface GateResult {
  ok: boolean;
  reason?: string;
}

export type TaskStatus = "todo" | "in_progress" | "done" | "blocked";

export interface TaskArtifacts {
  commits: string[];
  files: string[];
  pr: string | null;
}

export interface Task {
  id: string;
  featureId: string;
  title: string;
  status: TaskStatus;
  stageRef?: string;
  phase?: string;
  complexity?: 1 | 2 | 3 | 5 | 8 | 13 | null;
  dependsOn: string[];
  artifacts: TaskArtifacts;
  createdAt: string;
  updatedAt: string;
}

export interface TaskCounts {
  todo: number;
  in_progress: number;
  done: number;
  blocked: number;
  total: number;
}

export type PhaseStatus = "empty" | "todo" | "in_progress" | "done" | "blocked";

export interface PhaseRollup {
  name: string;
  order: number;
  taskCount: number;
  doneCount: number;
  inProgressCount: number;
  blockedCount: number;
  status: PhaseStatus;
  walkthroughId: string | null;
  walkthroughStatus: DocStatus | null;
  walkthroughStale: boolean | null;
}

// Provenance of a feature handed off from a study's strategy build list.
export interface StudyOrigin {
  studyId: string;
  strategyId: string;
  strategyVersion: number;
  rank: number;
  itemId: string;
  item: string;
}

// Provenance of a feature handed off from a growth product's tracking gap (a check id).
export interface GrowthOrigin {
  productId: string;
  gapId: string;
  item: string;
  profileVersion: number;
}

// Mirror of core FeatureOrigin; narrow with `"studyId" in origin`.
export type FeatureOrigin = StudyOrigin | GrowthOrigin;

export interface FeatureRow {
  id: string;
  slug: string;
  title: string;
  currentStage: Stage;
  origin?: FeatureOrigin;
  documents: DocCard[];
  tasks: TaskCounts;
  phases: PhaseRollup[];
}

export interface Board {
  generatedAt: string;
  projectName: string;
  pluginVersion: string;
  features: FeatureRow[];
}

// Mirror of core/research.ts `StudySummary` (GET /api/studies).
export type ResearchKind = "brief" | "market" | "doc" | "user-research" | "marketing" | "case" | "strategy";
export type ResearchStep =
  | "market"
  | "docs"
  | "user-research"
  | "marketing"
  | "case"
  | "findings"
  | "strategy"
  | "handoff";
export type StepState = "done" | "next" | "flag" | "open" | "locked";

export interface StepStatus {
  step: ResearchStep;
  state: StepState;
  reason?: string;
}

export interface BuildItem {
  rank: number;
  itemId: string;
  title: string;
  rationale: string;
}

export interface Study {
  id: string;
  slug: string;
  title: string;
  idea: string;
  createdAt: string;
}

export interface StudyDocCard {
  id: string;
  kind: ResearchKind;
  docType?: string;
  title: string;
  version: number;
  filePath: string;
  outdated: string[];
}

export interface StudySummary extends Study {
  docs: StudyDocCard[];
  newNotes: string[];
  nextStep: ResearchStep | null;
  steps: StepStatus[];
  buildList: BuildItem[];
  handedOff: string[];
  handoffs: Handoff[];
}

/** One handed-off build item and the Builder feature it became. */
export interface Handoff {
  itemId: string;
  featureId: string;
  slug: string;
}

// GET/PUT /api/research/:id — frontmatter plus body; no status or stale.
export interface ResearchDocFull {
  id: string;
  studyId: string;
  kind: ResearchKind;
  docType?: string;
  title: string;
  body: string;
  version: number;
  dependsOn: string[];
  basedOn: Record<string, number>;
  generatedBy: "agent" | "human";
  findings?: string[];
  createdAt: string;
  updatedAt: string;
  filePath: string;
}

export interface HandoffResult {
  created: { id: string; slug: string; title: string; currentStage: Stage; origin?: FeatureOrigin; createdAt: string }[];
  skipped: { itemId: string; featureId: string }[];
}

// Mirror of core/types.ts UI check + evidence shapes (GET /api/features/:id/evidence, /ui-checks).
export interface UiCheckState {
  id: string;
  label: string;
  mockupScreen: number | null;
  reach: string | null;
}

export interface UiCheckCell {
  state: string;
  theme: string;
  width: string;
}

export interface UiCheck {
  platform: string;
  launch: string;
  matrix: {
    states: UiCheckState[];
    themes: string[];
    widths: string[];
    narrowed: string | null;
  } | null;
  cells: UiCheckCell[];
}

export interface PhaseUiCheck {
  phase: string;
  uiCheck: UiCheck | null;
}

export type UiSeverity = "high" | "medium" | "low";

export interface UiIssue {
  severity: UiSeverity;
  kind: "mismatch" | "spec-conflict" | "taste";
  text: string;
}

export interface UiEvidenceCell extends UiCheckCell {
  screenshot: string | null;
  mockupScreen: number | null;
  reached: { how: "real" | "simulated"; detail: string } | null;
  uncaptured: string | null;
  issues: UiIssue[];
}

export type UiVerdict = "pass" | "fail" | "needs_human";

export interface UiEvidenceManifest {
  featureId: string;
  phase: string;
  run: string;
  createdAt: string;
  verdict: UiVerdict;
  platform: string;
  tools: string;
  mockups: { screen: number; title: string; image: string | null }[];
  cells: UiEvidenceCell[];
}

export interface EvidenceRun {
  run: string;
  manifest: UiEvidenceManifest;
}

export interface PhaseEvidence {
  phase: string;
  runs: EvidenceRun[];
}

/** Mirrors the server's polish schemas (`core/types.ts`, `polish.json`). */
export interface PolishSuggestion {
  id: string;
  rank: number;
  reason: string;
  /** PNG names from the round's run evidence folder. */
  screenshots: string[];
}

export interface PolishRound {
  phase: string;
  run: string;
  createdAt: string;
  suggestions: PolishSuggestion[];
  /** Picked suggestion ids; null while waiting for the owner's pick. */
  picked: string[] | null;
  decidedAt: string | null;
  polishPhase: string | null;
}

export interface BacklogItem extends PolishSuggestion {
  phase: string;
  run: string;
  createdAt: string;
}

export interface PolishFile {
  rounds: PolishRound[];
  backlog: BacklogItem[];
}

// Mirror of core/growth.ts and core/plays.ts (GET /api/products, /api/growth/plays/:id).
export type ChannelState = "missing" | "present" | "connected" | "active";
export type PlayStatus = "idea" | "drafted" | "approved" | "published" | "measured";
export const PLAY_STATUSES: PlayStatus[] = ["idea", "drafted", "approved", "published", "measured"];

export interface ChannelMetric {
  label: string;
  value: number;
  asOf: string;
  source: string;
}

export interface ChannelSummary {
  id: string;
  label?: string;
  url: string | null;
  connector: { name: string; read: boolean; post: boolean } | null;
  lastPostAt: string | null;
  lastPostSource: "connector" | "public" | null;
  metric: ChannelMetric | null;
  state: ChannelState;
  recommended: boolean;
}

export type PlayOrigin =
  | { kind: "ship"; featureId: string; walkthroughId: string; template: string }
  | { kind: "fanout"; parentId: string }
  | { kind: "launch"; venue: string }
  | { kind: "notes"; docId: string };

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
  /** The channel's usual result on the same metric; null when fewer than two earlier results exist. */
  usual: number | null;
}

export interface PlayStamp {
  at: string;
  version: number;
  bodyHash: string;
}

/** One play read in full: frontmatter, the body exactly as stored, and whether it is plain text. */
export interface PlayFull {
  id: string;
  productId: string;
  title: string;
  channel: string;
  hook: string;
  format?: string;
  status: PlayStatus;
  version: number;
  generatedBy: "agent" | "human";
  origin?: PlayOrigin;
  scheduledFor?: string;
  approval?: PlayStamp;
  confirmation?: PlayStamp;
  publication?: { at: string; via: "connector" | "manual"; url: string; connector?: string };
  result?: { at: string; metrics: Record<string, number>; source: string; worked: boolean; note?: string };
  createdAt: string;
  updatedAt: string;
  body: string;
  plainText: boolean;
  usual: number | null;
  filePath: string;
}

export type GrowthDocKind = "research" | "competitors" | "ai-visibility" | "digest" | "voice";

/** A product's note, digest or voice file as the notes list shows it. */
export interface GrowthDocSummary {
  id: string;
  kind: GrowthDocKind;
  title: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** One growth doc read in full (GET /api/growth/docs/:id). */
export interface GrowthDocFull extends GrowthDocSummary {
  productId: string;
  generatedBy: "agent" | "human";
  body: string;
  filePath: string;
}

/** The `/specmanager-growth` steps the server can name as next. */
export type GrowthStep = "init" | "publish" | "measure" | "draft" | "research" | "plays";

export type GrowthArea = "analytics" | "seo" | "channels" | "connected" | "positioning";

/** A profile check with result "gap", and the draft feature it became once handed off. */
export interface GapSummary {
  id: string;
  area: GrowthArea;
  label: string;
  evidence: string;
  featureId: string | null;
  slug: string | null;
}

/** POST /api/products/:id/gaps/handoff: the draft features created, and the gaps already handed off. */
export interface GapHandoffResult {
  created: { id: string; slug: string; title: string }[];
  skipped: { gapId: string; featureId: string }[];
}

/** A data source's computed state (core/growth.ts dataSourceStates). */
export type DataSourceState = "connected" | "connected-no-access" | "missing" | "not-needed" | "unknown";

/** One data source of a product, in DATA_SOURCES table order; `where` is the audit's hint, else the pointer. */
export interface DataSourceSummary {
  id: string;
  label: string;
  surface: string;
  tool: string | null;
  state: DataSourceState;
  where: string;
  evidence: string;
}

export interface ProductSummary {
  id: string;
  slug: string;
  title: string;
  code: string;
  site: string;
  repos: { name: string; sourcePath: string }[];
  audience: string;
  pitch: string;
  recommendations: { channel: string; reason: string }[];
  competitors: { name: string; url: string }[];
  version: number;
  createdAt: string;
  auditedAt: string | null;
  channels: ChannelSummary[];
  plays: PlaySummary[];
  docs: GrowthDocSummary[];
  gaps: GapSummary[];
  /** Empty when the product was audited before data sources existed. */
  dataSources: DataSourceSummary[];
  steps: GrowthStep[];
  nextStep: GrowthStep | null;
  waiting: { toApprove: number; toPublish: number; toMeasure: number; unrecorded: number };
}

/** A shipped feature no product matched, waiting for the owner's pick (`growth/pending.json`). */
export interface PendingShip {
  featureId: string;
  walkthroughId: string;
  at: string;
  title: string;
}

export interface GrowthOverview {
  products: ProductSummary[];
  pendingShips: PendingShip[];
}

export type WsEvent =
  | { type: "feature.created"; featureId: string }
  | { type: "feature.updated"; featureId: string }
  | { type: "study.created"; studyId: string }
  | { type: "research.created"; documentId: string; studyId: string }
  | { type: "research.updated"; documentId: string; studyId: string; version: number }
  | { type: "product.created"; productId: string }
  | { type: "growth.updated"; productId: string }
  | { type: "play.created"; playId: string; productId: string }
  | { type: "play.updated"; playId: string; productId: string; version: number }
  | { type: "document.created"; documentId: string; featureId: string }
  | { type: "document.updated"; documentId: string; featureId: string; version: number }
  | { type: "status.changed"; documentId: string; from: string; to: string }
  | { type: "stale.flagged"; documentId: string; cause: string }
  | { type: "stale.cleared"; documentId: string }
  | { type: "task.updated"; taskId: string; featureId: string }
  | { type: "file.changed"; filePath: string }
  | { type: "feature.shipped"; featureId: string }
  | { type: "design.synced"; path: string; mode: "init" | "refresh" };
