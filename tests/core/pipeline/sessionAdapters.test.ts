import { describe, expect, it } from 'vitest';

import {
  extractSessionError,
  extractSessionReport,
  toDiscoveryTaskSession,
  toResearchSessionSummary,
} from '../../../src/core/pipeline/sessionAdapters';
import type { PipelineSession } from '../../../src/core/pipeline/types';

function buildSession(overrides: Partial<PipelineSession> = {}): PipelineSession {
  return {
    sessionId: 'research-task-1',
    pipelineType: 'research-task',
    question: 'What is retrieval-augmented generation?',
    status: 'completed',
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

describe('sessionAdapters', () => {
  it('extracts report from session.result.data.report', () => {
    const report = { fullContent: 'final report', summary: 'summary' };
    const session = buildSession({
      result: {
        sessionId: 'research-task-1',
        pipelineType: 'research-task',
        data: { report },
        completedAt: 3,
      },
    });

    expect(extractSessionReport(session)).toEqual(report);
  });

  it('prefers explicit session.error and falls back to result.data.error', () => {
    const explicitError = buildSession({
      error: 'session-level failure',
      result: {
        sessionId: 'research-task-1',
        pipelineType: 'research-task',
        data: { error: 'result-level failure' },
        completedAt: 3,
      },
    });
    const fallbackError = buildSession({
      error: undefined,
      result: {
        sessionId: 'research-task-1',
        pipelineType: 'research-task',
        data: { error: 'result-level failure' },
        completedAt: 3,
      },
    });

    expect(extractSessionError(explicitError)).toBe('session-level failure');
    expect(extractSessionError(fallbackError)).toBe('result-level failure');
  });

  it('maps research session summaries with lifted config and report fields', () => {
    const report = { fullContent: 'final report' };
    const session = buildSession({
      outputCollectionId: 123,
      config: {
        question: 'What is retrieval-augmented generation?',
        scope: '2023-2025',
        collectionId: 456,
        params: {
          topicName: 'RAG',
          keywords: ['retrieval', 'generation'],
          field: 'NLP',
          parentDomainId: 'domain-1',
          parentDomainName: 'LLM Systems',
          addedToDomainId: 'domain-2',
        },
      } as any,
      result: {
        sessionId: 'research-task-1',
        pipelineType: 'research-task',
        data: { report },
        completedAt: 3,
      },
    });

    expect(toResearchSessionSummary(session)).toMatchObject({
      report,
      researchCollectionId: 123,
      topicName: 'RAG',
      keywords: ['retrieval', 'generation'],
      field: 'NLP',
      scope: '2023-2025',
      collectionId: 456,
      parentDomainId: 'domain-1',
      parentDomainName: 'LLM Systems',
      addedToDomainId: 'domain-2',
    });
  });

  it('maps discovery task sessions with persisted report and derived error', () => {
    const report = { fullContent: 'partial report' };
    const session = buildSession({
      status: 'paused',
      outputCollectionId: 789,
      result: {
        sessionId: 'research-task-1',
        pipelineType: 'research-task',
        data: { report, error: 'context limit reached' },
        completedAt: 3,
      },
    });

    expect(toDiscoveryTaskSession(session)).toEqual({
      sessionId: 'research-task-1',
      question: 'What is retrieval-augmented generation?',
      status: 'paused',
      createdAt: 1,
      updatedAt: 2,
      report,
      error: 'context limit reached',
      researchCollectionId: 789,
    });
  });
});
