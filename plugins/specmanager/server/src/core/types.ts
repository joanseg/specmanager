import { z } from "zod";

export const STAGE = z.enum(["prd", "architecture", "design", "plan", "walkthrough"]);
export type Stage = z.infer<typeof STAGE>;

export const DOC_STATUS = z.enum(["draft", "approved"]);
export type DocStatus = z.infer<typeof DOC_STATUS>;

// `blocked`: at the Stop-gate iteration cap, only the one failing task of the
// stopping builder's dispatch is set `blocked` (R4); every other task keeps its
// status. Remediation: rebuild — `set_active_build` resets the retry budget and
// the builder re-marks the task in_progress.
export const TASK_STATUS = z.enum(["todo", "in_progress", "done", "blocked"]);
export type TaskStatus = z.infer<typeof TASK_STATUS>;

// Fibonacci scale. Anything ≥5 must be split before persisting — the planner
// agent self-checks, and create_task / update_task reject as a backstop.
export const TASK_COMPLEXITY = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(5),
  z.literal(8),
  z.literal(13),
]);
export type TaskComplexity = z.infer<typeof TASK_COMPLEXITY>;

export const MAX_TASK_COMPLEXITY = 3 as const;
export const DEFAULT_PHASE = "default" as const;

export const GENERATED_BY = z.enum(["agent", "human"]);
export type GeneratedBy = z.infer<typeof GENERATED_BY>;

// Discriminates non-lifecycle artifacts that live inside a stage folder.
// "interview" = the optional pre-PRD interview stored in the prd stage;
// excluded from gating, stage labels, and the board's primary stage card.
export const DOC_KIND = z.enum(["interview"]);
export type DocKind = z.infer<typeof DOC_KIND>;

// Provenance of a feature handed off from a research study's strategy build list.
// Lives on feature.json, never in dependsOn, so research stays out of staleness.
export const StudyOriginSchema = z.object({
  studyId: z.string(),
  strategyId: z.string(),
  strategyVersion: z.number().int().nonnegative(),
  rank: z.number().int().positive(),
  itemId: z.string(),
  item: z.string(),
});
export type StudyOrigin = z.infer<typeof StudyOriginSchema>;

// Provenance of a feature handed off from a growth product's tracking gap (a profile check
// with result "gap", keyed by its check id).
export const GrowthOriginSchema = z.object({
  productId: z.string(),
  gapId: z.string(),
  item: z.string(),
  profileVersion: z.number().int().nonnegative(),
});
export type GrowthOrigin = z.infer<typeof GrowthOriginSchema>;

// A feature's origin: a research handoff or a growth gap. Narrow with `"studyId" in origin`.
export const FeatureOriginSchema = z.union([StudyOriginSchema, GrowthOriginSchema]);
export type FeatureOrigin = z.infer<typeof FeatureOriginSchema>;

export const FeatureSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  currentStage: STAGE.default("prd"),
  origin: FeatureOriginSchema.optional(),
  // Growth product for ship-to-content: absent is undecided, null is "none, skip", a string is a product id.
  growthProduct: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type Feature = z.infer<typeof FeatureSchema>;

export const DocFrontmatterSchema = z.object({
  id: z.string(),
  featureId: z.string(),
  stage: STAGE,
  status: DOC_STATUS.default("draft"),
  stale: z.boolean().default(false),
  title: z.string(),
  dependsOn: z.array(z.string()).default([]),
  basedOn: z.record(z.string(), z.number()).default({}),
  generatedBy: GENERATED_BY.default("human"),
  version: z.number().int().nonnegative().default(1),
  // Only meaningful for walkthrough docs; omitted on PRD/Architecture/Plan.
  // "default" = legacy per-feature walkthrough; "final" = the 7.C roll-up.
  phase: z.string().optional(),
  // Only meaningful for prd-stage docs; absent everywhere else. "interview"
  // marks the pre-PRD interview artifact (kind is immutable after creation).
  kind: DOC_KIND.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DocFrontmatter = z.infer<typeof DocFrontmatterSchema>;

// Researcher mode, under .claude/specs/research/<slug>/: one doc per single kind per study;
// `doc` is the multi-per-study HTML kind and carries a `docType`.
export const RESEARCH_KIND = z.enum(["brief", "market", "doc", "user-research", "marketing", "case", "strategy"]);
export type ResearchKind = z.infer<typeof RESEARCH_KIND>;

// Preset doc types; any other non-empty `docType` string is a custom type (its own label).
export const DOC_TYPE_PRESETS = [
  "wireframes",
  "client-presentation",
  "partner-presentation",
  "investor-deck",
  "one-pager",
] as const;

export const StudySchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  idea: z.string(),
  createdAt: z.string(),
});
export type Study = z.infer<typeof StudySchema>;

