/**
 * HubWindowBridge — Hub 窗口的 host 侧 Bridge。
 * 聚合全部功能（brain.*、lens.*、tracking、builder、pref、embedding、locale 等），
 * 通过 handleRequest switch 路由到具体 handler。
 *
 * 模式参考：src/ui/tracking/TrackingWindowBridge.ts
 */
import { BaseWindowBridge } from "../../bridge/BaseWindowBridge";
import { cancelPendingHealthCheck } from "../../bridge/hubPrefWriter";
import { getShortcutManager } from "../../bridge/shortcutBridge";
import { runFullLibraryBuild } from "../../core/search/runFullLibraryBuild";
import { buildLeaderoAPI } from "../../bridge/LeaderoAPI";
import { toResearchSessionSummary } from "../../core/pipeline/sessionAdapters";
import type { TrackedItem } from "../../core/tracking/types";
import { getString } from "../../utils/locale";
import type { FluentMessageId } from "../../../typings/i10n";
import academicSearch from "../../core/tool/builtin/handlers/academic-search/index";
import { toErrorMessage } from "../../utils/error";
import { withTimeout } from "../../utils/timeout";
import type { ImportResult } from "../../types/literatureSearch";
import { handleBrainMethod } from "../brain/brainHandlers";
import {
  listSessions as ppListSessions,
  getSession as ppGetSession,
  deleteSession as ppDeleteSession,
} from "../../core/pipeline/PipelinePersistence";

const {
  callSearchAPI,
  deduplicateArticles,
  importArticle: doImportArticle,
} = academicSearch;

interface EnrichedTrackedItem {
  itemId: number;
  title: string;
  itemType: string;
  url: string;
  mode: "active" | "passive";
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
      title: (item.getField?.("title") as string) || "",
      itemType: (item as any).itemType || "",
      url: (item.getField?.("url") as string) || "",
    };
  } catch {
    return null;
  }
}

