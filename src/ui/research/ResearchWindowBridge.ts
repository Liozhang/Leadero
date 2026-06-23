/**
 * ResearchWindowBridge - Communication bridge for Deep Research iframe.
 *
 * Simplified version of BrainWindowBridge, handles research API + locale routing.
 * Does NOT depend on chat sessions — research runs independently.
 * Protocol: request/response + notify (same as BrainWindowBridge).
 *
 * Delegates to PipelineEngine (research-task preset).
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
  'research-form-topic-name', 'research-form-topic-name-placeholder',
  'research-form-keywords', 'research-form-keywords-placeholder',
  'research-form-field', 'research-form-field-placeholder',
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
  'research-report-tab-report', 'research-report-tab-bibliography', 'research-report-tab-evidence-map',
  'research-report-copy', 'research-report-export', 'research-report-date',
  'research-report-empty', 'research-bibliography-empty',
  // Evidence Map tab
  'research-evidence-map-empty', 'research-evidence-map-stat-entries',
  'research-evidence-map-stat-linked', 'research-evidence-map-stat-contradictions',
  'research-evidence-map-contradictions-title', 'research-evidence-map-list-title',
  'research-evidence-map-untitled', 'research-evidence-map-warnings-title',
  // Semantic progress direction hints (ActiveResearchView)
  'research-direction-on_track', 'research-direction-exploring',
  'research-direction-narrowing', 'research-direction-stuck', 'research-direction-pivoting',
  'research-metric-evidence', 'research-metric-dimensions', 'research-metric-learnings',
  // Error
  'research-already-running',
  // Resume card
  'research-resume-title', 'research-resume', 'research-discard', 'research-start-new',
  'research-completed-phases',
  // Delete & actions
  'research-delete-confirm', 'research-delete-cancel', 'research-delete-success',
  'research-open-collection', 'research-delete-session',
  'research-retry',
  'research-close-hint',
  'research-warnings-title',
  'research-dash-notification-close',
  // Add to Following
  'research-add-to-following', 'research-add-to-following-pending',
  'research-add-to-following-success', 'research-following-open-hint',
  'research-merge-into-domain', 'research-merge-into-domain-pending',
  'research-merge-into-domain-success',
  // Copy & export feedback
  'copy-success', 'copy-failed',
  'research-export-empty', 'research-export-success', 'research-export-failed',
  // Shared time keys (used in TaskCard)
  'time-just-now', 'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
  // Shared UI components
  'error-boundary-message', 'error-boundary-retry',
  'markdown-loading', 'searchable-select-no-match',
];

/** Lazy-loaded PipelineEngine singleton */
function getEngine(): Promise<any> {
  return import('../../core/pipeline/PipelineEngine').then(m => m.default.getInstance());
}

/**
 * Adapt PipelineEngine progress events to the format expected by the Research Dashboard UI.
 * PipelineEngine emits: { stage, type, detail, pipelineType, sessionId, phase?, ...extra }
 * Research Dashboard expects: { stage: 'researching'|'done'|'error', type, detail, sessionId, ... }
 */
function adaptProgressEvent(event: any): any {
  // Map 'executing' → 'researching' (Dashboard only understands 'researching')
  if (event.stage === 'executing') {
    return { ...event, stage: 'researching' };
  }
  return event;
}

/**
 * Extract the ResearchReport from a PipelineResult.
 * PipelineResult.data.report contains the structured report (matching ResearchReport type).
 */
function extractReport(result: any): any {
  const report = result?.data?.report || null;
  if (report && result?.warnings?.length) {
    report.warnings = result.warnings;
  }
  return report;
}

export class ResearchWindowBridge {
  private iframeWindow: Window | null = null;
  private destroyed = false;
  private activeResearchSessionId: string | null = null;
  // Throttling for high-frequency research_progress events (detail/iteration).
  // Phase events are sent immediately; non-phase events are coalesced at 200ms
  // to prevent iframe postMessage flooding + excessive React re-renders.
  private progressThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingProgressEvent: any = null;