/** Legacy `kind: concepts` frontmatter reads as a wireframes doc; id and versions are untouched. */
function normalizeLegacyConcepts(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  const fm = raw as Record<string, unknown>;
  return fm.kind === "concepts" ? { ...fm, kind: "doc", docType: "wireframes" } : fm;
}

// No status or stale: research docs are never approved; "outdated" is computed.
// `findings` lists ingested note filenames and is valid only on user-research.
// `docType` is required on `doc` and rejected on every other kind.
export const ResearchDocFrontmatterSchema = z
  .preprocess(normalizeLegacyConcepts, z.object({
    id: z.string(),
    studyId: z.string(),
    kind: RESEARCH_KIND,
    title: z.string(),
    dependsOn: z.array(z.string()).default([]),
    basedOn: z.record(z.string(), z.number()).default({}),
    generatedBy: GENERATED_BY.default("human"),
    version: z.number().int().nonnegative().default(1),
    findings: z.array(z.string()).optional(),
    docType: z.string().min(1).optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  }))
  .refine((fm) => fm.findings === undefined || fm.kind === "user-research", {
    message: "findings is only valid on user-research docs",
    path: ["findings"],
  })
  .refine((fm) => (fm.docType !== undefined) === (fm.kind === "doc"), {
    message: "docType is required on doc and only valid on doc",
    path: ["docType"],
  });
export type ResearchDocFrontmatter = z.infer<typeof ResearchDocFrontmatterSchema>;

// Growth mode, under .claude/specs/growth/<product-slug>/. Preset channel ids;
// any other non-empty string is a custom channel, as `docType` works.
export const CHANNEL_PRESETS = [
  "seo",
  "docs",
  "blog",
  "changelog",
  "github",
  "x",
  "linkedin",
  "youtube",
  "short-video",
  "newsletter",
  "discord",
  "reddit",
  "product-hunt",
  "hacker-news",
  "directories",
  "ai-assistants",
] as const;

/** Scorecard `history` keeps at most this many entries; the writer trims, the schema does not. */
export const GROWTH_HISTORY_CAP = 26;

export const GROWTH_AREAS = ["analytics", "seo", "channels", "connected", "positioning"] as const;
export type GrowthArea = (typeof GROWTH_AREAS)[number];

export const AuditCheckSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  result: z.enum(["ok", "gap", "unknown"]),
  evidence: z.string(),
});
export type AuditCheck = z.infer<typeof AuditCheckSchema>;

export const AuditAreaSchema = z.object({
  summary: z.string().default(""),
  checks: z.array(AuditCheckSchema).default([]),
});
export type AuditArea = z.infer<typeof AuditAreaSchema>;

const emptyArea = () => ({ summary: "", checks: [] });

/** Surfaces a product can have; a data source is due only when its surface is present (R41). */
export const SURFACE_IDS = [
  "site",
  "signups",
  "app",
  "mobile-app",
  "paid",
  "newsletter",
  "x",
  "linkedin",
  "youtube",
  "tiktok",
  "instagram",
  "community",
  "support",
] as const;
export type SurfaceId = (typeof SURFACE_IDS)[number];