async function enrichTrack(track: TrackedItem): Promise<EnrichedTrackedItem> {
  const store = await import("../../core/tracking/TrackingStore");
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const [info, unread, weeklyChange] = await Promise.all([
    getItemInfo(track.itemId),
    store.countUnreadEvents(track.itemId),
    store.countEventsInTimeRange(track.itemId, sevenDaysAgo, Date.now()),
  ]);
  return {
    itemId: track.itemId,
    title: info?.title || "(missing)",
    itemType: info?.itemType || "(unknown)",
    url: info?.url || "",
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
  return import("../../core/pipeline/PipelineEngine").then((m) =>
    m.default.getInstance(),
  );
}

/**
 * Adapt PipelineEngine progress events to the format expected by the Research Dashboard UI.
 * PipelineEngine emits: { stage, type, detail, pipelineType, sessionId, phase?, ...extra }
 * Research Dashboard expects: { stage: 'researching'|'done'|'error', type, detail, sessionId, ... }
 */
function adaptProgressEvent(event: any): any {
  // Map 'executing' → 'researching' (Dashboard only understands 'researching')
  if (event.stage === "executing") {
    return { ...event, stage: "researching" };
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
  private _searchAbortSignal: Map<number, { aborted: boolean }> | null = null;
  private _searchIdCounter = 0;
  // 同步守卫：防止 research.start / research.resume 在 engine.isRunning()
  // 异步检查通过后、startPipeline 真正占用 engine 前的 TOCTOU 窗口内被重复触发
  // （连点「开始」可能两次都通过 isRunning 检查，导致 activeResearchSessionId 被覆盖、
  // 两个 pipeline 并发推送 progress）。在 start/resume 入口同步置 true，所有出口清 false。
  private _researchInProgress = false;

  initialize(win: Window): void {
    super.initialize(win, "hubBridge"); // 暴露 win.__hubBridge
  }

  /**
   * 通知 Hub iframe 切换激活的功能标签。
   * 用于从外部（如 preferences 面板）打开 Hub 后直接跳转到指定标签。
   * Hub iframe 端（HubShell）监听 'hub.setActiveTab' notify 并调用 setFunc。
   *
   * @param tab 目标功能区（如 'brain'）；忽略 tab 时须设 openPalette
   * @param openPalette true=打开后唤起 ⌘K 命令面板而非直达某面板。
   *   用于让外部快捷键（如 Ctrl+Shift+Q 语义搜索）跳进一个 nav 里已移除的入口时，
   *   不再直扔面板，而是弹 palette 让用户看到去向。
   *
   * 因 openHub 后 iframe 可能尚未加载完成（iframeWindow 未设置），
   * 此方法会重试直到 iframe 就绪或超时（~3s）。
   */
  setActiveTab(tab: string, openPalette?: boolean): void {
    const payload: { tab?: string; openPalette?: boolean } = {};
    if (tab) payload.tab = tab;
    if (openPalette) payload.openPalette = true;
    const send = () => this.sendNotifyToIframe("hub.setActiveTab", payload);
    send(); // 立即尝试（覆盖 Hub 已打开的场景）
    // iframe 刚打开时 iframeWindow 尚未就绪，重试几次确保送达
    let attempts = 0;
    const retry = () => {
      if (this.destroyed || attempts++ >= 10) return;
      if (!(this as any).iframeWindow) {
        setTimeout(retry, 300);
      } else {
        send();
      }
    };
    setTimeout(retry, 300);
  }

  /** Override: throttle high-frequency progress events at 200ms.
   *  Includes brain.extractionProgress (per-paper during full-library extraction,
   *  thousands of events without throttling). */
  override sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    const isThrottleable =
      (event === "research.progress" && payload?.type !== "phase") ||
      event === "semantic.buildProgress" ||
      event === "semantic.scanProgress" ||
      event === "brain.extractionProgress";
    this.throttleNotify(event, payload, isThrottleable);
  }

  destroy(): void {
    if (this._profileAbortController) {
      this._profileAbortController.aborted = true;
      this._profileAbortController = null;
    }
    if (this._searchAbortSignal) {
      for (const s of this._searchAbortSignal.values()) {
        s.aborted = true;
      }
      this._searchAbortSignal.clear();
      this._searchAbortSignal = null;
    }
    this.cancelGeneration = this.buildGeneration;
    this.activeResearchSessionId = null;
    this._researchInProgress = false;
    // 清理 hubPrefWriter 挂起的 health check debounce timer，避免 Hub 关闭后
    // 500ms 触发无意义的 runAllTests 网络请求。
    cancelPendingHealthCheck();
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
      // === Brain / Lens 委托（前缀匹配） ===
      // brain.getNetwork 已在下方有专门 case（Graph concept 层），跳过委托让它走原有逻辑
      if (
        (method.startsWith("brain.") || method.startsWith("lens.")) &&
        method !== "brain.getNetwork"
      ) {
        const handled = await handleBrainMethod(
          method,
          payload,
          (evt: string, p: any) => this.sendNotifyToIframe(evt, p),
          (reqId: string | number, res: any, err: string | null) =>
            this.sendResponse(reqId, res, err, source),
          id,
        );
        if (handled.result?._earlyResponse) return;
        this.sendResponse(id, handled.result, handled.error, source);
        return;
      }

      switch (method) {
        case "hub.getHomeStats": {
          // Home 仪表盘聚合统计。并行拉取各数据源，返回真实计数字段。
          // stale 计算复用 FollowingPane 的 freqToDays 逻辑（daily=1/7days=7/
          // monthly=30/3months=90，manual 不判），避免前后端判定不一致。
          const [brainStats, sessions, domains] = await Promise.all([
            (await import("../../core/brain/AcademicBrainStore")).default
              .getStats()
              .catch(() => null),
            ppListSessions("research-task").catch(() => []),
            (await import("../../core/discovery/DomainEntityStore")).default
              .listDomains()
              .catch(() => []),
          ]);
          const activeResearchRuns = (sessions as any[]).filter(
            (s) => s?.status === "planning" || s?.status === "executing",
          ).length;
          // 内联 freqToDays（与 FollowingPane 保持一致）
          const freqDays = (freq?: string): number | null => {
            switch (freq) {
              case "daily":
                return 1;
              case "7days":
                return 7;
              case "monthly":
                return 30;
              case "3months":
                return 90;
              default:
                return null;
            }
          };
          let staleDomainsCount = 0;
          for (const d of domains as any[]) {
            try {
              const cfg = d.config ? JSON.parse(d.config) : {};
              if (!cfg.cronEnabled || !d.last_mining_at || !cfg.followFrequency)
                continue;
              const fd = freqDays(cfg.followFrequency);
              if (fd == null) continue;
              const daysSince = Math.max(
                0,
                Math.floor((Date.now() - d.last_mining_at) / 86_400_000),
              );
              if (daysSince > fd) staleDomainsCount++;
            } catch {
              /* skip malformed config */
            }
          }
          result = {
            totalPapers: (brainStats as any)?.totalLibraryItems ?? 0,
            totalConcepts: (brainStats as any)?.totalKnowledge ?? 0,
            recentNewConcepts: (brainStats as any)?.recentNew ?? 0,
            processedThisWeek: (brainStats as any)?.processedThisWeek ?? 0,
            activeResearchRuns,
            trackedDomainsCount: (domains as any[]).length,
            staleDomainsCount,
          };
          break;
        }
        case "brain.getNetwork": {
          if (payload?.sinceDays != null) {
            const { default: store } =
              await import("../../core/brain/AcademicBrainStore");
            const sinceMs = Date.now() - payload.sinceDays * 86_400_000;
            result = await store.getRecentConceptGraph(
              sinceMs,
              payload?.maxNodes ?? 30,
            );
          } else {
            const { default: relationBuilder } =
              await import("../../core/brain/RelationBuilder");
            result = await relationBuilder.expandNetwork(
              payload?.seedConcepts || [],
              payload?.depth ?? 2,
              payload?.maxNodes ?? 30,
            );
          }
          break;
        }
        case "citation.buildGraph": {
          const { default: builder } =
            await import("../../core/citation/CitationGraphBuilder");
          if (payload?.sinceDays != null) {
            result = await builder.buildRecentGraph(
              payload.sinceDays,
              payload?.maxNodes ?? 50,
            );
          } else if (payload?.scope) {
            // scope 模式：按 GraphScope 条件从 Zotero 筛选文献后构图
            result = await builder.buildScopedGraph(
              payload.scope,
              payload?.options,
            );
          } else {
            result = await builder.buildGraph(
              payload?.itemId,
              payload?.depth ?? 2,
            );
          }
          break;
        }
        case "citation.buildScopedGraph": {
          const { default: builder } =
            await import("../../core/citation/CitationGraphBuilder");
          result = await builder.buildScopedGraph(
            payload?.scope,
            payload?.options,
          );
          break;
        }
        case "discovery.getEntityGraph": {
          const { default: store } =
            await import("../../core/discovery/DomainEntityStore");
          if (payload?.sinceDays != null) {
            const sinceMs = Date.now() - payload.sinceDays * 86_400_000;
            result = await store.getRecentEntityGraph(
              sinceMs,
              payload?.maxNodes ?? 50,
            );
          } else {
            result = await store.getEntityGraph(
              payload?.domainId,
              payload?.entityType,
              payload?.maxNodes ?? 500,
            );
          }
          break;
        }

        // === 研究（P3：聚合 ResearchWindowBridge） ===
        case "research.listSessions": {
          const sessions = await ppListSessions("research-task");
          result = (sessions as any[]).map(toResearchSessionSummary);
          break;
        }
        case "research.start": {
          const engine = await getEngine();
          const config = payload || {};

          // Early reject if already running — 检查 engine 状态 + 本地同步守卫
          // 双重判断：isRunning() 是异步 engine 内部状态，两个并发 start 请求可能
          // 都通过它；_researchInProgress 是同步布尔，在 await 前立即置位，堵住 TOCTOU 窗口。
          if (this._researchInProgress || engine.isRunning()) {
            this.sendNotifyToIframe("research.error", {
              sessionId: this.activeResearchSessionId,
              error: "already_running",
            });
            result = { rejected: true };
            break;
          }
          this._researchInProgress = true;

          // 守卫已置位：startPipeline 之前的任何 await 抛错（import/generateSessionId）
          // 必须清除守卫，否则研究功能永久死锁（后续 start/resume 全被 already_running 拒绝）。
          // fire-and-forget 的 .then/.catch 仅覆盖 startPipeline 本身。
          try {
            // Load preset lazily
            const { researchTaskPreset } =
              await import("../../core/pipeline/presets/research-task");

            // Generate sessionId upfront
            const sessionId = engine.generateSessionId("research-task");
            this.activeResearchSessionId = sessionId;

            // Respond immediately — progress and completion pushed via notify
            this.sendResponse(id, { started: true, sessionId }, null, source);

            // Fire-and-forget: run pipeline in background
            engine
              .startPipeline(
                researchTaskPreset,
                config,
                (event: any) => {
                  if (event?.sessionId && !this.activeResearchSessionId) {
                    this.activeResearchSessionId = event.sessionId;
                  }
                  this.sendNotifyToIframe(
                    "research.progress",
                    adaptProgressEvent(event),
                  );
                },
                sessionId,
              )
              .then((pipelineResult: any) => {
                this.activeResearchSessionId = null;
                this._researchInProgress = false;

                // C2: detect pipeline failure — engine catch returns rejected: true
                // or data.error for runtime errors. Emit research.error (not completed).
                if (pipelineResult?.rejected || pipelineResult?.data?.error) {
                  this.sendNotifyToIframe("research.error", {
                    sessionId: pipelineResult?.sessionId || sessionId,
                    error:
                      pipelineResult?.data?.error ||
                      getString("research-pipeline-failed"),
                  });
                  return;
                }

                const report = extractReport(pipelineResult);
                if (report?.fullContent) {
                  this.sendNotifyToIframe("research.completed", {
                    sessionId: pipelineResult.sessionId,
                    report,
                  });
                } else {
                  // I2: no report + no error = pauseAfter triggered (phase with pauseAfter
                  // returned early) or empty result. Emit paused so UI doesn't show empty completed.
                  this.sendNotifyToIframe("research.paused", {
                    sessionId: pipelineResult?.sessionId || sessionId,
                  });
                }
              })
              .catch((e: any) => {
                this.activeResearchSessionId = null;
                this._researchInProgress = false;
                this.sendNotifyToIframe("research.error", {
                  sessionId,
                  error:
                    toErrorMessage(e) || getString("research-pipeline-failed"),
                });
              });
          } catch (prepErr: any) {
            // startPipeline 前 await 失败：清除守卫，避免永久死锁
            this._researchInProgress = false;
            this.activeResearchSessionId = null;
            this.sendNotifyToIframe("research.error", {
              sessionId: null,
              error:
                toErrorMessage(prepErr) ||
                getString("research-pipeline-failed"),
            });
            result = { rejected: true };
            break;
          }

          return; // Skip unified sendResponse
        }
        case "research.cancel": {
          const sid = payload?.sessionId ?? this.activeResearchSessionId;
          if (!sid) {
            error = "No active research session";
            break;
          }
          this.activeResearchSessionId = null;
          this._researchInProgress = false;
          const engine = await getEngine();
          await engine.cancel(sid);
          this.sendNotifyToIframe("research.paused", { sessionId: sid });
          result = { success: true };
          break;
        }
        case "research.resume": {
          const sid = payload?.sessionId;
          if (!sid) {
            error = "sessionId is required";
            break;
          }

          const engine = await getEngine();

          // 同 start：双重判断堵 TOCTOU（resume 也可能在 isRunning 异步窗口内被并发触发）
          if (this._researchInProgress || engine.isRunning()) {
            this.sendNotifyToIframe("research.error", {
              sessionId: this.activeResearchSessionId,
              error: "already_running",
            });
            result = { rejected: true };
            break;
          }
          this._researchInProgress = true;

          this.activeResearchSessionId = sid;

          // Respond immediately
          this.sendResponse(
            id,
            { started: true, sessionId: sid },
            null,
            source,
          );

          // Fire-and-forget
          engine
            .resumePipeline(sid, (event: any) => {
              this.sendNotifyToIframe(
                "research.progress",
                adaptProgressEvent(event),
              );
            })
            .then((pipelineResult: any) => {
              this.activeResearchSessionId = null;
              this._researchInProgress = false;

              // C2: detect resume failure (same as startPipeline)
              if (pipelineResult?.rejected || pipelineResult?.data?.error) {
                this.sendNotifyToIframe("research.error", {
                  sessionId: sid,
                  error:
                    pipelineResult?.data?.error ||
                    "Resume failed (no error detail)",
                });
                return;
              }

              const report = extractReport(pipelineResult);
              if (report?.fullContent) {
                this.sendNotifyToIframe("research.completed", {
                  sessionId: sid,
                  report,
                });
              } else {
                // I2: no report = pauseAfter triggered again or empty
                this.sendNotifyToIframe("research.paused", { sessionId: sid });
              }
            })
            .catch((e: any) => {
              this.activeResearchSessionId = null;
              this._researchInProgress = false;
              this.sendNotifyToIframe("research.error", {
                sessionId: sid,
                error: toErrorMessage(e),
              });
            });

          return;
        }
        case "research.deleteSession": {
          const sid = payload?.sessionId;
          if (!sid) {
            error = "sessionId is required";
            break;
          }
          await ppDeleteSession(sid);
          result = { success: true };
          break;
        }
        case "research.getCollections": {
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
        case "research.openCollection": {
          const collectionId = payload?.collectionId;
          if (!collectionId) {
            error = "collectionId is required";
            break;
          }
          const collection = (Zotero as any).Collections.get(collectionId);
          if (!collection) {
            error = "Collection not found";
            break;
          }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) {
            zoteroPane.collectionsView.selectCollection(collection.id);
          }
          result = { success: true };
          break;
        }
        case "research.openItem": {
          const itemId = payload?.itemId;
          if (!itemId) {
            error = "itemId is required";
            break;
          }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) {
            zoteroPane.selectItems([itemId]);
          }
          result = { success: true };
          break;
        }
        case "research.addToFollowing": {
          const sessionId = payload?.sessionId;
          if (!sessionId) {
            error = "sessionId is required";
            break;
          }
          try {
            const { default: store } =
              await import("../../core/discovery/DomainEntityStore");
            const topicName =
              payload?.topicName || `Research ${sessionId.slice(0, 8)}`;
            const keywords = payload?.keywords || [];
            const field = payload?.field || "";
            const scope = field ? field : "";
            const domain = await store.createDomain({
              name: topicName,
              seedKeywords: keywords,
              scope,
            });
            // Reparent research collection under domain collection
            if (domain.collection_id && payload?.researchCollectionId) {
              try {
                const researchCol = Zotero.Collections.get(
                  payload.researchCollectionId,
                );
                if (researchCol) {
                  researchCol.parentID = domain.collection_id;
                  await researchCol.saveTx();
                }
              } catch {
                // reparent 失败非致命：collection 已创建，仅未挂到 domain 下，不中断 addToFollowing 主流程
              }
            }
            // Persist domainId back to session config so it survives refresh
            const session = await ppGetSession(sessionId);
            if (session?.config) {
              const { default: MemoryStore } =
                await import("../../core/memory/MemoryStore");
              const updatedConfig = {
                ...session.config,
                addedToDomainId: domain.id,
              };
              await MemoryStore.create({
                id: `pipeline-${sessionId}`,
                soulId: "pipeline-sessions",
                tier: "facts",
                key: "session",
                content: JSON.stringify({ ...session, config: updatedConfig }),
                timestamp: Date.now(),
              });
            }
            // Show Zotero progressWindow notification
            const api = buildLeaderoAPI();
            const headline = topicName;
            const body = api.locale.getString(
              "research-add-to-following-success",
            );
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

        // === 统计（P4a：聚合 UsageWindowBridge） ===
        case "usage.getHeatmap": {
          if (!this.usageStore) {
            const { default: store } =
              await import("../../core/ai/TokenUsageStore");
            await store.initialize();
            this.usageStore = store;
          }
          result = await this.usageStore.getHeatmapData();
          break;
        }
        case "usage.getStats": {
          if (!this.usageStore) {
            const { default: store } =
              await import("../../core/ai/TokenUsageStore");
            await store.initialize();
            this.usageStore = store;
          }
          result = await this.usageStore.getStats(payload);
          break;
        }
        case "usage.getItemNames": {
          const ids: number[] = payload?.ids || [];
          const names: Record<number, string> = {};
          for (const id of ids) {
            try {
              const item = await Zotero.Items.getAsync(id);
              if (item) names[id] = item.getField("title") || `#${id}`;
            } catch {
              names[id] = `#${id}`;
            }
          }
          result = names;
          break;
        }
        case "usage.getCollectionNames": {
          const cids: number[] = payload?.ids || [];
          const cnames: Record<number, string> = {};
          for (const cid of cids) {
            try {
              const col = Zotero.Collections.get(cid);
              if (col) cnames[cid] = col.name || `#${cid}`;
            } catch {
              cnames[cid] = `#${cid}`;
            }
          }
          result = cnames;
          break;
        }
        case "usage.getReadingStats": {
          const { default: readingTimeStore } =
            await import("../../core/reading/ReadingTimeStore");
          const filter: any = {};
          if (payload?.from) filter.from = payload.from;
          if (payload?.to) filter.to = payload.to;
          result = await readingTimeStore.getStats(filter);
          break;
        }
        case "usage.getReadingHeatmap": {
          const { default: readingTimeStore } =
            await import("../../core/reading/ReadingTimeStore");
          result = await readingTimeStore.getHeatmapData();
          break;
        }
        case "profile.getModel": {
          const { default: ProfileManager } =
            await import("../../core/memory/ProfileManager");
          result = await ProfileManager.getModel();
          break;
        }
        case "profile.extract": {
          const { default: ProfileManager } =
            await import("../../core/memory/ProfileManager");
          // Simple abort signal (AbortController may not exist in XUL context)
          this._profileAbortController = { aborted: false };
          const signal = this._profileAbortController;
          const onProgress = (phase: string) => {
            if (this.destroyed || !this.iframeWindow) return;
            try {
              this.iframeWindow.postMessage(
                { type: "leadero-profile-progress", phase },
                "*",
              );
            } catch {
              /* window closed */
            }
          };
          try {
            result = await ProfileManager.buildFromAllSessions(
              signal as any,
              onProgress,
            );
          } catch (e: any) {
            this._profileAbortController = null;
            if (e.name === "AbortError") {
              result = { aborted: true };
            } else {
              throw e;
            }
          }
          this._profileAbortController = null;
          break;
        }
        case "profile.abort": {
          if (this._profileAbortController) {
            this._profileAbortController.aborted = true;
            this._profileAbortController = null;
          }
          result = { aborted: true };
          break;
        }
        case "profile.clear": {
          const { default: ProfileManager } =
            await import("../../core/memory/ProfileManager");
          await ProfileManager.clearProfile();
          result = { cleared: true };
          break;
        }

        // === 追踪（P4b：聚合 TrackingWindowBridge） ===
        case "tracking.getTargets": {
          const { listAllTracks } =
            await import("../../core/tracking/TrackingStore");
          // withTimeout 自带 .finally(clearTimeout)，避免主查询成功后定时器晚 5s 才回收。
          // 超时行为与 discovery.listDomains 对齐：透出 error 让 UI 可见，而非静默降级为空。
          let tracks: TrackedItem[] = [];
          try {
            tracks = await withTimeout(listAllTracks(), 5000, "DB query");
          } catch (dbErr: any) {
            error = dbErr?.message || "Failed to load tracking targets";
            break;
          }
          result = await Promise.all(tracks.map(enrichTrack));
          break;
        }
        case "tracking.removeTarget": {
          const itemId = Number(payload?.id ?? payload?.itemId);
          if (!itemId) {
            error = "removeTarget: missing itemId";
            break;
          }
          const { ChangeTracker } =
            await import("../../core/tracking/ChangeTracker");
          const ok = await ChangeTracker.untrackItem(itemId);
          result = { deleted: ok };
          if (!ok) error = "removeTarget: track not found";
          break;
        }
        case "tracking.toggleTarget": {
          const itemId = Number(payload?.id ?? payload?.itemId);
          if (!itemId) {
            error = "toggleTarget: missing itemId";
            break;
          }
          const mode = payload?.enabled === false ? "passive" : "active";
          const { ChangeTracker } =
            await import("../../core/tracking/ChangeTracker");
          result = await ChangeTracker.toggleMode(itemId, mode);
          break;
        }
        case "tracking.getEvents": {
          const itemId = Number(payload?.targetId ?? payload?.itemId);
          if (!itemId) {
            error = "getEvents: missing itemId";
            break;
          }
          const { listEvents, countEvents } =
            await import("../../core/tracking/TrackingStore");
          const pageSize = Math.max(
            1,
            payload?.pageSize ?? payload?.limit ?? 50,
          );
          const page = Math.max(1, payload?.page ?? 1);
          const offset = (page - 1) * pageSize;
          const [list, total] = await Promise.all([
            listEvents({ itemId, limit: pageSize, offset }),
            countEvents(itemId),
          ]);
          result = { items: list, total };
          break;
        }
        case "tracking.getAllEvents": {
          const { listEvents, countEvents } =
            await import("../../core/tracking/TrackingStore");
          const pageSize = Math.max(
            1,
            payload?.pageSize ?? payload?.limit ?? 50,
          );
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
          result = { items: list, total };
          break;
        }
        case "tracking.markEventRead": {
          if (!payload?.eventId) {
            error = "markEventRead: missing eventId";
            break;
          }
          const { markEventRead } =
            await import("../../core/tracking/TrackingStore");
          await markEventRead(payload.eventId);
          result = { updated: true };
          break;
        }
        case "tracking.checkNow": {
          const itemId = Number(payload?.targetId ?? payload?.itemId);
          if (!itemId) {
            error = "checkNow: missing itemId";
            break;
          }
          const { ChangeTracker } =
            await import("../../core/tracking/ChangeTracker");
          // Respond immediately, fire-and-forget check
          result = { started: true };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              await ChangeTracker.checkItem(itemId, { manual: true });
              this.sendNotifyToIframe("tracking.checkComplete", {
                itemId,
              });
            } catch (e: any) {
              this.sendNotifyToIframe("tracking.checkError", {
                itemId,
                error: toErrorMessage(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === Unified Tracking (phase 1-3) — new entity/event model ===
        // These RPCs back the new unified tracking system. Legacy tracking.*
        // RPCs above remain for the old item-based tracker until full migration.
        case "unifiedTracking.getEntities": {
          const { default: entityStore } =
            await import("../../core/tracking/EntityStore");
          result = { items: await entityStore.listTrackable() };
          break;
        }
        case "unifiedTracking.getEvents": {
          const entityId = Number(payload?.entityId);
          const { default: eventStore } =
            await import("../../core/tracking/EventStore");
          if (entityId) {
            result = { items: await eventStore.listByEntity(entityId, { limit: payload?.limit ?? 50 }) };
          } else {
            result = { items: await eventStore.listUnread(payload?.limit ?? 100) };
          }
          break;
        }
        case "unifiedTracking.unreadCount": {
          const { default: eventStore } =
            await import("../../core/tracking/EventStore");
          result = { count: await eventStore.unreadCount() };
          break;
        }
        case "unifiedTracking.markRead": {
          const { default: eventStore } =
            await import("../../core/tracking/EventStore");
          if (payload?.eventId) {
            await eventStore.markRead(payload.eventId);
          } else {
            await eventStore.markAllRead(payload?.entityId);
          }
          result = { updated: true };
          break;
        }
        case "unifiedTracking.rollup": {
          const { default: eventAggregator } =
            await import("../../core/tracking/EventAggregator");
          result = { groups: await eventAggregator.rollupUnread() };
          break;
        }
        case "unifiedTracking.checkNow": {
          const entityId = Number(payload?.entityId);
          if (!entityId) { error = "checkNow: missing entityId"; break; }
          const { default: scheduler } =
            await import("../../core/tracking/TrackingScheduler");
          result = { started: true };
          this.sendResponse(id, result, null, source);
          (async () => {
            try {
              await scheduler.checkEntity(entityId, { manual: true });
              this.sendNotifyToIframe("unifiedTracking.checkComplete", { entityId });
            } catch (e: any) {
              this.sendNotifyToIframe("unifiedTracking.checkError", { entityId, error: toErrorMessage(e) });
            }
          })();
          return; // Skip unified sendResponse
        }
        case "unifiedTracking.trackEntity": {
          const { default: scheduler } =
            await import("../../core/tracking/TrackingScheduler");
          const entityId = Number(payload?.entityId);
          if (!entityId || !payload?.strategy) { error = "trackEntity: missing entityId or strategy"; break; }
          await scheduler.track(entityId, payload.strategy);
          result = { tracked: true };
          break;
        }
        case "unifiedTracking.untrackEntity": {
          const { default: scheduler } =
            await import("../../core/tracking/TrackingScheduler");
          const entityId = Number(payload?.entityId);
          if (!entityId || !payload?.strategyId) { error = "untrackEntity: missing entityId or strategyId"; break; }
          await scheduler.untrack(entityId, payload.strategyId);
          result = { untracked: true };
          break;
        }
        case "unifiedTracking.createCustomTracker": {
          // Create a 'custom' kind entity + attach a custom strategy + seed.
          const name = String(payload?.name || "").trim();
          const url = String(payload?.url || "").trim();
          if (!name || !url) { error = "createCustomTracker: missing name or url"; break; }
          const selector = payload?.selector ? String(payload.selector).trim() : undefined;
          const schedule = payload?.schedule || "daily";
          const { default: entityStore } = await import("../../core/tracking/EntityStore");
          const { default: scheduler } = await import("../../core/tracking/TrackingScheduler");
          const entity = await entityStore.upsert({ kind: "custom", name, metadata: {}, source: "manual" });
          await scheduler.track(entity.id, {
            id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            source: "custom",
            identifier: url,
            selector,
            detector: "content_hash",
            schedule,
            priority: 0,
            enabled: true,
            isCustom: true,
          });
          result = { created: true, entityId: entity.id };
          break;
        }
        case "unifiedTracking.listCustomTrackers": {
          // Return entities that have at least one isCustom strategy.
          const { default: entityStore } = await import("../../core/tracking/EntityStore");
          const trackable = await entityStore.listTrackable();
          const custom = trackable
            .filter(e => (e.strategies ?? []).some(s => s.isCustom))
            .map(e => ({
              entityId: e.id,
              name: e.name,
              status: e.status,
              trackers: (e.strategies ?? [])
                .filter(s => s.isCustom)
                .map(s => ({ id: s.id, url: s.identifier, selector: s.selector, schedule: s.schedule, enabled: s.enabled })),
            }));
          result = { items: custom };
          break;
        }
        case "unifiedTracking.deleteTracker": {
          // Delete the entity entirely (CASCADE removes events + strategies).
          const entityId = Number(payload?.entityId);
          if (!entityId) { error = "deleteTracker: missing entityId"; break; }
          const { default: entityStore } = await import("../../core/tracking/EntityStore");
          await entityStore.delete(entityId);
          result = { deleted: true };
          break;
        }

        // === 搜索（P4c：聚合 SemanticWindowBridge + LiteratureSearchWindowBridge） ===
        case "semantic.search": {
          if (!payload?.query) {
            error = "semantic.search: missing query";
            break;
          }
          const { default: SemanticSearch } =
            await import("../../core/search/SemanticSearch");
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
            result = await SemanticSearch.searchByQuery(payload.query, {
              threshold,
              limit,
            });
          }
          break;
        }

        case "semantic.findSimilar": {
          // Auto-detect selected item from Zotero pane if itemID not provided
          let itemID = payload?.itemID;
          if (!itemID) {
            // In a standalone XUL window getActiveZoteroPane() can legitimately
            // return null (no main pane attached). Surface a translated message
            // rather than the raw i10n key so the user sees a real sentence.
            const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
            if (!zoteroPane) {
              error = getString("semantic-no-active-pane" as FluentMessageId);
              break;
            }
            const selected = zoteroPane.getSelectedItems?.() ?? [];
            if (selected.length === 0) {
              error = getString("common-no-selection" as FluentMessageId);
              break;
            }
            itemID = selected[0].id;
          }
          const { default: SS } =
            await import("../../core/search/SemanticSearch");
          result = await SS.findSimilarItems(itemID, {
            threshold: payload.threshold ?? 0.8,
            limit: payload.limit ?? 10,
          });
          break;
        }

        case "semantic.scanDuplicates": {
          const { default: SS2 } =
            await import("../../core/search/SemanticSearch");
          // Respond immediately, fire-and-forget with progress notifications
          result = { started: true };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              const duplicates = await SS2.scanLibraryForDuplicates(
                payload?.threshold ?? 0.9,
                (current: number, total: number) => {
                  this.sendNotifyToIframe("semantic.scanProgress", {
                    current,
                    total,
                  });
                },
              );
              // Map DuplicateResult.reason → DuplicateGroup.title so the React
              // DuplicatesTab can render the group heading. SemanticSearch fills
              // `reason` with the item's display name (see scanLibraryForDuplicates),
              // which is exactly what the UI wants in `title`.
              const mapped = duplicates.map(
                (d: {
                  itemID: number;
                  duplicateIDs: number[];
                  confidence: number;
                  reason: string;
                }) => ({
                  itemID: d.itemID,
                  duplicateIDs: d.duplicateIDs,
                  confidence: d.confidence,
                  title: d.reason,
                }),
              );
              this.sendNotifyToIframe("semantic.scanComplete", {
                results: mapped,
              });
            } catch (e: any) {
              this.sendNotifyToIframe("semantic.scanError", {
                error: toErrorMessage(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === Full-Text Index ===
        case "semantic.buildIndex": {
          const PdfChunkIndexer =
            await import("../../core/search/PdfChunkIndexer");
          // Respond immediately — progress via notify
          result = { started: true };
          this.sendResponse(id, result, null, source);

          // Starting a new build supersedes any prior in-flight build: bumping
          // buildGeneration makes the older build's shouldCancel closure evaluate
          // true (its captured gen is now less than cancelGeneration).
          const myGen = ++this.buildGeneration;
          this.cancelGeneration = myGen - 1;

          void runFullLibraryBuild(
            PdfChunkIndexer.default,
            (event, payload) => this.sendNotifyToIframe(event, payload),
            () => this.cancelGeneration >= myGen || this.destroyed,
          );

          return; // Skip unified sendResponse
        }

        case "semantic.cancelBuild": {
          // Cancel any active build by bumping the cancel marker past the
          // current generation. Builds started after this point get a fresh,
          // higher generation and are unaffected.
          this.cancelGeneration = this.buildGeneration;
          result = { cancelled: true };
          break;
        }

        case "semantic.rebuildIndex": {
          const { default: EM } =
            await import("../../core/ai/EmbeddingsManager");
          const PdfChunkStore = await import("../../core/search/PdfChunkStore");
          const PdfChunkIndexer2 =
            await import("../../core/search/PdfChunkIndexer");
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

          void runFullLibraryBuild(
            PdfChunkIndexer2.default,
            (event, payload) => this.sendNotifyToIframe(event, payload),
            () => this.cancelGeneration >= myGen || this.destroyed,
          );

          return; // Skip unified sendResponse
        }

        // === Model Info ===
        case "semantic.getModelInfo": {
          const { default: EM2 } =
            await import("../../core/ai/EmbeddingsManager");
          const PdfChunkStore2 =
            await import("../../core/search/PdfChunkStore");
          const info = EM2.getModelInfo();
          const hasStale = await PdfChunkStore2.default.hasStaleChunks(
            info.name,
          );
          result = { ...info, hasStaleChunks: hasStale };
          break;
        }

        // === Index Status ===
        // Returns { metadataCount, chunkCount } so the Dashboard can show an
        // onboarding card when no index exists yet. Without this the UI cannot
        // tell "no index" apart from "no results" and silently shows an empty
        // state with no guidance.
        case "semantic.getIndexStatus": {
          const { default: EM3 } =
            await import("../../core/ai/EmbeddingsManager");
          const PdfChunkStore3 =
            await import("../../core/search/PdfChunkStore");
          const EmbeddingStore3 =
            await import("../../core/search/EmbeddingStore");
          const modelName = EM3.getModelInfo().name;
          const [metadataCount, chunkCount] = await Promise.all([
            EmbeddingStore3.default.getEmbeddingCount(modelName),
            PdfChunkStore3.default.countChunks(modelName),
          ]);
          result = { metadataCount, chunkCount };
          break;
        }

        // === Open Item in Zotero ===
        case "semantic.openItem": {
          if (!payload?.itemID) {
            error = "semantic.openItem: missing itemID";
            break;
          }
          const item = Zotero.Items.get(payload.itemID);
          if (!item) {
            error = "Item not found";
            break;
          }
          const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
          if (zoteroPane) {
            zoteroPane.selectItems([payload.itemID]);
          }
          result = { opened: true };
          break;
        }

        // === Literature Search ===
        case "literature.search": {
          if (!payload?.query) {
            error = "literature.search: missing query";
            break;
          }

          const maxResults = payload.maxResults ?? 20;

          // Search each requested source (or all if none specified)
          const sources = payload.sources || [
            "openalex",
            "semantic-scholar",
            "crossref",
            "arxiv",
            "biorxiv",
            "core",
            "europe-pmc",
            "pubmed",
          ];

          // Per-request abort signals (Map) so literature.searchCancel can
          // cancel any in-flight search even after a newer search overwrites
          // the counter. Each search gets a unique id; the loop checks its
          // own signal so concurrent searches don't interfere.
          this._searchAbortSignal ??= new Map();
          const searchId = ++this._searchIdCounter;
          const signal: { aborted: boolean } = { aborted: false };
          this._searchAbortSignal.set(searchId, signal);

          const allArticles: any[] = [];
          // try/finally 包裹整个搜索+去重+映射：deduplicateArticles / map 抛错时
          // 也必须从 _searchAbortSignal Map 中删除本 searchId，否则 entry 永久残留
          // （窗口长开 + 频繁异常时会累积；destroy 虽会 clear，但不依赖它兜底）。
          try {
            for (const src of sources) {
              if (signal.aborted) break;
              try {
                const resp = await callSearchAPI(
                  src,
                  payload.query,
                  payload.year,
                  maxResults,
                  {
                    author: payload.author,
                    journal: payload.journal,
                    sort: payload.sort || "relevance",
                  },
                );
                if (resp?.articles) {
                  allArticles.push(...resp.articles);
                }
              } catch {
                /* skip failed source */
              }
            }

            if (signal.aborted) {
              result = { aborted: true };
              break;
            }

            // Deduplicate by DOI, then title
            const deduped = deduplicateArticles(allArticles);

            // Map to UI-friendly format
            result = deduped.slice(0, maxResults).map((a: any) => ({
              title: a.title || "",
              authors: a.authors || "",
              journal: a.journal || "",
              year: a.year ?? "",
              doi: a.doi || "",
              citationCount: a.citationCount ?? a.citations ?? 0,
              pdfUrl: a.pdfUrl || a.pdf_url || "",
              isOpenAccess: a.isOpenAccess || a.openAccess || false,
              abstract: a.abstract || "",
              source: a.source || "",
            }));
          } finally {
            this._searchAbortSignal.delete(searchId);
          }
          break;
        }
        case "literature.searchCancel": {
          if (this._searchAbortSignal) {
            for (const s of this._searchAbortSignal.values()) {
              s.aborted = true;
            }
            this._searchAbortSignal.clear();
          }
          result = { cancelled: true };
          break;
        }

        case "literature.import": {
          if (
            !payload?.identifiers ||
            !Array.isArray(payload.identifiers) ||
            payload.identifiers.length === 0
          ) {
            error = "literature.import: missing identifiers array";
            break;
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
          const identifiers: string[] = payload.identifiers.map((id: unknown) =>
            String(id),
          );
          const importResults: ImportResult[] = [];

          // Resolve the user's currently selected collection so imported
          // items land there instead of My Library root. Zotero pane may be
          // null (window not active, startup); fall back to root in that case.
          let collectionId: number | undefined;
          try {
            const pane = Zotero.getActiveZoteroPane?.();
            const selected = pane?.getSelectedCollectionID?.();
            if (typeof selected === "number" && selected > 0) {
              collectionId = selected;
            }
          } catch {
            /* pane not ready — fall back to My Library root */
          }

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
                title: itemResult?.title || itemResult?.identifier || "",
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
                error: toErrorMessage(e),
                imported: false,
              });
            }
          }
          result = importResults;
          break;
        }

        case "literature.translate": {
          // Reuse LeaderoAPI.translate.translateText (same instance used for
          // locale.getString). Provider routing, maxChars, model config inherited.
          if (!payload?.text || typeof payload.text !== "string") {
            error = "literature.translate: missing text";
            break;
          }
          try {
            const api = buildLeaderoAPI();
            result = await api.translate.translateText({
              text: payload.text,
              targetLanguage:
                payload.targetLanguage || Zotero.locale || "zh-CN",
              sourceLanguage: payload.sourceLanguage,
            });
          } catch (e: any) {
            result = { success: false, error: toErrorMessage(e) };
          }
          break;
        }

        // === Journal search (Hub "Journal" tab: metric / discover / library) ===
        case "journal.search": {
          if (
            !payload?.mode ||
            !["metric", "discover", "library"].includes(payload.mode)
          ) {
            error = "journal.search: invalid mode";
            break;
          }
          const { default: JournalSearchService } =
            await import("../../core/search/JournalSearchService");
          try {
            result = await JournalSearchService.search({
              mode: payload.mode,
              query: payload.query,
              limit: payload.limit,
              sortBy: payload.sortBy,
            });
          } catch (e: any) {
            error = toErrorMessage(e);
          }
          break;
        }

        // === Discovery（P5：聚合 DiscoveryWindowBridge） ===
        case "discovery.listDomains": {
          const { default: store } =
            await import("../../core/discovery/DomainEntityStore");
          try {
            // withTimeout 自带 .finally(clearTimeout)，避免主查询成功后定时器晚 5s 才回收。
            result = await withTimeout(store.listDomains(), 5000, "DB query");
          } catch (dbErr: any) {
            // DB query failed or timed out — surface the error to the UI
            // rather than silently returning an empty list.
            error = dbErr?.message || "Failed to load domains";
          }
          break;
        }

        case "discovery.createDomain": {
          const { default: store } =
            await import("../../core/discovery/DomainEntityStore");
          const configPayload = {
            ...payload,
            config: JSON.stringify({
              cronEnabled: false,
              cronSchedule: "",
              miningMode: payload?.miningMode || "deep-mining",
              followFrequency: payload?.followFrequency || "manual",
            }),
          };
          result = await store.createDomain(configPayload);
          break;
        }
        case "discovery.enableTracking": {
          const { default: DiscoveryCronManager } =
            await import("../../core/discovery/DiscoveryCronManager");
          const job = await DiscoveryCronManager.enableTracking(
            payload?.domainId,
            payload?.cronExpr,
          );
          result = job;
          break;
        }
        case "discovery.disableTracking": {
          const { default: DiscoveryCronManager } =
            await import("../../core/discovery/DiscoveryCronManager");
          await DiscoveryCronManager.disableTracking(payload?.domainId);
          result = true;
          break;
        }

        case "chat.open": {
          const chatWindowManager = (await import("../chat/ChatWindowManager"))
            .default;
          // Carry context from the Hub (e.g. graph node label) so the Chat
          // window isn't a dead-end — fixes the "断裂 3" cross-surface break.
          // soulId targets a specific preset agent (writing-coach /
          // rebuttal-strategist / synthesis-agent) so Hub action entries can
          // route users into the right specialist without manual selection.
          const chatOpts: { initialPrompt?: string; soulId?: string } = {};
          if (typeof payload?.initialPrompt === "string" && payload.initialPrompt.trim()) {
            chatOpts.initialPrompt = payload.initialPrompt.trim();
          }
          if (typeof payload?.soulId === "string" && payload.soulId.trim()) {
            chatOpts.soulId = payload.soulId.trim();
          }
          chatWindowManager.openChat(chatOpts);
          result = { opened: true };
          break;
        }

        // === Settings（聚合 ChatWindowBridge settings + HubPrefWriter 副作用层） ===
        // Phase 1：通用 pref 读写 + config.* 扩展 + settings.* 写入触发副作用。
        // 读取：prefs.getDynamic / config.getAllProvidersFull 等。
        // 写入：统一走 settings.* → hubPrefWriter（health check / PDF 缓存清理 / 广播）。
        case "prefs.get":
        case "prefs.getDynamic":
        case "prefs.setDynamic":
        case "config.getAllProviders":
        case "config.getAllProvidersFull":
        case "config.getModelsByProvider":
        case "config.getAllModelsFull":
        case "config.getModelForFeature":
        case "config.getModelsByCapability":
        case "config.setModelForFeature":
        case "config.testApiKey":
        case "config.setApiKeyForProvider":
        case "config.removeModel":
        case "config.removeProvider":
        case "config.openPreferences":
        case "settings.setApiKey":
        case "settings.setProviderApiKey":
        case "settings.setGlobalParam":
        case "settings.setGlobalParams":
        case "settings.setModelParam":
        case "settings.setFeatureModel":
        case "settings.embedding.listDownloaded":
        case "settings.javaRuntime.status":
        case "settings.javaRuntime.install":
        case "chat.clearAllHistory":
        case "chat.exportAllHistory":
        case "soul.list":
        case "soul.getActive":
        case "soul.switchSoul":
        case "institutional.isLoggedIn":
        case "institutional.login":
        case "institutional.logout":
        case "settings.setAutoAnalyzerParam":
        case "settings.setAutoActionsParam":
        case "settings.setBrainParam":
        case "settings.setPromptDir":
        case "settings.setToolsDisabled":
        case "prompts.list":
        case "prompts.browseDir":
        case "tools.list":
        case "tools.reload":
        case "shortcuts.list":
        case "shortcuts.updateKey":
        case "shortcuts.resetOne":
        case "shortcuts.resetAll":
        case "backup.getStatus":
        case "backup.listGroups":
        case "backup.now":
        case "backup.restore":
        case "backup.delete": {
          const api = buildLeaderoAPI();
          switch (method) {
            case "prefs.get":
              result = api.prefs.get(payload?.key);
              break;
            case "prefs.getDynamic":
              result = api.prefs.getDynamic(payload?.key);
              break;
            case "prefs.setDynamic":
              // 通用 pref 写入（不触发 health check；Hub Settings 内场景应优先用 settings.*）
              api.prefs.setDynamic(payload?.key, payload?.value);
              result = { success: true };
              break;
            case "config.getAllProviders":
              result = await api.config.getAllProviders();
              break;
            case "config.getAllProvidersFull":
              result = await api.config.getAllProvidersFull();
              break;
            case "config.getModelsByProvider":
              result = await api.config.getModelsByProvider(
                payload?.providerId,
              );
              break;
            case "config.getAllModelsFull":
              result = await api.config.getAllModelsFull();
              break;
            case "config.getModelForFeature":
              result = api.config.getModelForFeature(payload?.feature);
              break;
            case "config.getModelsByCapability":
              result = await api.config.getModelsByCapability(payload?.feature);
              break;
            case "config.setModelForFeature":
              // 直接写入（不含副作用广播）；Hub UI 应优先走 settings.setFeatureModel
              api.config.setModelForFeature(payload?.feature, payload?.modelId);
              result = { success: true };
              break;
            case "config.testApiKey":
              result = await api.config.testApiKey(
                payload?.providerId,
                payload?.apiKey,
              );
              break;
            case "config.setApiKeyForProvider":
              api.config.setApiKeyForProvider(
                payload?.providerId,
                payload?.apiKey,
              );
              result = { success: true };
              break;
            case "config.removeModel":
              api.config.removeModel(payload?.modelId);
              result = { success: true };
              break;
            case "config.removeProvider":
              api.config.removeProvider(payload?.providerId);
              result = { success: true };
              break;
            case "config.openPreferences":
              api.config.openPreferences();
              result = { success: true };
              break;
            case "settings.setApiKey":
              result = await api.settings.setApiKey({
                group: payload?.group,
                key: payload?.key,
                value: payload?.value,
                clearsPdfCache: payload?.clearsPdfCache,
              });
              break;
            case "settings.setProviderApiKey":
              result = await api.settings.setProviderApiKey({
                providerId: payload?.providerId,
                apiKey: payload?.apiKey,
              });
              break;
            case "settings.setGlobalParam":
              result = api.settings.setGlobalParam(
                payload?.key,
                payload?.value,
              );
              break;
            case "settings.setGlobalParams":
              // 批量原子写入（任一失败逆序回滚）。entries: [{key,value}]。
              // 用于 SecuritySection bypass 三步写入等多步必须同时生效的语义。
              result = api.settings.setGlobalParams(payload?.entries ?? []);
              break;
            case "settings.setModelParam":
              result = api.settings.setModelParam({
                modelId: payload?.modelId,
                field: payload?.field,
                value: payload?.value,
              });
              break;
            case "settings.setFeatureModel":
              result = await api.settings.setFeatureModel({
                feature: payload?.feature,
                modelId: payload?.modelId,
              });
              break;
            case "settings.embedding.listDownloaded":
              result = await api.settings.embedding.listDownloadedModels();
              break;
            case "settings.javaRuntime.status":
              result = await api.settings.javaRuntime.status();
              break;
            case "settings.javaRuntime.install":
              result = await api.settings.javaRuntime.install();
              break;
            case "chat.clearAllHistory":
              result = await api.chat.clearAllHistory();
              break;
            case "chat.exportAllHistory":
              result = await api.chat.exportAllHistory();
              break;
            case "soul.list":
              result = await api.soul.list();
              break;
            case "soul.getActive":
              result = api.soul.getActive();
              break;
            case "soul.switchSoul":
              result = api.soul.switchSoul(payload?.id);
              break;
            case "institutional.isLoggedIn": {
              const { default: institutionalManager } =
                await import("../../core/metadata/PDFFinderInstitutional");
              result = institutionalManager.isLoggedIn(payload?.type);
              break;
            }
            case "institutional.login": {
              const { default: institutionalManager } =
                await import("../../core/metadata/PDFFinderInstitutional");
              try {
                const cfg = {
                  school: payload?.webvpnSchool ?? "",
                  idp: payload?.carsiIdp ?? "",
                  url: payload?.ezproxyUrl ?? "",
                };
                const res = await institutionalManager.startLogin(
                  payload?.type,
                  cfg,
                );
                result = res;
              } catch (e: any) {
                result = { success: false, reason: e?.message || String(e) };
              }
              break;
            }
            case "institutional.logout": {
              const { default: institutionalManager } =
                await import("../../core/metadata/PDFFinderInstitutional");
              try {
                const cfg = {
                  school: payload?.webvpnSchool ?? "",
                  idp: payload?.carsiIdp ?? "",
                  url: payload?.ezproxyUrl ?? "",
                };
                await institutionalManager.logout(payload?.type, cfg);
                result = { success: true };
              } catch (e: any) {
                result = { success: false, reason: e?.message || String(e) };
              }
              break;
            }
            case "settings.setAutoAnalyzerParam":
              result = api.settings.setAutoAnalyzerParam(
                payload?.key,
                payload?.value,
              );
              break;
            case "settings.setAutoActionsParam":
              result = api.settings.setAutoActionsParam(
                payload?.key,
                payload?.value,
              );
              break;
            case "settings.setBrainParam":
              result = api.settings.setBrainParam(payload?.key, payload?.value);
              break;
            case "settings.setPromptDir":
              result = await api.settings.setPromptDir(payload?.path);
              break;
            case "settings.setToolsDisabled":
              result = api.settings.setToolsDisabled(
                payload?.disabledIds ?? [],
              );
              break;
            case "prompts.list": {
              const { default: promptTemplateManager } =
                await import("../../core/prompt/PromptTemplateManager");
              result = promptTemplateManager.listTemplates().map((t: any) => ({
                id: t.id,
                name: t.name,
                category: t.category,
                description: t.description,
              }));
              break;
            }
            case "prompts.browseDir": {
              const { selectFolder } = await import("../../utils/filePicker");
              result = await selectFolder(
                payload?.title || "Select prompts directory",
              );
              break;
            }
            case "tools.list": {
              const { default: toolManager } =
                await import("../../core/tool/ToolManager");
              await toolManager.initialize();
              result = toolManager.listTools().map((t: any) => ({
                id: t.id,
                name: t.name,
                category: t.category,
                description: t.description,
                // ToolConfig 没有 source 字段（仅 isPreset），派生一个语义标签
                source: t.isPreset ? "builtin" : "custom",
              }));
              break;
            }
            case "tools.reload": {
              const { default: toolManager } =
                await import("../../core/tool/ToolManager");
              await toolManager.reload();
              result = { success: true };
              break;
            }
            case "shortcuts.list": {
              const shortcutManager = getShortcutManager();
              if (!shortcutManager) {
                result = [];
                break;
              }
              // 防御性：如果主窗口尚未 registerDefaultShortcuts（早开 Hub 场景），补注册一次（幂等）。
              if (
                typeof shortcutManager.registerDefaultShortcuts === "function"
              ) {
                shortcutManager.registerDefaultShortcuts();
              }
              result = shortcutManager
                .getAllShortcuts()
                .filter((s: any) => s.customizable)
                .map((s: any) => ({
                  id: s.id,
                  name: s.name,
                  description: s.description,
                  category: s.category,
                  defaultKey: s.defaultKey,
                  currentKey: s.currentKey,
                  enabled: s.enabled,
                }));
              break;
            }
            case "shortcuts.updateKey":
              result = await api.settings.updateShortcut(
                payload?.id,
                payload?.newKey,
              );
              break;
            case "shortcuts.resetOne":
              result = await api.settings.resetShortcut(payload?.id);
              break;
            case "shortcuts.resetAll":
              result = await api.settings.resetAllShortcuts();
              break;
            case "backup.getStatus": {
              // 读 backup.lastStatus pref（JSON 字符串）
              const raw = api.prefs.getDynamic("backup.lastStatus");
              try {
                result = typeof raw === "string" ? JSON.parse(raw) : null;
              } catch {
                result = null;
              }
              break;
            }
            case "backup.listGroups": {
              const { TABLE_GROUPS } =
                await import("../../core/sync/WebDAVBackupManager");
              result = Object.keys(TABLE_GROUPS).map((id) => ({ id }));
              break;
            }
            case "backup.now": {
              const { default: manager } =
                await import("../../core/sync/WebDAVBackupManager");
              try {
                const groups: string[] = Array.isArray(payload?.groups)
                  ? payload.groups
                  : undefined;
                const res = await manager.backup({
                  groups,
                  progressCallback: (stage: string, msg: string) => {
                    // WebDAVBackupManager 的 ProgressCallback 签名是 (phase, detail)，无 pct。
                    // 基于 phase 估算百分比（prepare≈10 / export≈30 / upload≈70 / commit≈95 / done≈100）。
                    const phasePct: Record<string, number> = {
                      prepare: 10,
                      export: 30,
                      upload: 70,
                      commit: 95,
                      done: 100,
                    };
                    const pct = phasePct[stage];
                    this.sendNotifyToIframe("backup.progress", {
                      stage,
                      msg,
                      pct,
                    });
                  },
                });
                result = { success: true, ...res };
              } catch (e: any) {
                result = { success: false, error: e?.message || String(e) };
              }
              break;
            }
            case "backup.restore": {
              const { default: manager } =
                await import("../../core/sync/WebDAVBackupManager");
              try {
                const groups: string[] = Array.isArray(payload?.groups)
                  ? payload.groups
                  : undefined;
                await manager.restore({
                  groups,
                  progressCallback: (stage: string, msg: string) => {
                    // WebDAVBackupManager 的 ProgressCallback 签名是 (phase, detail)，无 pct。
                    // 基于 phase 估算百分比（prepare≈10 / export≈30 / upload≈70 / commit≈95 / done≈100）。
                    const phasePct: Record<string, number> = {
                      prepare: 10,
                      export: 30,
                      upload: 70,
                      commit: 95,
                      done: 100,
                    };
                    const pct = phasePct[stage];
                    this.sendNotifyToIframe("backup.progress", {
                      stage,
                      msg,
                      pct,
                    });
                  },
                });
                result = { success: true };
              } catch (e: any) {
                result = { success: false, error: e?.message || String(e) };
              }
              break;
            }
            case "backup.delete": {
              const { default: manager } =
                await import("../../core/sync/WebDAVBackupManager");
              try {
                await manager.deleteRemoteBackup();
                result = { success: true };
              } catch (e: any) {
                result = { success: false, error: e?.message || String(e) };
              }
              break;
            }
            default:
              // unreachable：外层 case 已限定 method 集合
              break;
          }
          break;
        }

        default:
          error = `Unknown hub method: ${method}`;
      }
    } catch (e: any) {
      error = toErrorMessage(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
