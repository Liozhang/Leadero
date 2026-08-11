import React from 'react';
import { PostMessageBridge } from '../../../bridge/PostMessageBridge';
import {
  BarChartIconSvg, GlobeIconSvg, LightbulbIconSvg, ShareNetworkIconSvg, LayersIconSvg,
  MicroscopeIconSvg,
} from '../../utils/icons';
import { bridgeRequest } from '../../utils/bridge';

/** Top-level navigation view identifier. */
export type ViewType = 'overview' | 'concepts' | 'insights' | 'lens' | 'gaps' | 'anatomy';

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
  { id: 'gaps', icon: LayersIconSvg, labelKey: 'brain-nav-gaps' },
  { id: 'anatomy', icon: MicroscopeIconSvg, labelKey: 'brain-nav-anatomy' },
];

/** Level display name (currently identity; centralized for future i18n). */
export const LEVEL_NAMES = (level: string): string => level;

/** Static tooltip copy for each abstraction level badge. */
export const LEVEL_TOOLTIPS: Record<string, string> = {
  L1: 'L1 — Instance',
  L2: 'L2 — Concept',
  L3: 'L3 — Pattern',
  L4: 'L4 — Paradigm',
  L5: 'L5 — Meta-Paradigm',
};

/** Resolve the PostMessageBridge instance attached to window. */
export const bridge = (): PostMessageBridge => (window as any).__bridge;

/**
 * Brain RPC 分层超时。
 *
 * 后端调查结论（brainHandlers.ts / AcademicBrainStore.ts / handlers/brain.ts）：
 * - 除 startExtraction 外，所有 brain.* RPC 都是纯 SQLite 查询（毫秒级），不调 LLM；
 * - 连 generateDigest 也只是 searchKnowledge/getTopConcepts/expandNetwork 的聚合，
 *   不调 LLM（亚秒级），曾被误判为"LLM 长任务"；
 * - 唯一调 LLM 的 startExtraction 走 early-response + notify（fire-and-forget），
 *   请求本身毫秒级返回，任务进度走 brain.extractionProgress/Complete 通知。
 *
 * 故按 RPC 性质分三档（对标 Search func 的 30s 短超时范式）。调用方显式传 timeoutMs
 * 时以调用方为准。
 */
/** 档 1：单条 SQLite 语句，15s 已是天文数字 */
const BRAIN_TIMEOUT_SHORT = 15000;
/** 档 2：含 N 次串行 DB 调用或聚合（relations 循环 / 大库导出 / 图查询），对标 semantic.search 的 30s */
const BRAIN_TIMEOUT_MEDIUM = 30000;
/** 档 3：fire-and-forget 的 early-response，只等前置校验 + sendEarlyResponse（毫秒级） */
const BRAIN_TIMEOUT_FF = 10000;

/** 按 method 选超时档；未列出的走 MEDIUM 默认（保守，宁可稍长不误杀快查询） */
function brainTimeoutFor(method: string): number {
  switch (method) {
    // 档 1：单条 SQL
    case 'brain.getStats':
    case 'brain.getAllDomains':
    case 'brain.getTopConcepts':
    case 'brain.getCollections':
    case 'brain.getBatchCollectionStats':
    case 'brain.getCollectionStats':
    case 'brain.setHidden':
    case 'brain.deleteKnowledge':
    case 'brain.cancelExtraction':
      return BRAIN_TIMEOUT_SHORT;
    // 档 3：fire-and-forget（只等 early-response）
    case 'brain.startExtraction':
      return BRAIN_TIMEOUT_FF;
    // 档 2（含未显式列出的）：searchKnowledge / getConceptDetail / getProcessedItems /
    // exportKnowledge / getNetwork / generateDigest 等
    default:
      return BRAIN_TIMEOUT_MEDIUM;
  }
}

/**
 * brainRequest — bridgeRequest 的 Brain 专用包装，按 method 自动选超时档。
 * 调用方显式传入 timeoutMs 时以调用方为准。
 */
export async function brainRequest<T = any>(
  method: string,
  payload?: any,
  timeoutMs?: number,
): Promise<T | null> {
  return bridgeRequest<T>(method, payload, timeoutMs ?? brainTimeoutFor(method));
}
