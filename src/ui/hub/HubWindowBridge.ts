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

  initialize(win: Window): void {
    super.initialize(win, 'hubBridge');  // 暴露 win.__hubBridge
  }

  /** Override: throttle non-phase research.progress events at 200ms（同 ResearchWindowBridge） */
  override sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    const isThrottleable = event === 'research.progress'
      && payload?.type !== 'phase';
    this.throttleNotify(event, payload, isThrottleable);
  }

  destroy(): void {
    if (this._profileAbortController) {
      this._profileAbortController.aborted = true;
      this._profileAbortController = null;
    }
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
        default:
          error = `Unknown hub method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
