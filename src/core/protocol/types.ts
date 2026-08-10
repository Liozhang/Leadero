// src/core/protocol/types.ts

export type ProtocolCategory = 'experiment' | 'computational' | 'analysis' | 'sop' | 'custom';
export type PipelineCategory = 'experiment' | 'computational' | 'mixed';

export type ProtocolSourceType =
  | 'paper' | 'github' | 'web' | 'document'
  | 'manual' | 'import' | 'fork' | 'text';

export interface ProtocolSource {
  type: ProtocolSourceType;
  itemId?: number;
  url?: string;
  ref?: string;
  filePath?: string;
  fileName?: string;
  attachmentItemId?: number;
  fetchedAt?: number;
  parentProtocolId?: string;
}

export interface ProtocolStep {
  order: number;
  text: string;
  expectedOutcome?: string;
  duration?: string;
  critical?: boolean;
}

export interface Protocol {
  id: string;
  name: string;
  category: ProtocolCategory;
  subcategory?: string;
  purpose?: string;
  parameters: Record<string, any>;
  steps?: ProtocolStep[];
  source: ProtocolSource;
  version: number;
  isPreset: boolean;
  tags: string[];
  executionCount: number;
  lastExecutedAt?: number;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

export interface PipelineStep {
  id: string;
  order: number;
  protocolId?: string;
  rawText: string;
  parametersOverride?: Record<string, any>;
  branchLabel?: string;
}

export interface Pipeline {
  id: string;
  name: string;
  description?: string;
  category: PipelineCategory;
  markdownSource: string;
  steps: PipelineStep[];
  source: { type: string; itemId?: number; parentPipelineId?: string };
  version: number;
  isPreset: boolean;
  tags: string[];
  executionCount: number;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

export interface ProtocolVersion {
  id: string;
  protocolId: string;
  version: number;
  snapshot: Protocol;
  changeSummary?: string;
  changedBy: 'user' | 'ai-extract' | 'import' | 'fork';
  createdAt: number;
}

export interface PipelineVersion {
  id: string;
  pipelineId: string;
  version: number;
  snapshot: Pipeline;
  changeSummary?: string;
  changedBy: 'user' | 'ai-extract' | 'import' | 'fork';
  createdAt: number;
}

export type ProtocolFilter = {
  category?: ProtocolCategory;
  subcategory?: string;
  tag?: string;
  sourceType?: ProtocolSourceType;
  includeDeleted?: boolean;
};

export type PipelineFilter = {
  category?: PipelineCategory;
  tag?: string;
  includeDeleted?: boolean;
};
