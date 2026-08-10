// Cross-domain discovery type definitions

export interface CrossDomainSession {
  id: string;
  title: string;
  status: 'draft' | 'analyzing' | 'completed' | 'archived';
  problemDescription: string;
  domainHints?: {
    domain?: string;
    constraints?: string[];
    goal?: string;
  };
  createdAt: number;
  updatedAt: number;
}

export interface CrossDomainMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  messageType:
    | 'problem_description'
    | 'analysis_progress'
    | 'concept_abstraction'
    | 'cross_domain_candidates'
    | 'migration_assessment'
    | 'analysis_report'
    | 'discussion'
    | 'system';
  metadata?: Record<string, unknown>;
  createdAt: number;
}

export interface CrossDomainReport {
  id: string;
  sessionId: string;
  problemStructure: {
    abstractDescription: string;
    conceptTags: string[];
    structureType: string;
    constraints: { name: string; value: string; type: 'hard' | 'soft' }[];
  };
  candidates: CrossDomainCandidate[];
  reasoningChain: ReasoningStep[];
  generatedAt: number;
}

export interface CrossDomainCandidate {
  id: string;
  name: string;
  sourceDomain: string;
  coreIdea: string;
  isomorphismScore: number;
  isomorphismReasoning: string;
  migrationFeasibility: {
    score: 1 | 2 | 3 | 4 | 5;
    implementationPath: string;
    constraints: { name: string; compatible: boolean; note: string }[];
    risks: string[];
  };
  references: { title: string; url?: string; summary: string }[];
  savedAsEntity: boolean;
}

export interface ReasoningStep {
  from: string;
  to: string;
  relation: string;
  explanation: string;
  hop: number;
}

export interface CrossDomainEntity {
  id: string;
  sessionId: string;
  name: string;
  domain: string;
  type: 'method' | 'concept' | 'framework' | 'theory' | 'tool';
  description: string;
  conceptTags: string[];
  relatedDomains: string[];
  references: { title: string; url?: string; summary: string }[];
  createdAt: number;
}

export interface DomainHints {
  domain?: string;
  constraints?: string[];
  goal?: string;
}

export interface ConceptAbstraction {
  problemStatement: string;
  conceptTags: string[];
  structureType: string;
  constraints: { name: string; value: string; type: 'hard' | 'soft' }[];
}

export interface PipelineProgress {
  sessionId: string;
  phase: 'abstraction' | 'matching' | 'assessment' | 'report';
  data: unknown;
}

export interface AnalysisError {
  phase: string;
  message: string;
  recoverable: boolean;
}
