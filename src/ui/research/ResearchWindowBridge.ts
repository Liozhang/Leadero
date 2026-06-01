/**
 * ResearchWindowBridge - Communication bridge for Deep Research iframe.
 *
 * Simplified version of BrainWindowBridge, handles research API + locale routing.
 * Does NOT depend on chat sessions — research runs independently.
 * Protocol: request/response + notify (same as BrainWindowBridge).
 *
 * @module ui/research/ResearchWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';

/** All locale keys used by Research Dashboard React UI */
const RESEARCH_LOCALE_KEYS: string[] = [
  // Window title & nav
  'research-dash-title',
  // Filter tabs
  'research-filter-all', 'research-filter-running', 'research-filter-paused', 'research-filter-completed',
  // Task card
  'research-status-running', 'research-status-paused', 'research-status-completed', 'research-status-failed', 'research-status-cancelled',
  // Empty state
  'research-empty-title', 'research-empty-desc', 'research-empty-tip', 'research-empty-start',
  'research-no-sessions',
  // New form
  'research-form-question', 'research-form-question-placeholder',
  'research-form-scope', 'research-form-scope-placeholder',
  'research-form-collection', 'research-form-collection-all',
  'research-form-start', 'research-form-starting', 'research-form-cancel',
  // Progress
  'research-progress-title', 'research-tool-calls', 'research-cancel',
  'research-phase-exploration', 'research-phase-deep-dive', 'research-phase-outline',
  'research-phase-writing', 'research-phase-review',
  'research-dimensions-title', 'research-sections-title',
  'research-phase-label', 'research-dimension-label',
  // Report view
  'research-report-title', 'research-report-confidence',
  'research-report-tab-report', 'research-report-tab-bibliography', 'research-report-tab-evidence',
  'research-report-copy', 'research-report-export', 'research-report-date',
  'research-report-empty', 'research-bibliography-empty', 'research-evidence-empty',
  // Error
  'research-already-running',
  // Resume card
  'research-resume-title', 'research-resume', 'research-discard', 'research-start-new',
  'research-completed-phases',
  // Shared time keys (used in TaskCard)
  'time-just-now', 'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
];