/** The fixed, ordered data-source list (R40). `pointer` is the default where-to-connect text. */
export const DATA_SOURCES = [
  { id: "connected.search-console", label: "Search Console", surface: "site", pointer: "a Google Search Console connector" },
  { id: "connected.bing-webmaster", label: "Bing Webmaster", surface: "site", pointer: "a Bing Webmaster Tools connector" },
  { id: "connected.keywords", label: "Keywords", surface: "site", pointer: "a DataForSEO, Ahrefs or Semrush connector" },
  { id: "connected.ai-assistants", label: "AI assistants", surface: "site", pointer: "an assistant connector (ChatGPT, Gemini, Perplexity)" },
  { id: "connected.product-analytics", label: "Sign-up events", surface: "signups", pointer: "an analytics connector that reads events" },
  { id: "connected.database", label: "Product database", surface: "signups", pointer: "a connector to the product's database" },
  { id: "connected.app-stores", label: "App stores", surface: "app", pointer: "an App Store Connect or Play Console connector" },
  { id: "connected.attribution", label: "Attribution", surface: "mobile-app", pointer: "an AppsFlyer or similar connector" },
  { id: "connected.revenue", label: "Revenue", surface: "paid", pointer: "a Stripe or billing connector" },
  { id: "connected.email", label: "Email", surface: "newsletter", pointer: "a Resend, Loops, Mailchimp or beehiiv connector" },
  { id: "connected.reach-x", label: "X reach", surface: "x", pointer: "an X connector with post metrics" },
  { id: "connected.reach-linkedin", label: "LinkedIn reach", surface: "linkedin", pointer: "a LinkedIn connector with post metrics" },
  { id: "connected.reach-youtube", label: "YouTube reach", surface: "youtube", pointer: "a YouTube connector with video metrics" },
  { id: "connected.reach-tiktok", label: "TikTok reach", surface: "tiktok", pointer: "a TikTok connector with video metrics" },
  { id: "connected.reach-instagram", label: "Instagram reach", surface: "instagram", pointer: "an Instagram connector with post metrics" },
  { id: "connected.community", label: "Community", surface: "community", pointer: "a Discord or Telegram connector" },
  { id: "connected.support", label: "Support inbox", surface: "support", pointer: "a help desk or support inbox connector" },
] as const satisfies readonly { id: string; label: string; surface: SurfaceId; pointer: string }[];
export type DataSourceId = (typeof DATA_SOURCES)[number]["id"];

/** Sources that read search data; only one in state `connected` makes the `seo` channel connected (R42). */
export const SEARCH_SOURCE_IDS = [
  "connected.search-console",
  "connected.bing-webmaster",
  "connected.keywords",
] as const satisfies readonly DataSourceId[];

// `present`: true found, false looked everywhere and found none, null could not tell (unknown).
export const SurfaceSchema = z.object({
  id: z.string().min(1),
  present: z.boolean().nullable(),
  evidence: z.string().default(""),
});
export type Surface = z.infer<typeof SurfaceSchema>;

// `access` is true only when the audit's one probe read through `tool` saw this product (R40, R47).
export const DataSourceEntrySchema = z.object({
  id: z.string().min(1),
  tool: z.string().nullable(),
  access: z.boolean().default(false),
  hint: z.string().default(""),
  evidence: z.string().default(""),
});
export type DataSourceEntry = z.infer<typeof DataSourceEntrySchema>;

export type DataSourceState = "connected" | "connected-no-access" | "missing" | "not-needed" | "unknown";
export interface DataSourceSummary {
  id: DataSourceId;
  label: string;
  surface: SurfaceId;
  tool: string | null;
  state: DataSourceState;
  where: string;
  evidence: string;
}

// `profile.json`. The 2–3 recommendations rule is enforced by `writeGrowthProfile`,
// not here, so an unaudited or hand-edited file still parses. `auditedAt` is null until the first audit.
export const ProductProfileSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  code: z.string().regex(/^[A-Z]{2,4}$/),
  site: z.string(),
  // `sourcePath` is relative to the project root's parent, as the repo sidecar is.
  repos: z.array(z.object({ name: z.string(), sourcePath: z.string() })).default([]),
  audience: z.string().default(""),
  pitch: z.string().default(""),
  areas: z
    .object({
      analytics: AuditAreaSchema.default(emptyArea),
      seo: AuditAreaSchema.default(emptyArea),
      channels: AuditAreaSchema.default(emptyArea),
      connected: AuditAreaSchema.default(emptyArea),
      positioning: AuditAreaSchema.default(emptyArea),
    })
    .default(() => ({
      analytics: emptyArea(),
      seo: emptyArea(),
      channels: emptyArea(),
      connected: emptyArea(),
      positioning: emptyArea(),
    })),
  // Old profiles have neither list; both default to [] (R47). Ids are checked by `writeGrowthProfile`.
  surfaces: z.array(SurfaceSchema).default([]),
  dataSources: z.array(DataSourceEntrySchema).default([]),
  recommendations: z.array(z.object({ channel: z.string().min(1), reason: z.string() })).default([]),
  competitors: z.array(z.object({ name: z.string(), url: z.string() })).default([]),
  version: z.number().int().nonnegative().default(1),
  createdAt: z.string(),
  auditedAt: z.string().nullable().default(null),
});
export type ProductProfile = z.infer<typeof ProductProfileSchema>;

export const ChannelMetricSchema = z.object({
  label: z.string(),
  value: z.number(),
  asOf: z.string(),
  source: z.string(),
});
export type ChannelMetric = z.infer<typeof ChannelMetricSchema>;

