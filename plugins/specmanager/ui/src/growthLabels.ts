import { ChannelState, GrowthDocKind } from "./types";

/** Display names of the preset channels, in preset order (core/types.ts CHANNEL_PRESETS). */
const CHANNEL_LABELS: Record<string, string> = {
  seo: "SEO",
  docs: "Docs",
  blog: "Blog",
  changelog: "Changelog",
  github: "GitHub",
  x: "X",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  "short-video": "Short video",
  newsletter: "Newsletter",
  discord: "Discord",
  reddit: "Reddit",
  "product-hunt": "Product Hunt",
  "hacker-news": "Hacker News",
  directories: "Directories",
  "ai-assistants": "AI assistants",
};

const PRESET_ORDER = Object.keys(CHANNEL_LABELS);

/** The preset channel ids, in preset order. */
export const CHANNEL_PRESETS: readonly string[] = PRESET_ORDER;

/** A channel's display name: the preset label, else the scorecard label, else the id verbatim. */
export function channelLabel(id: string, label?: string): string {
  return CHANNEL_LABELS[id] ?? label ?? id;
}

/** Sort key putting preset channels in preset order and custom channels last. */
export function presetRank(id: string): number {
  const i = PRESET_ORDER.indexOf(id);
  return i === -1 ? PRESET_ORDER.length : i;
}

export const CHANNEL_STATES: ChannelState[] = ["missing", "present", "connected", "active"];

/** "4 Nov" — the short date the strip and cards use. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Whole days between an ISO time and now, never negative. */
export function daysSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));
}

/** Display names of the growth doc kinds, as the notes list and the doc panel name them. */
export const DOC_KIND_LABEL: Record<GrowthDocKind, string> = {
  research: "Research",
  competitors: "Competitors",
  "ai-visibility": "AI visibility",
  digest: "Digest",
  voice: "Voice",
};
