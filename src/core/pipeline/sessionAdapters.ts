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
  return {
    ...session,
    report: extractSessionReport(session),
    error: extractSessionError(session),
    pipelineType: session.pipelineType,
    researchCollectionId: session.outputCollectionId,
    topicName: session.config?.topicName,
    keywords: session.config?.keywords,
    field: session.config?.field,
    scope: session.config?.scope,
    collectionId: session.config?.collectionId,
    modelId: session.config?.modelId,
    parentDomainId: session.config?.parentDomainId,
    parentDomainName: session.config?.parentDomainName,
    addedToDomainId: session.config?.addedToDomainId,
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