export class ResearchWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private destroyed = false;
  private activeResearchSessionId: string | null = null;

  initialize(win: Window): void {
    this.win = win;
    (win as any).__researchBridge = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      setTimeout(() => {
        this.handleRequest(data.method, data.payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      this.handleNotify(data.event, data.payload);
    }
  }

  private async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'research.listSessions': {
          const RO = (await import('../../core/research/ResearchOrchestrator')) as any;
          result = await RO.default.getInstance().listSessions();
          break;
        }
        case 'research.getSession': {
          const RO1 = (await import('../../core/research/ResearchOrchestrator')) as any;
          result = await RO1.default.getInstance().getSession(payload?.id);
          break;
        }
        case 'research.start': {
          const RO2 = (await import('../../core/research/ResearchOrchestrator')) as any;
          const orchestrator = RO2.default.getInstance();
          const config = payload?.config || {};

          const startResult = await orchestrator.startResearch(config, (event: any) => {
            if (event?.sessionId && !this.activeResearchSessionId) {
              this.activeResearchSessionId = event.sessionId;
            }
            this.sendNotifyToIframe('research.progress', event);
          });

          if (startResult?.sessionId) {
            this.activeResearchSessionId = startResult.sessionId;
          }

          if (startResult?.rejected) {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.error', { error: 'already_running' });
            result = { rejected: true };
            break;
          }

          if (startResult?.paused || startResult?.cancelled) {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.paused', { sessionId: startResult.sessionId });
            result = { paused: true, sessionId: startResult.sessionId };
            break;
          }

          if (startResult?.report?.fullContent) {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.completed', {
              sessionId: startResult.sessionId,
              report: startResult.report,
            });
            result = { completed: true, sessionId: startResult.sessionId };
            break;
          }

          if (startResult?.phaseStateLost) {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.error', { error: 'phase_state_lost' });
            break;
          }

          // Normal completion without report content
          this.activeResearchSessionId = null;
          result = { completed: true };
          break;
        }
        case 'research.cancel': {
          const RO3 = (await import('../../core/research/ResearchOrchestrator')) as any;
          RO3.default.getInstance().cancel(this.activeResearchSessionId ?? undefined);
          result = { success: true };
          break;
        }
        case 'research.resume': {
          const RO4 = (await import('../../core/research/ResearchOrchestrator')) as any;
          const orchestrator = RO4.default.getInstance();
          const sessionId = payload?.sessionId;
          if (!sessionId) { error = 'sessionId is required'; break; }

          this.activeResearchSessionId = sessionId;

          const resumeResult = await orchestrator.resumeResearch(sessionId, (event: any) => {
            this.sendNotifyToIframe('research.progress', event);
          });

          if (resumeResult?.rejected) {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.error', { error: 'already_running' });
            result = { rejected: true };
            break;
          }

          if (resumeResult?.cancelled || resumeResult?.paused) {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.paused', { sessionId });
            result = { paused: true };
            break;
          }

          if (resumeResult?.report?.fullContent) {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.completed', {
              sessionId,
              report: resumeResult.report,
            });
            result = { completed: true };
            break;
          }

          this.activeResearchSessionId = null;
          result = { completed: true };
          break;
        }
        case 'research.deleteSession': {
          const RO5 = (await import('../../core/research/ResearchOrchestrator')) as any;
          await RO5.default.getInstance().deleteSession(payload?.id);
          result = { success: true };
          break;
        }
        case 'research.reconnect': {
          const RO6 = (await import('../../core/research/ResearchOrchestrator')) as any;
          const orchestrator = RO6.default.getInstance();
          // Find executing session
          const sessions = await orchestrator.listSessions();
          const active = sessions.find((s: any) => s.status === 'executing');
          if (active) {
            this.activeResearchSessionId = active.id;
            // TODO: setProgressCallback will be wired in Phase 4
            result = { reconnected: true, sessionId: active.id };
          } else {
            result = { reconnected: false };
          }
          break;
        }
        case 'research.getReport': {
          // Load report from session data + evidence notes
          const RO7 = (await import('../../core/research/ResearchOrchestrator')) as any;
          const session = await RO7.default.getInstance().getSession(payload?.sessionId);
          if (session?.report) {
            result = session.report;
          } else {
            result = null;
          }
          break;
        }
        case 'research.getCollections': {
          const cols = await (Zotero as any).Collections.getByLibrary(
            (Zotero as any).Libraries.userLibraryID,
          );
          result = (cols || []).map((c: any) => ({
            id: c.id,
            name: c.name,
            itemCount: c.getChildItems?.()?.length ?? 0,
            parentId: c.parentID ?? null,
          }));
          break;
        }
        case 'research.getSelectedItems': {
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (!zoteroPane) { result = []; break; }
          const items = zoteroPane.getSelectedItems();
          if (!items) { result = []; break; }
          result = items.map((item: any) => ({
            id: item.id,
            title: item.getField('title') || `#${item.id}`,
            creators: item.getField('creators') || '',
          }));
          break;
        }
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          const api2 = buildLeaderoAPI();
          const localeMap: Record<string, string> = {};
          for (const key of RESEARCH_LOCALE_KEYS) {
            try { localeMap[key] = api2.locale.getString(key); }
            catch { localeMap[key] = key; }
          }
          result = localeMap;
          break;
        }
        default:
          error = `Unknown research method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }

  private sendResponse(
    id: string | number,
    result: any,
    error: string | null,
    source: Window,
  ): void {
    if (this.destroyed) return;
    try {
      if (source.closed) return;
      source.postMessage(
        {
          type: 'leadero-res',
          id,
          payload: error
            ? { success: false, error }
            : { success: true, data: result },
        },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  private handleNotify(_event: string, _payload: any): void {
    // Fire-and-forget notifications from Research Dashboard
  }

  /**
   * Push a notification to the Research iframe via postMessage.
   */
  private sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    try {
      const target = this.iframeWindow;
      if (!target || (target as any).closed) return;
      target.postMessage(
        { type: 'leadero-notify', event, payload },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.win = null;
    this.iframeWindow = null;
  }
}
