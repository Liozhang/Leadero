import React from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import {
  BarChartIconSvg, LightbulbIconSvg, ShareNetworkIconSvg,
} from '../../utils/icons';

/** Top-level navigation view identifier. */
export type ViewType = 'overview' | 'concepts' | 'insights';

/** Aggregated knowledge-base statistics returned by brain.getStats. */
export interface BrainStats {
  totalKnowledge: number;
  totalRelations: number;
  processedItems: number;
  totalLibraryItems: number;
  recentNew: number;
  byDomain: Record<string, number>;
  byLevel: Record<string, number>;
}

/** Extraction lifecycle status shared across dashboard + overview + panel. */
export type ExtractionStatus = 'idle' | 'running' | 'complete';

/** Extraction progress payload (done of total). */
export interface ExtractionProgress {
  done: number;
  total: number;
}

/** Result payload emitted on brain.extractionComplete. */
export interface ExtractionResult {
  processed: number;
  failed: number;
  newConcepts: number;
  partial?: number;
  failReasons?: string[];
}

/** Extraction scope selector (used by ExtractionPanel). */
export type ExtractionMode = 'all' | 'collections' | 'unprocessed';

/** Network / Digest mode selector (used by BrainInsightsTab). */
export type InsightMode = 'network' | 'browser';

export const DEFAULT_LEVEL = 'L2';
export const DEFAULT_TYPE = 'method';

/** Top-level navigation items rendered in the dashboard sidebar. */
export const NAV_ITEMS: { id: ViewType; icon: React.FC; labelKey: string }[] = [
  { id: 'overview', icon: BarChartIconSvg, labelKey: 'brain-nav-overview' },
  { id: 'concepts', icon: LightbulbIconSvg, labelKey: 'brain-nav-concepts' },
  { id: 'insights', icon: ShareNetworkIconSvg, labelKey: 'brain-nav-insights' },
];

/** Level display name (currently identity; centralized for future i18n). */
export const LEVEL_NAMES = (level: string): string => level;

/** Static tooltip copy for each abstraction level badge. */
export const LEVEL_TOOLTIPS: Record<string, string> = {
  L1: 'L1 — Instance',
  L2: 'L2 — Concept',
  L3: 'L3 — Pattern',
  L4: 'L4 — Paradigm',
};

/** Resolve the PostMessageBridge instance attached to window. */
export const bridge = (): PostMessageBridge => (window as any).__bridge;

/** Unwrap bridge response: { success, data } → data, or null on failure.
 *  Throws with error string if bridge returns an explicit error. */
export async function brainRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}
