/**
 * AutoDeepResearch - Type Definitions
 *
 * Data structures for the autonomous deep research mode.
 */

/** Search strategy for a sub-question */
export type SearchStrategy = 'academic-first' | 'web-augmented' | 'citation-tracing' | 'library-first';

/** Status of a sub-question */
export type SubQuestionStatus = 'pending' | 'searching' | 'reading' | 'extracting' | 'completed' | 'failed';

/** Status of a research session */
export type ResearchStatus = 'planning' | 'executing' | 'critiquing' | 'synthesizing' | 'completed' | 'failed' | 'cancelled';

/** A single sub-question in the research plan */
export interface SubQuestion {
  id: string;
  question: string;
  searchQueries: string[];
  strategy: SearchStrategy;
  dependsOn: string[];
}

/** Structured research plan output by Stage 1 */
export interface ResearchPlan {
  question: string;
  subQuestions: SubQuestion[];
  suggestedMaxPapers: number;
  requireWebSearch: boolean;
  rationale: string;
}

/** Result of executing a single sub-question */
export interface SubQuestionResult {
  subQuestionId: string;
  answer: string;
  papersUsed: number[];
  webSourcesUsed: string[];
  status: SubQuestionStatus;
}

/** Evidence strength assessment */
export type EvidenceStrength = 'weak' | 'moderate' | 'good' | 'strong';

/** A gap identified by the critic */
export interface ResearchGap {
  subQuestionId: string;
  reason: string;
  suggestion: string;
}

/** A conflict between sources */
export interface ResearchConflict {
  claim: string;
  sources: number[];
  contrast: string;
}

/** Critique report from Stage 3 */
export interface CritiqueReport {
  coverageScore: number;
  evidenceStrength: EvidenceStrength;
  gaps: ResearchGap[];
  conflicts: ResearchConflict[];
  needsMoreResearch: boolean;
  suggestedFollowUps: SubQuestion[];
  summary: string;
}

/** A section in the final report */
export interface ReportSection {
  title: string;
  content: string;
  citations: number[];
}

/** A bibliography entry */
export interface BibliographyEntry {
  itemId: number;
  citation: string;
}

/** Final research report */
export interface ResearchReport {
  sessionId: string;
  title: string;
  sections: ReportSection[];
  bibliography: BibliographyEntry[];
  summary: string;
  confidence: number;
  generatedAt: number;
}

/** Research session stored in MemoryStore */
export interface ResearchSession {
  sessionId: string;
  question: string;
  status: ResearchStatus;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  plan?: ResearchPlan;
  config?: ResearchConfig;
  error?: string;
}

/** Configuration for starting a research session */
export interface ResearchConfig {
  question: string;
  collectionId?: number;
  selectedItems?: number[];
  maxPapers?: number;
  timeoutMinutes?: number;
  maxSubQuestions?: number;
}

/** Result returned by ResearchOrchestrator */
export interface ResearchResult {
  sessionId: string;
  report: ResearchReport | null;
  critique: CritiqueReport | null;
  cancelled?: boolean;
}
