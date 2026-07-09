/**
 * HubWindowBridge — Hub 窗口的 host 侧 Bridge。
 * P1 仅 handle locale.getAll（i18n 必需）。
 * P2-P5 各功能接入时，在此 switch 内追加对应方法 handler（聚合各现有 Bridge 的方法）。
 *
 * 模式参考：src/ui/tracking/TrackingWindowBridge.ts
 */
import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';
import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import {
  extractSessionReport,
  toResearchSessionSummary,
} from '../../core/pipeline/sessionAdapters';
import type { TrackedItem } from '../../core/tracking/types';
import { getString } from '../../utils/locale';
import type { FluentMessageId } from '../../../typings/i10n';
import academicSearch from '../../core/tool/builtin/handlers/academic-search/index';
import type { ImportResult } from '../../types/literatureSearch';

const { callSearchAPI, deduplicateArticles, importArticle: doImportArticle } = academicSearch;

interface EnrichedTrackedItem {
  itemId: number;
  title: string;
  itemType: string;
  url: string;
  mode: 'active' | 'passive';
  frequency: string;
  lastChecked: number;
  changeCount: number;
  unreadCount: number;
  weeklyChange?: number;
}

async function getItemInfo(itemId: number): Promise<{
  title: string;
  itemType: string;
  url: string;
} | null> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return null;
    return {
      title: (item.getField?.('title') as string) || '',
      itemType: (item as any).itemType || '',
      url: (item.getField?.('url') as string) || '',
    };
  } catch {
    return null;
  }
}

async function enrichTrack(track: TrackedItem): Promise<EnrichedTrackedItem> {
  const store = await import('../../core/tracking/TrackingStore');
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const [info, unread, weeklyChange] = await Promise.all([
    getItemInfo(track.itemId),
    store.countUnreadEvents(track.itemId),
    store.countEventsInTimeRange(track.itemId, sevenDaysAgo, Date.now()),
  ]);
  return {
    itemId: track.itemId,
    title: info?.title || '(missing)',
    itemType: info?.itemType || '(unknown)',
    url: info?.url || '',
    mode: track.monitoringMode,
    frequency: track.frequency,
    lastChecked: track.lastChecked,
    changeCount: track.changeCount,
    unreadCount: unread,
    weeklyChange,
  };
}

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

export class HubWindowBridge extends BaseWindowBridge {
  private activeResearchSessionId: string | null = null;
  private usageStore: any = null;
  private _profileAbortController: { aborted: boolean } | null = null;
  private buildGeneration = 0;
  private cancelGeneration = -1;
  private _searchAbortSignal: { aborted: boolean } | null = null;

  initialize(win: Window): void {
    super.initialize(win, 'hubBridge');  // 暴露 win.__hubBridge
  }