// `lastPostAt` from a public page is set only when the page shows a date.
export const ScorecardChannelSchema = z.object({
  id: z.string().min(1),
  label: z.string().optional(),
  url: z.string().nullable().default(null),
  connector: z
    .object({ name: z.string(), read: z.boolean(), post: z.boolean() })
    .nullable()
    .default(null),
  lastPostAt: z.string().nullable().default(null),
  lastPostSource: z.enum(["connector", "public"]).nullable().default(null),
  metric: ChannelMetricSchema.nullable().default(null),
});
export type ScorecardChannel = z.infer<typeof ScorecardChannelSchema>;

// `scorecard.json`. `history` holds earlier metric values keyed by channel id.
export const ScorecardSchema = z.object({
  productId: z.string(),
  version: z.number().int().nonnegative().default(1),
  checkedAt: z.string().nullable().default(null),
  channels: z.array(ScorecardChannelSchema).default([]),
  analytics: z.array(z.object({ tool: z.string(), connector: z.string().nullable() })).default([]),
  history: z
    .array(z.object({ at: z.string(), values: z.record(z.string(), z.number()) }))
    .default([]),
});
export type Scorecard = z.infer<typeof ScorecardSchema>;

export const PLAY_STATUS = z.enum(["idea", "drafted", "approved", "published", "measured"]);
export type PlayStatus = z.infer<typeof PLAY_STATUS>;

// Where a play came from: a shipped feature, a parent play, a launch venue, or a research note.
export const PlayOriginSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ship"), featureId: z.string(), walkthroughId: z.string(), template: z.string() }),
  z.object({ kind: z.literal("fanout"), parentId: z.string() }),
  z.object({ kind: z.literal("launch"), venue: z.string() }),
  z.object({ kind: z.literal("notes"), docId: z.string() }),
]);
export type PlayOrigin = z.infer<typeof PlayOriginSchema>;

// One `growth/pending.json` entry: a shipped feature waiting for a product.
export const PendingShipSchema = z.object({ featureId: z.string(), walkthroughId: z.string(), at: z.string() });
export type PendingShip = z.infer<typeof PendingShipSchema>;

// A stamp tying a status to the exact text: SHA-256 of the body as stored.
export const PlayStampSchema = z.object({
  at: z.string(),
  version: z.number().int().nonnegative(),
  bodyHash: z.string(),
});
export type PlayStamp = z.infer<typeof PlayStampSchema>;

