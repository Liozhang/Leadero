import type { PipelineSession } from './types';

type SessionReport = PipelineSession['result'] extends { data?: { report?: infer T } }
  ? T
  : unknown;

export function extractSessionReport(session: PipelineSession | null | undefined): SessionReport | null {
  return (session?.result?.data as { report?: SessionReport } | undefined)?.report ?? null;
}

export function extractSessionError(session: PipelineSession | null | undefined): string | undefined {
  const resultError = session?.result?.data && typeof session.result.data === 'object'
    ? (session.result.data as { error?: unknown }).error
    : undefined;
  return session?.error || (typeof resultError === 'string' ? resultError : undefined);
}

export function toResearchSessionSummary(session: PipelineSession) {
  const params = session.config?.params as Record<string, any> | undefined;

  return {
    sessionId: session.sessionId,
    question: session.question,
    status: session.status,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    completedAt: session.completedAt,
    config: session.config,
    currentPhaseIndex: session.currentPhaseIndex,
    currentSubIndex: session.currentSubIndex,
    outputCollectionId: session.outputCollectionId,
    subCollectionId: session.subCollectionId,
    result: session.result,
    report: extractSessionReport(session),
    error: extractSessionError(session),
    researchCollectionId: session.outputCollectionId,
    topicName: params?.topicName,
    keywords: params?.keywords,
    field: params?.field,
    scope: session.config?.scope,
    collectionId: session.config?.collectionId,
    parentDomainId: params?.parentDomainId,
    parentDomainName: params?.parentDomainName,
    addedToDomainId: params?.addedToDomainId,
  };
}

export function toDiscoveryTaskSession(session: PipelineSession) {
  return {
    sessionId: session.sessionId,
    question: session.question,
    status: session.status,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    report: extractSessionReport(session),
    error: extractSessionError(session),
    researchCollectionId: session.outputCollectionId,
  };
}