  initialize(win: Window): void {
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
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        try { this.handleNotify(data.event, payload); }
        catch (_e) { Zotero.debug('[Leadero] Research bridge handleNotify error: ' + _e); }
      }, 0);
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
          const engine = await getEngine();
          const sessions = await engine.listSessions('research-task');
          // Lift config-level fields (topicName, keywords, field, parentDomainId, etc.)
          // to top-level so React components can access them directly.
          result = (sessions as any[]).map((s: any) => ({
            ...s,
            topicName: s.config?.topicName,
            keywords: s.config?.keywords,
            field: s.config?.field,
            scope: s.config?.scope,
            collectionId: s.config?.collectionId,
            parentDomainId: s.config?.parentDomainId,
            parentDomainName: s.config?.parentDomainName,
            addedToDomainId: s.config?.addedToDomainId,
          }));
          break;
        }
        case 'research.getSession': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          const engine = await getEngine();
          result = await engine.getSession(sid);
          break;
        }
        case 'research.start': {
          const engine = await getEngine();
          const config = payload || {};

          // Early reject if already running
          if (engine.isRunning()) {
            this.sendNotifyToIframe('research.error', { error: 'already_running' });
            result = { rejected: true };
            break;
          }

          // Load preset lazily
          const { researchTaskPreset } = await import('../../core/pipeline/presets/research-task');

          // Generate sessionId upfront
          const sessionId = engine.generateSessionId('research-task');
          this.activeResearchSessionId = sessionId;

          // Respond immediately — progress and completion pushed via notify
          this.sendResponse(id, { started: true, sessionId }, null, source);

          // Fire-and-forget: run pipeline in background
          engine.startPipeline(researchTaskPreset, config, (event: any) => {
            if (event?.sessionId && !this.activeResearchSessionId) {
              this.activeResearchSessionId = event.sessionId;
            }
            this.sendNotifyToIframe('research.progress', adaptProgressEvent(event));
          }, sessionId).then((pipelineResult: any) => {
            this.activeResearchSessionId = null;
            const report = extractReport(pipelineResult);
            if (report?.fullContent) {
              this.sendNotifyToIframe('research.completed', {
                sessionId: pipelineResult.sessionId,
                report,
              });
            } else {
              this.sendNotifyToIframe('research.completed', {
                sessionId: pipelineResult?.sessionId || sessionId,
              });
            }
          }).catch((e: any) => {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.error', { sessionId, error: e.message || String(e) });
          });

          return; // Skip unified sendResponse
        }
        case 'research.cancel': {
          const sid = payload?.sessionId ?? this.activeResearchSessionId;
          if (!sid) { error = 'No active research session'; break; }
          this.activeResearchSessionId = null;
          const engine = await getEngine();
          await engine.cancel(sid);
          this.sendNotifyToIframe('research.paused', { sessionId: sid });
          result = { success: true };
          break;
        }
        case 'research.resume': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }

          const engine = await getEngine();

          if (engine.isRunning()) {
            this.sendNotifyToIframe('research.error', { error: 'already_running' });
            result = { rejected: true };
            break;
          }

          this.activeResearchSessionId = sid;

          // Respond immediately
          this.sendResponse(id, { started: true, sessionId: sid }, null, source);

          // Fire-and-forget
          engine.resumePipeline(sid, (event: any) => {
            this.sendNotifyToIframe('research.progress', adaptProgressEvent(event));
          }).then((pipelineResult: any) => {
            this.activeResearchSessionId = null;
            const report = extractReport(pipelineResult);
            if (report?.fullContent) {
              this.sendNotifyToIframe('research.completed', {
                sessionId: sid,
                report,
              });
            } else {
              this.sendNotifyToIframe('research.completed', { sessionId: sid });
            }
          }).catch((e: any) => {
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe('research.error', { sessionId: sid, error: e.message || String(e) });
          });

          return;
        }
        case 'research.deleteSession': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          const engine = await getEngine();
          await engine.deleteSession(sid);
          result = { success: true };
          break;
        }
        case 'research.reconnect': {
          const engine = await getEngine();
          if (engine.isRunning()) {
            const sessions = await engine.listSessions('research-task');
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
          const engine = await getEngine();
          const session = await engine.getSession(sid);
          // PipelineSession stores report as a top-level field (set by buildResult)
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
        case 'research.addToFollowing': {
          const sessionId = payload?.sessionId;
          if (!sessionId) { error = 'sessionId is required'; break; }
          try {
            const { default: store } = await import('../../core/discovery/DomainEntityStore');
            const topicName = payload?.topicName || `Research ${sessionId.slice(0, 8)}`;
            const keywords = payload?.keywords || [];
            const field = payload?.field || '';
            const scope = field ? field : '';
            const domain = await store.createDomain({
              name: topicName,
              seedKeywords: keywords,
              scope,
            });
            // Persist domainId back to session config so it survives refresh
            const engine = await getEngine();
            const session = await engine.getSession(sessionId);
            if (session?.config) {
              const { default: MemoryStore } = await import('../../core/memory/MemoryStore');
              const updatedConfig = { ...session.config, addedToDomainId: domain.id };
              await MemoryStore.create({
                id: `pipeline-${sessionId}`,
                soulId: 'pipeline-sessions',
                tier: 'facts',
                key: 'session',
                content: JSON.stringify({ ...session, config: updatedConfig }),
                timestamp: Date.now(),
              });
            }
            // Show Zotero progressWindow notification
            const api = buildLeaderoAPI();
            const headline = topicName;
            const body = api.locale.getString('research-add-to-following-success');
            const pw = (Zotero as any).getMainWindow?.()?.document?.defaultView;
            if (pw) {
              (pw as any).Zotero?.progressWindow?.({
                closeOnClick: true,
                headline,
                body,
              });
            }
            result = { success: true, domainId: domain.id };
          } catch (err: any) {
            error = err?.message || String(err);
          }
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
   *
   * High-frequency research_progress events (detail/iteration) are throttled
   * at 200ms to prevent iframe postMessage flooding + excessive React
   * re-renders. Phase events (type === 'phase') and all non-progress events
   * (error/paused/completed/etc.) are sent immediately to keep UI state
   * consistent.
   */
  private sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;

    const isThrottleable = event === 'research.progress'
      && payload?.type !== 'phase';

    if (isThrottleable) {
      this.pendingProgressEvent = payload;
      if (!this.progressThrottleTimer) {
        this.progressThrottleTimer = setTimeout(() => {
          this.progressThrottleTimer = null;
          const ev = this.pendingProgressEvent;
          this.pendingProgressEvent = null;
          if (ev) this.dispatchNotify('research.progress', ev);
        }, 200);
      }
      return;
    }

    this.dispatchNotify(event, payload);
  }

  private dispatchNotify(event: string, payload: any): void {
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
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    this.pendingProgressEvent = null;
    this.iframeWindow = null;
  }
}