  /** Override: throttle non-phase research.progress + semantic build/scan progress at 200ms */
  override sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    const isThrottleable =
      (event === 'research.progress' && payload?.type !== 'phase') ||
      event === 'semantic.buildProgress' ||
      event === 'semantic.scanProgress';
    this.throttleNotify(event, payload, isThrottleable);
  }

  destroy(): void {
    if (this._profileAbortController) {
      this._profileAbortController.aborted = true;
      this._profileAbortController = null;
    }
    if (this._searchAbortSignal) {
      this._searchAbortSignal.aborted = true;
      this._searchAbortSignal = null;
    }
    this.cancelGeneration = this.buildGeneration;
    this.destroyThrottle();
    super.destroy();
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
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }

        // === 图谱（P2：聚合 Brain/PaperGraph/Discovery） ===
        case 'brain.getNetwork': {
          const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
          result = await relationBuilder.expandNetwork(
            payload?.seedConcepts || [],
            payload?.depth ?? 2,
            payload?.maxNodes ?? 30,
          );
          break;
        }
        case 'citation.buildGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          result = await builder.buildGraph(payload?.itemId, payload?.depth ?? 2);
          break;
        }
        case 'discovery.getEntityGraph': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.getEntityGraph(payload?.domainId, payload?.entityType);
          break;
        }

        // === 研究（P3：聚合 ResearchWindowBridge） ===
        case 'research.listSessions': {
          const engine = await getEngine();
          const sessions = await engine.listSessions('research-task');
          result = (sessions as any[]).map(toResearchSessionSummary);
          break;
        }
        case 'research.getSession': {
          const sid = payload?.sessionId;
          if (!sid) { error = 'sessionId is required'; break; }
          const engine = await getEngine();
          const session = await engine.getSession(sid);
          result = session ? toResearchSessionSummary(session) : null;
          break;
        }
        case 'research.start': {
          const engine = await getEngine();
          const config = payload || {};

          // Early reject if already running
          if (engine.isRunning()) {
            this.sendNotifyToIframe('research.error', { sessionId: this.activeResearchSessionId, error: 'already_running' });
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

            // C2: detect pipeline failure — engine catch returns rejected: true
            // or data.error for runtime errors. Emit research.error (not completed).
            if (pipelineResult?.rejected || pipelineResult?.data?.error) {
              this.sendNotifyToIframe('research.error', {
                sessionId: pipelineResult?.sessionId || sessionId,
                error: pipelineResult?.data?.error || 'Pipeline failed (no error detail)',
              });
              return;
            }

            const report = extractReport(pipelineResult);
            if (report?.fullContent) {
              this.sendNotifyToIframe('research.completed', {
                sessionId: pipelineResult.sessionId,
                report,
              });
            } else {
              // I2: no report + no error = pauseAfter triggered (phase with pauseAfter
              // returned early) or empty result. Emit paused so UI doesn't show empty completed.
              this.sendNotifyToIframe('research.paused', {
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
            this.sendNotifyToIframe('research.error', { sessionId: this.activeResearchSessionId, error: 'already_running' });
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

            // C2: detect resume failure (same as startPipeline)
            if (pipelineResult?.rejected || pipelineResult?.data?.error) {
              this.sendNotifyToIframe('research.error', {
                sessionId: sid,
                error: pipelineResult?.data?.error || 'Resume failed (no error detail)',
              });
              return;
            }

            const report = extractReport(pipelineResult);
            if (report?.fullContent) {
              this.sendNotifyToIframe('research.completed', {
                sessionId: sid,
                report,
              });
            } else {
              // I2: no report = pauseAfter triggered again or empty
              this.sendNotifyToIframe('research.paused', { sessionId: sid });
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
          result = extractSessionReport(session);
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
            // Reparent research collection under domain collection
            if (domain.collection_id && payload?.researchCollectionId) {
              try {
                const researchCol = Zotero.Collections.get(payload.researchCollectionId);
                if (researchCol) {
                  researchCol.parentID = domain.collection_id;
                  await researchCol.saveTx();
                }
              } catch {
                // reparent 失败非致命：collection 已创建，仅未挂到 domain 下，不中断 addToFollowing 主流程
              }
            }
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

        // === 统计（P4a：聚合 UsageWindowBridge） ===
        case 'usage.getHeatmap': {
          if (!this.usageStore) {
            const { default: store } = await import('../../core/ai/TokenUsageStore');
            await store.initialize();
            this.usageStore = store;
          }
          result = await this.usageStore.getHeatmapData();
          break;
        }
        case 'usage.getStats': {
          if (!this.usageStore) {
            const { default: store } = await import('../../core/ai/TokenUsageStore');
            await store.initialize();
            this.usageStore = store;
          }
          result = await this.usageStore.getStats(payload);
          break;
        }
        case 'usage.getItemNames': {
          const ids: number[] = payload?.ids || [];
          const names: Record<number, string> = {};
          for (const id of ids) {
            try {
              const item = await Zotero.Items.getAsync(id);
              if (item) names[id] = item.getField('title') || `#${id}`;
            } catch { names[id] = `#${id}`; }
          }
          result = names;
          break;
        }
        case 'usage.getCollectionNames': {
          const cids: number[] = payload?.ids || [];
          const cnames: Record<number, string> = {};
          for (const cid of cids) {
            try {
              const col = Zotero.Collections.get(cid);
              if (col) cnames[cid] = col.name || `#${cid}`;
            } catch { cnames[cid] = `#${cid}`; }
          }
          result = cnames;
          break;
        }
        case 'usage.getReadingStats': {
          const { default: readingTimeStore } = await import('../../core/reading/ReadingTimeStore');
          const filter: any = {};
          if (payload?.from) filter.from = payload.from;
          if (payload?.to) filter.to = payload.to;
          result = await readingTimeStore.getStats(filter);
          break;
        }
        case 'usage.getReadingHeatmap': {
          const { default: readingTimeStore } = await import('../../core/reading/ReadingTimeStore');
          result = await readingTimeStore.getHeatmapData();
          break;
        }
        case 'profile.getModel': {
          const { default: ProfileManager } = await import('../../core/memory/ProfileManager');
          result = await ProfileManager.getModel();
          break;
        }
        case 'profile.extract': {
          const { default: ProfileManager } = await import('../../core/memory/ProfileManager');
          // Simple abort signal (AbortController may not exist in XUL context)
          this._profileAbortController = { aborted: false };
          const signal = this._profileAbortController;
          const onProgress = (phase: string) => {
            if (this.destroyed || !this.iframeWindow) return;
            try {
              this.iframeWindow.postMessage({ type: 'leadero-profile-progress', phase }, '*');
            } catch { /* window closed */ }
          };
          try {
            result = await ProfileManager.buildFromAllSessions(signal as any, onProgress);
          } catch (e: any) {
            this._profileAbortController = null;
            if (e.name === 'AbortError') {
              result = { aborted: true };
            } else {
              throw e;
            }
          }
          this._profileAbortController = null;
          break;
        }
        case 'profile.abort': {
          if (this._profileAbortController) {
            this._profileAbortController.aborted = true;
            this._profileAbortController = null;
          }
          result = { aborted: true };
          break;
        }
        case 'profile.clear': {
          const { default: ProfileManager } = await import('../../core/memory/ProfileManager');
          await ProfileManager.clearProfile();
          result = { cleared: true };
          break;
        }

        // === 追踪（P4b：聚合 TrackingWindowBridge） ===
        case 'tracking.getTargets': {
          const { listAllTracks } = await import('../../core/tracking/TrackingStore');
          let tracks: TrackedItem[] = [];
          try {
            tracks = await Promise.race([
              listAllTracks(),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('DB query timed out')), 5000),
              ),
            ]);
          } catch {
            tracks = [];
          }
          result = await Promise.all(tracks.map(enrichTrack));
          break;
        }
        case 'tracking.removeTarget': {
          const itemId = Number(payload?.id ?? payload?.itemId);
          if (!itemId) { error = 'removeTarget: missing itemId'; break; }
          const { ChangeTracker } = await import('../../core/tracking/ChangeTracker');
          const ok = await ChangeTracker.untrackItem(itemId);
          result = { deleted: ok };
          if (!ok) error = 'removeTarget: track not found';
          break;
        }
        case 'tracking.toggleTarget': {
          const itemId = Number(payload?.id ?? payload?.itemId);
          if (!itemId) { error = 'toggleTarget: missing itemId'; break; }
          const mode = payload?.enabled === false ? 'passive' : 'active';
          const { ChangeTracker } = await import('../../core/tracking/ChangeTracker');
          result = await ChangeTracker.toggleMode(itemId, mode);
          break;
        }
        case 'tracking.getEvents': {
          const itemId = Number(payload?.targetId ?? payload?.itemId);
          if (!itemId) { error = 'getEvents: missing itemId'; break; }
          const { listEvents, countEvents } = await import('../../core/tracking/TrackingStore');
          const pageSize = Math.max(1, payload?.pageSize ?? payload?.limit ?? 50);
          const page = Math.max(1, payload?.page ?? 1);
          const offset = (page - 1) * pageSize;
          const [list, total] = await Promise.all([
            listEvents({ itemId, limit: pageSize, offset }),
            countEvents(itemId),
          ]);
          result = { items: list, events: list, total };
          break;
        }
        case 'tracking.getAllEvents': {
          const { listEvents, countEvents } = await import('../../core/tracking/TrackingStore');
          const pageSize = Math.max(1, payload?.pageSize ?? payload?.limit ?? 50);
          const page = Math.max(1, payload?.page ?? 1);
          const offset = (page - 1) * pageSize;
          const [list, total] = await Promise.all([
            listEvents({
              limit: pageSize,
              offset,
              ...(payload?.unreadOnly ? { unreadOnly: true } : {}),
            }),
            countEvents(),
          ]);
          result = { items: list, events: list, total };
          break;
        }
        case 'tracking.markEventRead': {
          if (!payload?.eventId) { error = 'markEventRead: missing eventId'; break; }
          const { markEventRead } = await import('../../core/tracking/TrackingStore');
          await markEventRead(payload.eventId);
          result = { updated: true };
          break;
        }
        case 'tracking.getUnreadCount': {
          const itemId = Number(payload?.trackId ?? payload?.itemId);
          const { countUnreadEvents } = await import('../../core/tracking/TrackingStore');
          result = await countUnreadEvents(itemId || undefined);
          break;
        }
        case 'tracking.checkNow': {
          const itemId = Number(payload?.targetId ?? payload?.itemId);
          if (!itemId) { error = 'checkNow: missing itemId'; break; }
          const { ChangeTracker } = await import('../../core/tracking/ChangeTracker');
          // Respond immediately, fire-and-forget check
          result = { started: true };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              await ChangeTracker.checkItem(itemId, { manual: true });
              this.sendNotifyToIframe('tracking.checkComplete', {
                itemId,
              });
            } catch (e: any) {
              this.sendNotifyToIframe('tracking.checkError', {
                itemId,
                error: e?.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === 搜索（P4c：聚合 SemanticWindowBridge + LiteratureSearchWindowBridge） ===
        case 'semantic.search': {
          if (!payload?.query) { error = 'semantic.search: missing query'; break; }
          const { default: SemanticSearch } = await import('../../core/search/SemanticSearch');
          const threshold = payload.threshold ?? 0.75;
          const limit = payload.limit ?? 10;
          const useFullText = payload.fulltext ?? false;

          if (useFullText) {
            result = await SemanticSearch.searchFullText(payload.query, {
              threshold,
              limit,
              sectionCategory: payload.sectionCategory,
            });
          } else {
            result = await SemanticSearch.searchByQuery(payload.query, { threshold, limit });
          }
          break;
        }

        case 'semantic.findSimilar': {
          // Auto-detect selected item from Zotero pane if itemID not provided
          let itemID = payload?.itemID;
          if (!itemID) {
            // In a standalone XUL window getActiveZoteroPane() can legitimately
            // return null (no main pane attached). Surface a translated message
            // rather than the raw i10n key so the user sees a real sentence.
            const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
            if (!zoteroPane) {
              error = getString('semantic-no-active-pane' as FluentMessageId);
              break;
            }
            const selected = zoteroPane.getSelectedItems?.() ?? [];
            if (selected.length === 0) {
              error = getString('common-no-selection' as FluentMessageId);
              break;
            }
            itemID = selected[0].id;
          }
          const { default: SS } = await import('../../core/search/SemanticSearch');
          result = await SS.findSimilarItems(itemID, {
            threshold: payload.threshold ?? 0.80,
            limit: payload.limit ?? 10,
          });
          break;
        }

        case 'semantic.scanDuplicates': {
          const { default: SS2 } = await import('../../core/search/SemanticSearch');
          // Respond immediately, fire-and-forget with progress notifications
          result = { started: true };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              const duplicates = await SS2.scanLibraryForDuplicates(
                payload?.threshold ?? 0.90,
                (current: number, total: number) => {
                  this.sendNotifyToIframe('semantic.scanProgress', { current, total });
                },
              );
              // Map DuplicateResult.reason → DuplicateGroup.title so the React
              // DuplicatesTab can render the group heading. SemanticSearch fills
              // `reason` with the item's display name (see scanLibraryForDuplicates),
              // which is exactly what the UI wants in `title`.
              const mapped = duplicates.map((d: { itemID: number; duplicateIDs: number[]; confidence: number; reason: string }) => ({
                itemID: d.itemID,
                duplicateIDs: d.duplicateIDs,
                confidence: d.confidence,
                title: d.reason,
              }));
              this.sendNotifyToIframe('semantic.scanComplete', { results: mapped });
            } catch (e: any) {
              this.sendNotifyToIframe('semantic.scanError', {
                error: e.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === Full-Text Index ===
        case 'semantic.buildIndex': {
          const PdfChunkIndexer = await import('../../core/search/PdfChunkIndexer');
          // Respond immediately — progress via notify
          result = { started: true };
          this.sendResponse(id, result, null, source);

          // Starting a new build supersedes any prior in-flight build: bumping
          // buildGeneration makes the older build's shouldCancel closure evaluate
          // true (its captured gen is now less than cancelGeneration).
          const myGen = ++this.buildGeneration;
          this.cancelGeneration = myGen - 1;

          (async () => {
            try {
              const buildResult = await PdfChunkIndexer.default.buildFullLibraryIndex(
                (p: { current: number; total: number }) => {
                  this.sendNotifyToIframe('semantic.buildProgress', {
                    current: p.current,
                    total: p.total,
                  });
                },
                () => this.cancelGeneration >= myGen || this.destroyed,
              );

              const failedDetails = (buildResult.skippedDetails ?? []).filter(
                (d: { reason: string }) => d.reason.startsWith('error:'),
              );
              const failedList =
                failedDetails.length > 0
                  ? failedDetails
                      .slice(0, 5)
                      .map((d: { itemId: number; reason: string }) =>
                        `  • Item ${d.itemId}: ${d.reason.slice(0, 80)}`,
                      )
                      .join('\n') +
                    (failedDetails.length > 5
                      ? `\n  • … and ${failedDetails.length - 5} more`
                      : '')
                  : '';

              this.sendNotifyToIframe('semantic.buildComplete', {
                processed: buildResult.processed,
                skipped: buildResult.skipped,
                errors: buildResult.errors,
                failedList,
              });
            } catch (e: any) {
              this.sendNotifyToIframe('semantic.buildError', {
                error: e.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        case 'semantic.cancelBuild': {
          // Cancel any active build by bumping the cancel marker past the
          // current generation. Builds started after this point get a fresh,
          // higher generation and are unaffected.
          this.cancelGeneration = this.buildGeneration;
          result = { cancelled: true };
          break;
        }

        case 'semantic.rebuildIndex': {
          const { default: EM } = await import('../../core/ai/EmbeddingsManager');
          const PdfChunkStore = await import('../../core/search/PdfChunkStore');
          const PdfChunkIndexer2 = await import('../../core/search/PdfChunkIndexer');
          const model = EM.getModelInfo().name;

          try {
            const rows = await Zotero.DB.queryAsync(
              `SELECT DISTINCT model FROM leadero_pdf_chunks WHERE model != ?`,
              [model],
            );
            for (const r of rows || []) {
              await PdfChunkStore.default.deleteChunksByModel(r.model);
            }
          } catch {
            /* cleanup failed — non-fatal */
          }

          // Respond immediately, progress via notify
          result = { started: true };
          this.sendResponse(id, result, null, source);

          // Same supersede semantics as buildIndex.
          const myGen = ++this.buildGeneration;
          this.cancelGeneration = myGen - 1;

          (async () => {
            try {
              const buildResult = await PdfChunkIndexer2.default.buildFullLibraryIndex(
                (p: { current: number; total: number }) => {
                  this.sendNotifyToIframe('semantic.buildProgress', {
                    current: p.current,
                    total: p.total,
                  });
                },
                () => this.cancelGeneration >= myGen || this.destroyed,
              );

              const failedDetails = (buildResult.skippedDetails ?? []).filter(
                (d: { reason: string }) => d.reason.startsWith('error:'),
              );
              const failedList =
                failedDetails.length > 0
                  ? failedDetails
                      .slice(0, 5)
                      .map((d: { itemId: number; reason: string }) =>
                        `  • Item ${d.itemId}: ${d.reason.slice(0, 80)}`,
                      )
                      .join('\n') +
                    (failedDetails.length > 5
                      ? `\n  • … and ${failedDetails.length - 5} more`
                      : '')
                  : '';

              this.sendNotifyToIframe('semantic.buildComplete', {
                processed: buildResult.processed,
                skipped: buildResult.skipped,
                errors: buildResult.errors,
                failedList,
              });
            } catch (e: any) {
              this.sendNotifyToIframe('semantic.buildError', {
                error: e.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === Model Info ===
        case 'semantic.getModelInfo': {
          const { default: EM2 } = await import('../../core/ai/EmbeddingsManager');
          const PdfChunkStore2 = await import('../../core/search/PdfChunkStore');
          const info = EM2.getModelInfo();
          const hasStale = await PdfChunkStore2.default.hasStaleChunks(info.name);
          result = { ...info, hasStaleChunks: hasStale };
          break;
        }

        // === Index Status ===
        // Returns { metadataCount, chunkCount } so the Dashboard can show an
        // onboarding card when no index exists yet. Without this the UI cannot
        // tell "no index" apart from "no results" and silently shows an empty
        // state with no guidance.
        case 'semantic.getIndexStatus': {
          const { default: EM3 } = await import('../../core/ai/EmbeddingsManager');
          const PdfChunkStore3 = await import('../../core/search/PdfChunkStore');
          const EmbeddingStore3 = await import('../../core/search/EmbeddingStore');
          const modelName = EM3.getModelInfo().name;
          const [metadataCount, chunkCount] = await Promise.all([
            EmbeddingStore3.default.getEmbeddingCount(modelName),
            PdfChunkStore3.default.countChunks(modelName),
          ]);
          result = { metadataCount, chunkCount };
          break;
        }

        // === Open Item in Zotero ===
        case 'semantic.openItem': {
          if (!payload?.itemID) { error = 'semantic.openItem: missing itemID'; break; }
          const item = Zotero.Items.get(payload.itemID);
          if (!item) { error = 'Item not found'; break; }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) {
            zoteroPane.selectItems([payload.itemID]);
          }
          result = { opened: true };
          break;
        }

        // === Literature Search ===
        case 'literature.search': {
          if (!payload?.query) { error = 'literature.search: missing query'; break; }

          const maxResults = payload.maxResults ?? 20;

          // Search each requested source (or all if none specified)
          const sources = payload.sources || [
            'openalex', 'semantic-scholar', 'crossref', 'arxiv',
            'biorxiv', 'core', 'europe-pmc', 'pubmed'
          ];

          // Per-request abort signal so literature.searchCancel can break
          // the source loop early. Captured into `signal` so a cancel
          // handler setting this._searchAbortSignal.aborted = true is
          // observed even if a new search overwrites the field.
          this._searchAbortSignal = { aborted: false };
          const signal = this._searchAbortSignal;

          const allArticles: any[] = [];
          for (const src of sources) {
            if (signal.aborted) break;
            try {
              const resp = await callSearchAPI(src, payload.query, payload.year, maxResults, {
                author: payload.author,
                journal: payload.journal,
                sort: payload.sort || 'relevance',
              });
              if (resp?.articles) {
                allArticles.push(...resp.articles);
              }
            } catch { /* skip failed source */ }
          }

          this._searchAbortSignal = null;

          if (signal.aborted) {
            result = { aborted: true };
            break;
          }

          // Deduplicate by DOI, then title
          const deduped = deduplicateArticles(allArticles);

          // Map to UI-friendly format
          result = deduped.slice(0, maxResults).map((a: any) => ({
            title: a.title || '',
            authors: a.authors || '',
            journal: a.journal || '',
            year: a.year || '',
            doi: a.doi || '',
            citationCount: a.citationCount ?? a.citations ?? 0,
            pdfUrl: a.pdfUrl || a.pdf_url || '',
            isOpenAccess: a.isOpenAccess || a.openAccess || false,
            abstract: a.abstract || '',
            source: a.source || '',
          }));
          break;
        }
        case 'literature.searchCancel': {
          if (this._searchAbortSignal) {
            this._searchAbortSignal.aborted = true;
            this._searchAbortSignal = null;
          }
          result = { cancelled: true };
          break;
        }

        case 'literature.import': {
          if (!payload?.identifiers || !Array.isArray(payload.identifiers) || payload.identifiers.length === 0) {
            error = 'literature.import: missing identifiers array'; break;
          }

          // Single batched call: doImportArticle already iterates identifiers
          // internally and returns { total, succeeded, failed, results } in
          // the same order as the input. The previous per-identifier loop
          // caused N redundant round-trips. We map results back to
          // ImportResult[] to preserve the UI's positional mapping contract.
          //
          // Note: do NOT filter empty identifiers here — that would shorten
          // the input array, misalign result indices, and cause the UI to
          // map ImportResults to the wrong articles. doImportArticle already
          // emits a per-identifier failure entry for empty ids.
          const identifiers: string[] = payload.identifiers.map((id: unknown) => String(id));
          const importResults: ImportResult[] = [];

          // Resolve the user's currently selected collection so imported
          // items land there instead of My Library root. Zotero pane may be
          // null (window not active, startup); fall back to root in that case.
          let collectionId: number | undefined;
          try {
            const pane = Zotero.getActiveZoteroPane?.();
            const selected = pane?.getSelectedCollectionID?.();
            if (typeof selected === 'number' && selected > 0) {
              collectionId = selected;
            }
          } catch { /* pane not ready — fall back to My Library root */ }

          try {
            const r = await doImportArticle({
              identifiers,
              type: payload.type,
              collectionId,
            });
            for (const itemResult of r.results ?? []) {
              importResults.push({
                success: itemResult?.success || false,
                itemId: itemResult?.itemId,
                title: itemResult?.title || itemResult?.identifier || '',
                error: itemResult?.error,
                imported: itemResult?.imported || false,
              });
            }
          } catch (e: any) {
            // Whole-batch failure: mark each identifier as failed so the UI's
            // positional forEach still gets one ImportResult per identifier.
            for (const id of identifiers) {
              importResults.push({
                success: false,
                title: id,
                error: e.message || String(e),
                imported: false,
              });
            }
          }
          result = importResults;
          break;
        }

        case 'literature.translate': {
          // Reuse LeaderoAPI.translate.translateText (same instance used for
          // locale.getString). Provider routing, maxChars, model config inherited.
          if (!payload?.text || typeof payload.text !== 'string') {
            error = 'literature.translate: missing text';
            break;
          }
          try {
            const api = buildLeaderoAPI();
            result = await api.translate.translateText({
              text: payload.text,
              targetLanguage: payload.targetLanguage || Zotero.locale || 'zh-CN',
              sourceLanguage: payload.sourceLanguage,
            });
          } catch (e: any) {
            result = { success: false, error: e.message || String(e) };
          }
          break;
        }

        // === Discovery（P5：聚合 DiscoveryWindowBridge） ===
        case 'discovery.listDomains': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          try {
            result = await Promise.race([
              store.listDomains(),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('DB query timed out')), 5000),
              ),
            ]);
          } catch (dbErr: any) {
            // DB query failed or timed out — surface the error to the UI
            // rather than silently returning an empty list.
            error = dbErr?.message || 'Failed to load domains';
          }
          break;
        }

        case 'discovery.createDomain': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          const configPayload = {
            ...payload,
            config: JSON.stringify({
              cronEnabled: false,
              cronSchedule: '',
              miningMode: payload?.miningMode || 'deep-mining',
              followFrequency: payload?.followFrequency || 'manual',
            }),
          };
          result = await store.createDomain(configPayload);
          break;
        }

        case 'chat.open': {
          const chatWindowManager = (await import('../chat/ChatWindowManager')).default;
          chatWindowManager.openChat();
          result = { opened: true };
          break;
        }

        default:
          error = `Unknown hub method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
