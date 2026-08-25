/**
 * usageDashboardTypes — UsageDashboard 的类型与纯工具。
 *
 * 从 UsageDashboard.tsx 拆出（2026-08-22 组件复杂度整理批），逐字保留。
 *
 * @module react/components/Usage/usageDashboardTypes
 */

import { getString } from "../../utils/locale";

export type DashboardTab = "stats" | "profile";
export type BreakdownView = "model" | "feature" | "soul" | "item" | "collection";

export interface ModelEntry {
  modelId: string;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
export interface FeatureEntry {
  feature: string;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
export interface SoulEntry {
  soulId: string;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
export interface ItemEntry {
  itemId: number;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
export interface CollectionEntry {
  collectionId: number;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}

/** Union of all breakdown-row shapes (share tokens/calls/inputTokens/outputTokens). */
export type BreakdownRow =
  | ModelEntry
  | FeatureEntry
  | SoulEntry
  | ItemEntry
  | CollectionEntry;
export interface UsageStats {
  totalTokens: number;
  totalCalls: number;
  todayTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalReasoningTokens: number;
  byModel: ModelEntry[];
  byFeature: FeatureEntry[];
  bySoul: SoulEntry[];
  byItem: ItemEntry[];
  byCollection: CollectionEntry[];
  monthOverMonth?: {
    current: number;
    previous: number;
    changePercent: number;
    direction: "up" | "down" | "flat";
  };
}

export const FEATURE_KEYS: Record<string, string> = {
  chat: "usage-feature-chat",
  agent: "usage-feature-agent",
  brain: "usage-feature-brain",
  embedding: "usage-feature-embedding",
  metadata: "usage-feature-metadata",
  summary: "usage-feature-summary",
  profile: "usage-feature-profile",
  research: "usage-feature-research",
  vision: "usage-feature-vision",
  translation: "usage-feature-translation",
  subagent: "usage-feature-subagent",
  unknown: "usage-feature-unknown",
};

export function formatTokens(n: number): string {
  if (!n || !Number.isFinite(n)) return "0";
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1) + "G";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}

export function resolveRowLabel(
  row: any,
  view: BreakdownView,
  itemNames: Record<number, string>,
  collectionNames: Record<number, string>,
): string {
  if (view === "feature")
    return getString(FEATURE_KEYS[row.feature] || row.feature);
  if (view === "item") return itemNames[row.itemId] || `#${row.itemId}`;
  if (view === "collection")
    return collectionNames[row.collectionId] || `#${row.collectionId}`;
  return row.modelId || row.soulId || "\u2014";
}

export interface BarSegment {
  key: string;
  value: number;
  pct: number;
}

export function getSegments(row: any, isCostView: boolean): BarSegment[] {
  const input = row.inputTokens ?? 0;
  const output = row.outputTokens ?? 0;
  const cache = isCostView ? (row.cacheReadTokens ?? 0) : 0;
  const total = input + output + cache;
  if (total === 0) return [];
  const segs: BarSegment[] = [
    { key: "input", value: input, pct: (input / total) * 100 },
    { key: "output", value: output, pct: (output / total) * 100 },
  ];
  if (isCostView) {
    segs.push({ key: "cache", value: cache, pct: (cache / total) * 100 });
  }
  return segs.filter((s) => s.value > 0);
}