// `plays/<play-slug>.md` frontmatter; the body is the draft and nothing else.
export const PlayFrontmatterSchema = z.object({
  id: z.string(),
  productId: z.string(),
  title: z.string(),
  channel: z.string().min(1),
  hook: z.string().default(""),
  format: z.string().optional(),
  status: PLAY_STATUS,
  version: z.number().int().nonnegative().default(1),
  generatedBy: GENERATED_BY.default("human"),
  origin: PlayOriginSchema.optional(),
  scheduledFor: z.string().optional(),
  approval: PlayStampSchema.optional(),
  confirmation: PlayStampSchema.optional(),
  publication: z
    .object({
      at: z.string(),
      via: z.enum(["connector", "manual"]),
      url: z.string(),
      connector: z.string().optional(),
    })
    .optional(),
  result: z
    .object({
      at: z.string(),
      metrics: z.record(z.string(), z.number()),
      source: z.string(),
      worked: z.boolean(),
      note: z.string().optional(),
    })
    .optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PlayFrontmatter = z.infer<typeof PlayFrontmatterSchema>;

export interface PlayRecord {
  frontmatter: PlayFrontmatter;
  body: string;
  filePath: string;
}

export const GROWTH_DOC_KIND = z.enum(["research", "competitors", "ai-visibility", "digest", "voice"]);
export type GrowthDocKind = z.infer<typeof GROWTH_DOC_KIND>;

// A growth doc under `notes/`, `digests/` or `voice.md`. No status, no `stale`.
export const GrowthDocFrontmatterSchema = z.object({
  id: z.string(),
  productId: z.string(),
  kind: GROWTH_DOC_KIND,
  title: z.string(),
  version: z.number().int().nonnegative().default(1),
  generatedBy: GENERATED_BY.default("human"),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GrowthDocFrontmatter = z.infer<typeof GrowthDocFrontmatterSchema>;

export interface GrowthDocRecord {
  frontmatter: GrowthDocFrontmatter;
  body: string;
  filePath: string;
}

export interface ResearchDocRecord {
  frontmatter: ResearchDocFrontmatter;
  body: string;
  filePath: string;
}

export interface DocumentRecord {
  frontmatter: DocFrontmatter;
  body: string;
  filePath: string;
}

export const TaskArtifactsSchema = z.object({
  commits: z.array(z.string()).default([]),
  files: z.array(z.string()).default([]),
  pr: z.string().nullable().default(null),
});
export type TaskArtifacts = z.infer<typeof TaskArtifactsSchema>;

export const TaskSchema = z.object({
  id: z.string(),
  featureId: z.string(),
  title: z.string(),
  status: TASK_STATUS.default("todo"),
  stageRef: z.string().optional(),
  phase: z.string().default(DEFAULT_PHASE),
  complexity: TASK_COMPLEXITY.nullable().default(null),
  dependsOn: z.array(z.string()).default([]),
  artifacts: TaskArtifactsSchema.default({ commits: [], files: [], pr: null }),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Task = z.infer<typeof TaskSchema>;

// Per-phase metadata the planner emits (R1 testCommand, R3 architectureRefs).
// `testCommand`: a runnable shell command, or the literal "none" for an
// intentionally test-less phase. Absent ⇒ the gate's convention-probe fallback.
// `architectureRefs`: stable Architecture anchors (e.g. "R1", "core-active-card")
// the phase implements; used to assemble the reviewer's spec slice.
// `kind`: "build" (default), "spike", "placeholder" (meta-only, zero tasks,
// filled after the spike), or "polish" (built like "build"; appended by the
// planner's polish mode). `prerequisites`: human setup the phase needs.

// A human prerequisite: what is needed and how to grant it, never a secret value.
// `neededBy`: task ids; [] means needed from the first task.
export const PrerequisiteSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(["account", "credential", "access", "test-account", "other"]),
  neededBy: z.array(z.string()).default([]),
  grantVia: z.string().optional(),
});
export type Prerequisite = z.infer<typeof PrerequisiteSchema>;

export const PhaseKindSchema = z.enum(["build", "spike", "placeholder", "polish"]);
export type PhaseKind = z.infer<typeof PhaseKindSchema>;

// Polish record, `features/<slug>/polish.json` (tracked). One round per source
// phase; screenshots are PNG names from that run's evidence manifest, never
// copies. Per-item limits (≤8, one line ≤160 chars, manifest names) are
// enforced by `recordPolish`, not here, so a hand-edited file still parses.
export const PolishSuggestionSchema = z.object({
  id: z.string().regex(/^p[1-8]$/),
  rank: z.number().int().min(1).max(8),
  reason: z.string(),
  screenshots: z.array(z.string()).min(1),
});
export type PolishSuggestion = z.infer<typeof PolishSuggestionSchema>;

export const PolishRoundSchema = z.object({
  phase: z.string(),
  run: z.string(),
  createdAt: z.string(),
  suggestions: z.array(PolishSuggestionSchema).default([]),
  picked: z.array(z.string()).nullable().default(null),
  decidedAt: z.string().nullable().default(null),
  polishPhase: z.string().nullable().default(null),
});
export type PolishRound = z.infer<typeof PolishRoundSchema>;

export const BacklogItemSchema = PolishSuggestionSchema.extend({
  phase: z.string(),
  run: z.string(),
  createdAt: z.string(),
});
export type BacklogItem = z.infer<typeof BacklogItemSchema>;

export const PolishFileSchema = z.object({
  rounds: z.array(PolishRoundSchema).default([]),
  backlog: z.array(BacklogItemSchema).default([]),
});
export type PolishFile = z.infer<typeof PolishFileSchema>;

export const PhaseMetaSchema = z.object({
  testCommand: z.string(),
  architectureRefs: z.array(z.string()).default([]),
  kind: PhaseKindSchema.default("build"),
  prerequisites: z.array(PrerequisiteSchema).default([]),
});
export type PhaseMeta = z.infer<typeof PhaseMetaSchema>;

// Optional `blocked` note surfaced by the Stop-gate iteration cap (R1 AC2).
// Keyed by phase name; cleared when the phase is re-entered and rebuilt.
// Upstream lessons (R21–R23): the one-time outcome of offering a feature's
// SpecManager lessons to the plugin repo. `issueUrl` is set only when `sent`.
export const UpstreamOutcomeSchema = z.enum(["sent", "declined", "unavailable"]);
export type UpstreamOutcome = z.infer<typeof UpstreamOutcomeSchema>;

export const UpstreamRecordSchema = z.object({
  outcome: UpstreamOutcomeSchema,
  at: z.string(),
  issueUrl: z.string().optional(),
});
export type UpstreamRecord = z.infer<typeof UpstreamRecordSchema>;

export const TasksMetaSchema = z.object({
  phases: z.record(z.string(), PhaseMetaSchema).default({}),
  blocked: z.record(z.string(), z.string()).default({}),
  upstreamLessons: UpstreamRecordSchema.optional(),
});
export type TasksMeta = z.infer<typeof TasksMetaSchema>;

export const TasksFileSchema = z.object({
  tasks: z.array(TaskSchema).default([]),
  // Zod defaults ⇒ zero migration; pre-existing tasks.json keep working.
  meta: TasksMetaSchema.default({ phases: {}, blocked: {} }),
});
export type TasksFile = z.infer<typeof TasksFileSchema>;

// Reviewer UI check: the capture matrix a plan phase's `**UI check:**` block defines.
// `matrix: null` ⇒ a legacy one-line check, with `cells: []`.
export const UiCheckCellSchema = z.object({
  state: z.string(),
  theme: z.string(),
  width: z.string(),
});
export type UiCheckCell = z.infer<typeof UiCheckCellSchema>;

export const UiCheckStateSchema = z.object({
  id: z.string(),
  label: z.string(),
  mockupScreen: z.number().int().positive().nullable(),
  reach: z.string().nullable(),
  /** The plan flags the state with `; zoom`: every cell is looked at full size (R17). */
  zoom: z.boolean().default(false),
});
export type UiCheckState = z.infer<typeof UiCheckStateSchema>;

export const UiCheckSchema = z.object({
  platform: z.string(),
  launch: z.string(),
  matrix: z
    .object({
      states: z.array(UiCheckStateSchema),
      themes: z.array(z.string()),
      widths: z.array(z.string()),
      narrowed: z.string().nullable(),
    })
    .nullable(),
  cells: z.array(UiCheckCellSchema),
});
export type UiCheck = z.infer<typeof UiCheckSchema>;

// `high` and `medium` mismatches block; `low` is taste and never blocks.
// `spec-conflict` (spec vs mockup) yields needs_human naming both sides.
export const UiIssueSchema = z.object({
  severity: z.enum(["high", "medium", "low"]),
  kind: z.enum(["mismatch", "spec-conflict", "taste"]),
  text: z.string().min(1),
});
export type UiIssue = z.infer<typeof UiIssueSchema>;

// `uncaptured` (a reason) ⇒ `screenshot: null`; a captured cell must say how its state was reached.
export const UiEvidenceCellSchema = z.object({
  state: z.string(),
  theme: z.string(),
  width: z.string(),
  screenshot: z.string().nullable(),
  mockupScreen: z.number().int().positive().nullable(),
  reached: z
    .object({ how: z.enum(["real", "simulated"]), detail: z.string().min(1) })
    .nullable(),
  uncaptured: z.string().min(1).nullable(),
  issues: z.array(UiIssueSchema).default([]),
  /** Visible, non-exempt words the reviewer counted on this cell (R4). */
  words: z.number().int().nonnegative().nullable().optional(),
  /** How the reviewer looked at this cell in this run: on the state's sheet or full size (R15, R19). */
  look: z.enum(["sheet", "full"]).optional(),
  /** The run in which this cell was last looked at; core copies that result (R11). */
  carriedFrom: z.string().regex(/^r[1-9]\d*$/).optional(),
});
export type UiEvidenceCell = z.infer<typeof UiEvidenceCellSchema>;

// `manifest.json` in a run folder; written only by `record_ui_evidence`.
export const UiEvidenceManifestSchema = z.object({
  featureId: z.string(),
  phase: z.string(),
  run: z.string().regex(/^r[1-9]\d*$/),
  createdAt: z.string(),
  verdict: z.enum(["pass", "fail", "needs_human"]),
  platform: z.string(),
  tools: z.string(),
  mockups: z
    .array(
      z.object({
        screen: z.number().int().positive(),
        title: z.string(),
        image: z.string().nullable(),
      })
    )
    .default([]),
  cells: z.array(UiEvidenceCellSchema),
  /** SHA-256 of the Design doc body, DESIGN.md and the parsed UI check; stamped by core (R12). */
  references: z
    .object({ design: z.string().nullable(), designMd: z.string().nullable(), uiCheck: z.string() })
    .optional(),
});
export type UiEvidenceManifest = z.infer<typeof UiEvidenceManifestSchema>;
