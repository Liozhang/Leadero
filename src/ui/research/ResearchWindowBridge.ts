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
import { restoreUndefined, replaceUndefined } from '../../bridge/PostMessageBridge';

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
  'research-form-hint',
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
  // Delete & actions
  'research-delete-confirm', 'research-delete-cancel', 'research-delete-success',
  'research-open-collection', 'research-delete-session',
  // Shared time keys (used in TaskCard)
  'time-just-now', 'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
  // Shared UI components
  'error-boundary-message', 'error-boundary-retry',
  'markdown-loading', 'searchable-select-no-match',
];

/** Lazy-loaded ResearchOrchestrator singleton */
function getOrchestrator(): Promise<any> {
  return import('../../core/research/ResearchOrchestrator').then(m => m.default.getInstance());
}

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
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        this.handleRequest(data.method, payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      this.handleNotify(data.event, restoreUndefined(data.payload));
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
          result = await getOrchestrator().then(o => o.listSessions());
          break;
        }
        case 'research.getSession': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          result = await getOrchestrator().then(o => o.getSession(sid));
          break;
        }
        case 'research.start': {
          const orchestrator = await getOrchestrator();
          const config = payload || {};

          // Early reject if already running (synchronous check, no timeout risk)
          if (orchestrator.isRunning()) {
            this.sendNotifyToIframe('research.error', { error: 'already_running' });
            result = { rejected: true };
            break;
          }

          // Generate sessionId upfront so we can respond immediately
          const sessionId = orchestrator.generateSessionId();
          this.activeResearchSessionId = sessionId;

          // Respond immediately — don't block on the long-running research.
          // Progress and completion are pushed via notify events.
          this.sendResponse(id, { started: true, sessionId }, null, source);

          // Fire-and-forget: run research in background, handle result via notify
          orchestrator.startResearch(config, (event: any) => {
            if (event?.sessionId && !this.activeResearchSessionId) {
              this.activeResearchSessionId = event.sessionId;
            }
            this.sendNotifyToIframe('research.progress', event);
          }, sessionId).then((startResult: any) => {
            if (startResult?.paused || startResult?.cancelled) {
              this.activeResearchSessionId = null;
              this.sendNotifyToIframe('research.paused', { sessionId: startResult.sessionId });
            } else if (startResult?.report?.fullContent) {
              this.activeResearchSessionId = null;
              this.sendNotifyToIframe('research.completed', {
                sessionId: startResult.sessionId,
                report: startResult.report,
              });
            } else {
              this.activeResearchSessionId = null;
              this.sendNotifyToIframe('research.completed', {
                sessionId: startResult?.sessionId || sessionId,
              });
            }
          }).catch((e: any) => {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.error', { error: e.message || String(e) });
          });

          // Skip the unified sendResponse at the end of handleRequest
          return;
        }
        case 'research.cancel': {
          const sid = payload?.sessionId ?? this.activeResearchSessionId;
          if (!sid) { error = 'No active research session'; break; }
          this.activeResearchSessionId = null;
          await getOrchestrator().then(o => o.cancel(sid));
          // Notify UI to refresh session list (works for both active and ghost sessions)
          this.sendNotifyToIframe('research.paused', { sessionId: sid });
          result = { success: true };
          break;
        }
        case 'research.resume': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }

          const orchestrator = await getOrchestrator();

          // Early reject if already running
          if (orchestrator.isRunning()) {
            this.sendNotifyToIframe('research.error', { error: 'already_running' });
            result = { rejected: true };
            break;
          }

          this.activeResearchSessionId = sid;

          // Respond immediately — progress and completion pushed via notify
          this.sendResponse(id, { started: true, sessionId: sid }, null, source);

          // Fire-and-forget
          orchestrator.resumeResearch(sid, (event: any) => {
            this.sendNotifyToIframe('research.progress', event);
          }).then((resumeResult: any) => {
            if (resumeResult?.phaseStateLost) {
              this.activeResearchSessionId = null;
              this.sendNotifyToIframe('research.error', { error: 'phase_state_lost' });
            } else if (resumeResult?.cancelled || resumeResult?.paused) {
              this.activeResearchSessionId = null;
              this.sendNotifyToIframe('research.paused', { sessionId: sid });
            } else if (resumeResult?.report?.fullContent) {
              this.activeResearchSessionId = null;
              this.sendNotifyToIframe('research.completed', {
                sessionId: sid,
                report: resumeResult.report,
              });
            } else {
              this.activeResearchSessionId = null;
              this.sendNotifyToIframe('research.completed', { sessionId: sid });
            }
          }).catch((e: any) => {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.error', { error: e.message || String(e) });
          });

          return;
        }
        case 'research.deleteSession': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          await getOrchestrator().then(o => o.deleteSession(sid));
          result = { success: true };
          break;
        }
        case 'research.reconnect': {
          const orchestrator = await getOrchestrator();
          // Only report reconnected if truly running in memory (not a ghost session).
          // After initialize(), ghost sessions are marked 'paused', so this find()
          // should only match sessions that are actively running in this Zotero instance.
          if (orchestrator.isRunning()) {
            const sessions = await orchestrator.listSessions();
            const active = sessions.find((s: any) => s.status === 'executing');
            if (active) {
              this.activeResearchSessionId = active.sessionId;
              result = { reconnected: true, sessionId: active.sessionId };
              break;
            }
          }
          result = { reconnected: false };
          break;
        }
        case 'research.getReport': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          const session = await getOrchestrator().then(o => o.getSession(sid));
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
        case 'research.openCollection': {
          const collectionId = payload?.collectionId;
          if (!collectionId) { error = 'collectionId is required'; break; }
          const collection = (Zotero as any).Collections.get(collectionId);
          if (!collection) { error = 'Collection not found'; break; }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) {
            zoteroPane.collectionsView.selectCollection(collection.id);
          }
          result = { success: true };
          break;
        }
        case 'research.openItem': {
          const itemId = payload?.itemId;
          if (!itemId) { error = 'itemId is required'; break; }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) {
            zoteroPane.selectItems([itemId]);
          }
          result = { success: true };
          break;
        }
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          const api = buildLeaderoAPI();
          const localeMap: Record<string, string> = {};
          for (const key of RESEARCH_LOCALE_KEYS) {
            try { localeMap[key] = api.locale.getString(key); }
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
          payload: replaceUndefined(error
            ? { success: false, error }
            : { success: true, data: result }),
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
        { type: 'leadero-notify', event, payload: replaceUndefined(payload) },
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
