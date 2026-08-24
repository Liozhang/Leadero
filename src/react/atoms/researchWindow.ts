/**
 * researchWindow.ts — Atoms for the Deep Research standalone window.
 * Separate from chat's research atoms to avoid polluting chat state.
 */

import type { ResearchReport, ResearchStatus } from '../../core/research/types';

/** Dashboard view modes */
export type ResearchDashView = 'empty' | 'new' | 'active' | 'completed';

/** Research session summary (from orchestrator.listSessions) */
export interface ResearchSessionSummary {
  sessionId: string;
  question: string;
  status: ResearchStatus;
  /** Pipeline type (research-task / literature-scan / citation-trace / gap-analysis) — for method-badge */
  pipelineType?: string;
  createdAt: number;
  updatedAt?: number;
  completedAt?: number;
  currentPhaseIndex?: number;
  researchCollectionId?: number;
  report?: ResearchReport | null;
  error?: string;
  /** Human-readable topic name (optional) */
  topicName?: string;
  /** Keywords snapshot from config */
  keywords?: string[];
  /** Field/domain label */
  field?: string;
  /** Parent domain ID when launched from Domain Following */
  parentDomainId?: string;
  /** Parent domain name for UI display */
  parentDomainName?: string;
  /** Domain Following ID this research was added to */
  addedToDomainId?: string;
  /** Scope / constraints from original config */
  scope?: string;
  /** Collection ID from original config */
  collectionId?: number;
  /** AI model snapshot used for this session */
  modelId?: string;
}
