/**
 * Cross-domain discovery bridge handlers.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import type { BridgeContext } from './BridgeContext';
import { CrossDomainEngine } from '../../core/crossdomain/CrossDomainEngine';
import { CrossDomainStore } from '../../core/crossdomain/CrossDomainStore';
import { generateId } from '../../core/utils/id';

const cdEngine = CrossDomainEngine.getInstance();
const cdStore = CrossDomainStore.getInstance();

/** Handle crossDomain:createSession */
export async function handleCrossDomainCreateSession(ctx: BridgeContext, payload: any): Promise<void> {
  const [problem, hints] = payload as [string, Record<string, unknown>];
  const session = await cdEngine.createSession(problem, hints);
  ctx.notify('progress', { type: 'cross_domain_session_created', data: session });
}

/** Handle crossDomain:startAnalysis */
export async function handleCrossDomainStartAnalysis(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId] = payload as [string];

  // CLAUDE.md: async handler must use setTimeout to decouple Promise rejection from Gecko event handler
  setTimeout(async () => {
    try {
      const gen = cdEngine.runAnalysis(sessionId);
      for await (const progress of gen) {
        ctx.notify('progress', { type: 'cross_domain_progress', data: progress });
      }
      ctx.notify('progress', { type: 'cross_domain_complete', data: { sessionId } });
    } catch (error) {
      ctx.notify('progress', {
        type: 'cross_domain_error',
        data: { sessionId, error: error instanceof Error ? error.message : String(error) },
      });
    }
  }, 0);
}

/** Handle crossDomain:sendMessage */
export async function handleCrossDomainSendMessage(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId, content] = payload as [string, string];
  const response = await cdEngine.discuss(sessionId, content);
  ctx.notify('progress', { type: 'cross_domain_message', data: { sessionId, content: response } });
}

/** Handle crossDomain:getSessions */
export async function handleCrossDomainGetSessions(ctx: BridgeContext, _payload: any): Promise<void> {
  const sessions = await cdStore.getSessions();
  ctx.notify('progress', { type: 'cross_domain_sessions', data: sessions });
}

/** Handle crossDomain:getSessionHistory */
export async function handleCrossDomainGetSessionHistory(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId] = payload as [string];
  const messages = await cdStore.getMessages(sessionId);
  ctx.notify('progress', { type: 'cross_domain_history', data: { sessionId, messages } });
}

/** Handle crossDomain:deleteSession */
export async function handleCrossDomainDeleteSession(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId] = payload as [string];
  await cdStore.deleteSession(sessionId);
  ctx.notify('progress', { type: 'cross_domain_deleted', data: { sessionId } });
}

/** Handle crossDomain:saveEntity */
export async function handleCrossDomainSaveEntity(ctx: BridgeContext, payload: any): Promise<void> {
  const [sessionId, candidateId] = payload as [string, string];
  const report = await cdStore.getReport(sessionId);
  if (!report) {
    ctx.notify('progress', { type: 'cross_domain_error', data: { error: 'Report not found' } });
    return;
  }
  const candidate = (report.candidates as any[]).find((c: any) => c.id === candidateId);
  if (!candidate) {
    ctx.notify('progress', { type: 'cross_domain_error', data: { error: 'Candidate not found' } });
    return;
  }
  const entityId = generateId('cde');
  await cdStore.createEntity({
    id: entityId, sessionId, name: candidate.name,
    domain: candidate.sourceDomain, type: 'method',
    description: candidate.coreIdea,
    conceptTags: (report.problemStructure as any).conceptTags ?? [],
    relatedDomains: [candidate.sourceDomain],
    references: candidate.references ?? [],
  });
  ctx.notify('progress', { type: 'cross_domain_entity_saved', data: { entityId, candidateId } });
}
