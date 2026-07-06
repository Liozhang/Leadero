/**
 * CrossDomainWindowBridge — Communication bridge for Cross-Domain Discovery iframe.
 *
 * Follows the BrainWindowBridge / DiscoveryWindowBridge pattern.
 * Handles cross-domain API + locale routing.
 * Protocol:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps { success, data/error })
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/cross-domain/CrossDomainWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { BaseWindowBridge, restoreUndefined } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';
import { CrossDomainEngine } from '../../core/crossdomain/CrossDomainEngine';
import { CrossDomainStore } from '../../core/crossdomain/CrossDomainStore';
import { generateId } from '../../core/utils/id';

const cdEngine = CrossDomainEngine.getInstance();
const cdStore = CrossDomainStore.getInstance();

export class CrossDomainWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'crossDomainBridge');
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'crossDomain.createSession': {
          result = await cdEngine.createSession(
            payload?.problem || '',
            payload?.hints || {},
          );
          break;
        }
        case 'crossDomain.startAnalysis': {
          const sessionId = payload?.sessionId;
          if (!sessionId) {
            error = 'Missing sessionId';
            break;
          }

          // Run analysis in background, push progress events via notify
          setTimeout(async () => {
            try {
              const gen = cdEngine.runAnalysis(sessionId);
              for await (const progress of gen) {
                this.sendNotifyToIframe('cross-domain-progress', progress);
              }
              this.sendNotifyToIframe('cross-domain-complete', { sessionId });
            } catch (err: any) {
              this.sendNotifyToIframe('cross-domain-error', {
                error: err?.message || String(err),
              });
            }
          }, 0);

          result = { started: true };
          break;
        }
        case 'crossDomain.sendMessage': {
          // Wrap in { content } to match LeaderoAPI legacy shape — frontend reads response.content
          const discussResponse = await cdEngine.discuss(payload?.sessionId, payload?.content || '');
          result = { content: discussResponse };
          break;
        }
        case 'crossDomain.getSessions': {
          result = await cdStore.getSessions();
          break;
        }
        case 'crossDomain.getSessionHistory': {
          const sessionId = payload?.sessionId;
          const messages = await cdStore.getMessages(sessionId);
          result = messages;
          break;
        }
        case 'crossDomain.deleteSession': {
          await cdStore.deleteSession(payload?.sessionId);
          // Notify frontend to remove session from list (useCrossDomain subscribes to this event)
          this.sendNotifyToIframe('cross-domain-deleted', { sessionId: payload?.sessionId });
          result = { deleted: true };
          break;
        }
        case 'crossDomain.saveEntity': {
          const sessionId = payload?.sessionId;
          const candidateId = payload?.candidateId;
          const report = await cdStore.getReport(sessionId);
          if (!report) {
            error = 'Report not found';
            break;
          }
          const candidate = (report.candidates as any[]).find((c: any) => c.id === candidateId);
          if (!candidate) {
            error = 'Candidate not found';
            break;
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
          // Notify frontend to mark candidate as saved (useCrossDomain subscribes to this event)
          this.sendNotifyToIframe('cross-domain-entity-saved', { entityId, candidateId });
          result = { entityId };
          break;
        }
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }
        default:
          error = `Unknown crossDomain method: ${method}`;
      }
    } catch (e: any) {
      error = e?.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
