import React from 'react';
import { PostMessageBridge } from '../../../bridge/PostMessageBridge';
import {
  BarChartIconSvg, GlobeIconSvg, LightbulbIconSvg, ShareNetworkIconSvg,
} from '../../utils/icons';

/** Top-level navigation view identifier. */
export type ViewType = 'overview' | 'concepts' | 'insights' | 'lens';

/** Aggregated knowledge-base statistics returned by brain.getStats. */
export interface BrainStats {
  totalKnowledge: number;
  totalRelations: number;
  processedItems: number;
  totalLibraryItems: number;
  recentNew: number;
  relationsNew?: number;
  processedThisWeek?: number;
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
  { id: 'overview', icon: BarChartIconSvg, labelKey: 'common-overview' },
  { id: 'concepts', icon: LightbulbIconSvg, labelKey: 'brain-nav-concepts' },
  { id: 'insights', icon: ShareNetworkIconSvg, labelKey: 'brain-nav-insights' },
  { id: 'lens', icon: GlobeIconSvg, labelKey: 'brain-nav-lens' },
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

export { bridgeRequest as brainRequest } from '../../utils/bridge';
