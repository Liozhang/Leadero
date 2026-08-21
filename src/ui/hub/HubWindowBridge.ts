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
import type { TrackedItem } from "../../core/tracking/types";
import { getString } from "../../utils/locale";
import type { FluentMessageId } from "../../../typings/i10n";
import academicSearch from "../../core/tool/builtin/handlers/academic-search/index";
import { toErrorMessage } from "../../utils/error";
import { withTimeout } from "../../utils/timeout";
import type { ImportResult } from "../../types/literatureSearch";
import { handleBrainMethod } from "../brain/brainHandlers";
import { isSettingsAction, handleSettingsMethod } from "./settingsActions";
import {
  listSessions as ppListSessions,
  getSession as ppGetSession,
  deleteSession as ppDeleteSession,
} from "../../core/pipeline/PipelinePersistence";
import { handleResearchRequest } from "./HubResearchHandler";
import { handleSemanticRequest } from "./HubSemanticHandler";
import { handleLiteratureRequest } from "./HubLiteratureHandler";
import {
  handleDiscussionRequest,
  subscribeDiscussionEventsToBridge,
} from "./HubDiscussionHandler";
import type {
  BridgeContext,
  BridgeState,
} from "../../bridge/handlers/BridgeContext";
import { buildHandlerMap } from "../../bridge/handlers";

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
  } catch (e) {
    Zotero.debug("[Leadero] " + e);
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
export function getEngine(): Promise<any> {
  return import("../../core/pipeline/PipelineEngine").then((m) =>
    m.default.getInstance(),
  );
}

/**
 * Adapt PipelineEngine progress events to the format expected by the Research Dashboard UI.
 * PipelineEngine emits: { stage, type, detail, pipelineType, sessionId, phase?, ...extra }
 * Research Dashboard expects: { stage: 'researching'|'done'|'error', type, detail, sessionId, ... }
 */
export function adaptProgressEvent(event: any): any {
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
export function extractReport(result: any): any {
  const report = result?.data?.report || null;
  if (report && result?.warnings?.length) {
    report.warnings = result.warnings;
  }
  return report;
}

export class HubWindowBridge extends BaseWindowBridge {
  public activeResearchSessionId: string | null = null;
  private usageStore: any = null;
  private _profileAbortController: { aborted: boolean } | null = null;
  public buildGeneration = 0;
  public cancelGeneration = -1;
  public _searchAbortSignal: Map<number, { aborted: boolean }> | null = null;
  public _searchIdCounter = 0;
  // 同步守卫：防止 research.start / research.resume 在 engine.isRunning()
  // 异步检查通过后、startPipeline 真正占用 engine 前的 TOCTOU 窗口内被重复触发
  // （连点「开始」可能两次都通过 isRunning 检查，导致 activeResearchSessionId 被覆盖、
  // 两个 pipeline 并发推送 progress）。在 start/resume 入口同步置 true，所有出口清 false。
  public _researchInProgress = false;

  // ── Chat session state (for in-Hub Chat func) ──
  // Mirrors ChatWindowBridge's session fields so action handlers (sendMessage,
  // cancelExecution, etc.) can read/write state when Chat runs inside Hub.
  private _chatSessionId = "";
  private _chatSoulId = "default";
  private _chatSessionPersisted = false;
  private _chatSteeringQueue: string[] = [];
  private _chatActionHandlers: Record<
    string,
    (p: any) => Promise<void> | void
  > | null = null;

  /** 讨论事件订阅退订函数（destroy 时调用） */
  private _unsubDiscussionEvents: (() => void) | null = null;

  /** Build chat BridgeContext lazily (only when Chat func is used). */
  private buildChatCtx(): BridgeContext {
    return {
      getApi: () => buildLeaderoAPI(),
      notify: (channel, event) => this.sendNotifyToIframe(channel, event),
      getState: (): BridgeState => ({
        sessionId: this._chatSessionId,
        soulId: this._chatSoulId,
        sessionPersisted: this._chatSessionPersisted,
        steeringQueue: this._chatSteeringQueue,
        activeResearchSessionId: this.activeResearchSessionId,
        isSidebarMode: false,
      }),
      setState: (patch) => {
        if (patch.sessionId !== undefined)
          this._chatSessionId = patch.sessionId;
        if (patch.soulId !== undefined) this._chatSoulId = patch.soulId;
        if (patch.sessionPersisted !== undefined)
          this._chatSessionPersisted = patch.sessionPersisted;
        if (patch.steeringQueue !== undefined)
          this._chatSteeringQueue = patch.steeringQueue;
        if (patch.activeResearchSessionId !== undefined)
          this.activeResearchSessionId = patch.activeResearchSessionId;
      },
      ensureSessionPersisted: async () => {
        /* Hub sessions persist on demand via chat.* RPC */
      },
      addSystemMessage: async (_content) => {
        /* Hub doesn't inject system messages into iframe */
      },
      isSidebarMode: () => false,
      recommendCancelFn: null,
    };
  }

  /** Lazy-init chat action handlers (built once, reused). */
  private get chatActionHandlers(): Record<
    string,
    (p: any) => Promise<void> | void
  > {
    if (!this._chatActionHandlers) {
      this._chatActionHandlers = buildHandlerMap(this.buildChatCtx());
    }
    return this._chatActionHandlers;
  }

  /**
   * Override handleNotify to dispatch chat action handlers (sendMessage,
   * cancelExecution, etc.) when Chat runs inside Hub.
   */
  protected override handleNotify(event: string, payload: any): void {
    const handler = this.chatActionHandlers[event];
    if (handler) {
      Promise.resolve(handler(payload)).catch(() => {
        /* fire-and-forget */
      });
    }
    // Non-chat notifies are silently dropped (Hub doesn't need them).
  }

  initialize(win: Window): void {
    super.initialize(win, "hubBridge"); // 暴露 win.__hubBridge
    // 讨论室事件扇出：AgentEventBus → Hub iframe（编排器不持窗口引用）
    this._unsubDiscussionEvents = subscribeDiscussionEventsToBridge(this);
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
   * @param section 可选：tab='settings' 时聚焦到具体分区（如 'ai-models'，
   *   chat 横幅"打开设置"直达模型配置/向导）。HubRoot 消费该字段。
   *
   * 因 openHub 后 iframe 可能尚未加载完成（iframeWindow 未设置），
   * 此方法会重试直到 iframe 就绪或超时（~3s）。
   */
  setActiveTab(
    tab: string,
    openPalette?: boolean,
    section?: string,
    seedSessionId?: string,
  ): void {
    const payload: {
      tab?: string;
      openPalette?: boolean;
      section?: string;
      seedSessionId?: string;
    } = {};
    if (tab) payload.tab = tab;
    if (openPalette) payload.openPalette = true;
    if (tab === "settings" && section) payload.section = section;
    // 融合 Stage 2：discuss 深链 seed（chat→discussion 升级流落到指定会话）
    if (tab === "discuss" && seedSessionId) payload.seedSessionId = seedSessionId;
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

  /** Public wrapper for protected BaseWindowBridge.sendResponse */
  public respond(
    id: string | number,
    result: any,
    error: string | null,
    source: Window,
  ): void {
    this.sendResponse(id, result, error, source);
  }

  destroy(): void {
    if (this._unsubDiscussionEvents) {
      this._unsubDiscussionEvents();
      this._unsubDiscussionEvents = null;
    }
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
    // Cancel any in-flight pipeline so closing the Hub window doesn't leave
    // a ghost session blocking all future research until restart.
    // (2026-08 audit fix: previously destroy() cleared the UI guard but never
    // called engine.cancel(), causing permanent "already_running" lockout.
    // Capture sessionId synchronously BEFORE nulling — the cancel() call runs
    // async after the dynamic import resolves, by which time the field is null.)
    const sid = this.activeResearchSessionId;
    this.activeResearchSessionId = null;
    this._researchInProgress = false;
    if (sid) {
      getEngine()
        .then((engine) => {
          return engine.cancel(sid);
        })
        .catch(() => {
          // Best-effort — engine may already be torn down or cancel may reject.
        });
    }
    // 清理 hubPrefWriter 挂起的 health check debounce timer，避免 Hub 关闭后
    // 500ms 触发无意义的 runAllTests 网络请求。
    cancelPendingHealthCheck();
    super.destroy();
  }

  /** Public read-accessor for the protected BaseWindowBridge.destroyed flag. */
  public isDestroyed(): boolean {
    return this.destroyed;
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

      // === Settings actions (explicit registry — NOT more switch cases) ===
      // Mirrors the brain./lens. delegation above: settingsActions.ts owns a
      // handler map (backup/brain-export/data/embedding/institutional/
      // provider-test/readiness). Unknown methods fall through to the legacy
      // switch below so existing settings.* cases keep working.
      if (isSettingsAction(method)) {
        const handled = await handleSettingsMethod(method, payload, {
          notify: (evt, p) => this.sendNotifyToIframe(evt, p),
        });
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
            } catch (e) {
              Zotero.debug("[Leadero] " + e);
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
        case "research.listSessions":
        case "research.start":
        case "research.cancel":
        case "research.resume":
        case "research.deleteSession":
        case "research.getCollections":
        case "research.openCollection":
        case "research.openItem":
        case "research.addToFollowing": {
          await handleResearchRequest(this, method, payload, id, source);
          return;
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
            } catch (e) {
              Zotero.debug("[Leadero] " + e);
              names[id] = `#${id}`;
            }
          }
          result = names;
          break;
        }
        case "usage.getItemMeta": {
          // 阅读分布 paper list 行的元数据（期刊/一作/年份）——纯函数在
          // src/bridge/itemMeta.ts，可注入可测；缺失条目不出现在结果里
          const { fetchItemMetas } = await import("../../bridge/itemMeta");
          result = await fetchItemMetas(payload?.ids || [], Zotero.Items);
          break;
        }
        case "usage.getCollectionNames": {
          const cids: number[] = payload?.ids || [];
          const cnames: Record<number, string> = {};
          for (const cid of cids) {
            try {
              const col = Zotero.Collections.get(cid);
              if (col) cnames[cid] = col.name || `#${cid}`;
            } catch (e) {
              Zotero.debug("[Leadero] " + e);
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
            } catch (e) {
              Zotero.debug("[Leadero] " + e);
              /* window closed */
            }
          };
          try {
            // extract(): code-computed features always land; agent pipeline
            // (the slow, abortable part) runs as an enhancement afterwards.
            result = await ProfileManager.extract(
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
        case "unifiedTracking.getTrackableTypes": {
          const { TRACKABLE_TYPES } = await import(
            "../../core/tracking/registry/trackableTypes"
          );
          // Declarative meta only — the React tree never imports the registry
          // itself (suggest/resolve stay host-side).
          result = {
            types: TRACKABLE_TYPES.map(t => ({
              type: t.type,
              kind: t.kind,
              labelKey: t.labelKey,
              descKey: t.descKey,
              inputMode: t.inputMode,
              defaultSchedule: t.defaultSchedule,
            })),
          };
          break;
        }
        case "unifiedTracking.suggestTrackers": {
          const type = String(payload?.type || "");
          const query = String(payload?.query || "");
          const { suggestTrackers } = await import(
            "../../core/tracking/registry/trackableTypes"
          );
          result = { candidates: await suggestTrackers(type, query) };
          break;
        }
        case "unifiedTracking.addTracker": {
          const type = String(payload?.type || "");
          const { getTrackableType } = await import(
            "../../core/tracking/registry/trackableTypes"
          );
          const def = getTrackableType(type);
          if (!def) {
            error = `addTracker: unknown type ${type}`;
            break;
          }
          const resolved = await def.resolveInput({
            name: payload?.name,
            identifier: payload?.identifier,
            candidate: payload?.candidate,
            selector: payload?.selector,
            detector: payload?.detector,
            detectorPrompt: payload?.detectorPrompt,
            schedule: payload?.schedule,
          });
          const { default: entityStore } = await import(
            "../../core/tracking/EntityStore"
          );
          const { default: scheduler } = await import(
            "../../core/tracking/TrackingScheduler"
          );
          const entity = await entityStore.upsert({
            kind: def.kind,
            name: resolved.name,
            metadata: resolved.metadata,
            source: "manual",
          });
          // track() = addStrategy (dedupes by source+identifier) + activate +
          // baseline seed, so adding an existing tracker is idempotent.
          for (const strat of resolved.strategies) {
            await scheduler.track(entity.id, strat);
          }
          result = { entityId: entity.id, added: resolved.strategies.length };
          break;
        }
        case "unifiedTracking.setEntityStatus": {
          const entityId = Number(payload?.entityId);
          const status = String(payload?.status || "");
          if (
            !entityId ||
            !["active", "paused", "idle", "error"].includes(status)
          ) {
            error = "setEntityStatus: invalid entityId or status";
            break;
          }
          const { default: entityStore } = await import(
            "../../core/tracking/EntityStore"
          );
          await entityStore.setStatus(entityId, status as any);
          result = { updated: true };
          break;
        }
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
            result = {
              items: await eventStore.listByEntity(entityId, {
                limit: payload?.limit ?? 50,
                offset: payload?.offset,
              }),
            };
          } else {
            result = {
              items: await eventStore.listUnread(payload?.limit ?? 100),
            };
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
          if (!entityId) {
            error = "checkNow: missing entityId";
            break;
          }
          const { default: scheduler } =
            await import("../../core/tracking/TrackingScheduler");
          result = { started: true };
          this.sendResponse(id, result, null, source);
          (async () => {
            try {
              await scheduler.checkEntity(entityId, { manual: true });
              this.sendNotifyToIframe("unifiedTracking.checkComplete", {
                entityId,
              });
            } catch (e: any) {
              this.sendNotifyToIframe("unifiedTracking.checkError", {
                entityId,
                error: toErrorMessage(e),
              });
            }
          })();
          return; // Skip unified sendResponse
        }
        case "unifiedTracking.trackEntity": {
          const { default: scheduler } =
            await import("../../core/tracking/TrackingScheduler");
          const entityId = Number(payload?.entityId);
          if (!entityId || !payload?.strategy) {
            error = "trackEntity: missing entityId or strategy";
            break;
          }
          await scheduler.track(entityId, payload.strategy);
          result = { tracked: true };
          break;
        }
        case "unifiedTracking.untrackEntity": {
          const { default: scheduler } =
            await import("../../core/tracking/TrackingScheduler");
          const entityId = Number(payload?.entityId);
          if (!entityId || !payload?.strategyId) {
            error = "untrackEntity: missing entityId or strategyId";
            break;
          }
          await scheduler.untrack(entityId, payload.strategyId);
          result = { untracked: true };
          break;
        }
        case "unifiedTracking.deleteTracker": {
          // Delete the entity entirely (CASCADE removes events + strategies).
          const entityId = Number(payload?.entityId);
          if (!entityId) {
            error = "deleteTracker: missing entityId";
            break;
          }
          const { default: entityStore } =
            await import("../../core/tracking/EntityStore");
          await entityStore.delete(entityId);
          result = { deleted: true };
          break;
        }
        case "unifiedTracking.updateCustomTracker": {
          // Edit a custom tracker: rename entity + patch strategy fields.
          const entityId = Number(payload?.entityId);
          const trackerId = payload?.trackerId
            ? String(payload.trackerId)
            : undefined;
          if (!entityId) {
            error = "updateCustomTracker: missing entityId";
            break;
          }
          const { default: entityStore } =
            await import("../../core/tracking/EntityStore");
          // 1. rename entity (name is write-once at create otherwise)
          if (payload?.name != null) {
            await entityStore.updateName(entityId, String(payload.name).trim());
          }
          // 2. patch strategy fields (url→identifier / selector / schedule / enabled)
          if (trackerId) {
            const entity = await entityStore.get(entityId);
            if (entity) {
              const strategies = entity.strategies ?? [];
              const idx = strategies.findIndex((s) => s.id === trackerId);
              if (idx >= 0) {
                const prev = strategies[idx];
                strategies[idx] = {
                  ...prev,
                  ...(payload?.url != null && {
                    identifier: String(payload.url).trim(),
                  }),
                  ...(payload?.selector != null && {
                    selector: payload.selector
                      ? String(payload.selector).trim()
                      : undefined,
                  }),
                  ...(payload?.schedule != null && {
                    schedule: payload.schedule,
                  }),
                  ...(payload?.enabled != null && {
                    enabled: !!payload.enabled,
                  }),
                };
                await entityStore.setStrategies(entityId, strategies);
              } else {
                error = "updateCustomTracker: tracker not found";
              }
            }
          }
          result = { updated: true };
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

        // === Semantic Search / Full-Text Index ===
        case "semantic.scanDuplicates":
        case "semantic.buildIndex":
        case "semantic.cancelBuild":
        case "semantic.rebuildIndex":
        case "semantic.getModelInfo":
        case "semantic.getIndexStatus":
        case "semantic.openItem": {
          await handleSemanticRequest(this, method, payload, id, source);
          return;
        }

        // === Literature Search + Journal ===
        case "literature.search":
        case "literature.searchCancel":
        case "literature.import":
        case "literature.translate":
        case "journal.search": {
          await handleLiteratureRequest(this, method, payload, id, source);
          return;
        }

        // === Discussion Room（讨论室） ===
        case "discussion.quickStart":
        case "discussion.create":
        case "discussion.list":
        case "discussion.get":
        case "discussion.getMessages":
        case "discussion.proceed":
        case "discussion.interject":
        case "discussion.transitionPhase":
        case "discussion.cancelTurn":
        case "discussion.stop":
        case "discussion.resume":
        case "discussion.setParticipants":
        case "discussion.setTurnOptions":
        case "discussion.resolveApproval":
        case "discussion.intervene":
        case "discussion.generateSummary":
        case "discussion.exportSummary":
        case "discussion.createSoul":
        case "discussion.delete": {
          await handleDiscussionRequest(this, method, payload, id, source);
          return;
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
          if (
            typeof payload?.initialPrompt === "string" &&
            payload.initialPrompt.trim()
          ) {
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
        case "config.updateProvider":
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
        case "chat.listSessions":
        case "chat.listSessionsPaged":
        case "chat.createSession":
        case "chat.deleteSession":
        case "chat.getMessages":
        case "chat.searchSessions":
        case "chat.updateSessionTitle":
        case "chat.addMessage":
        case "chat.clearSessionMessages":
        case "chat.updateMessage":
        case "chat.searchMessages":
        case "cron.list":
        case "cron.create":
        case "cron.update":
        case "cron.delete":
        case "cron.run":
        case "soul.list":
        case "soul.getActive":
        case "soul.switchSoul":
        case "agent.listAgents":
        case "agent.addAgent":
        case "agent.removeAgent":
        case "agent.updateAgent":
        case "auth.getOAuthStatus":
        case "auth.loginOAuth":
        case "auth.logoutOAuth":
        case "institutional.isLoggedIn":
        case "institutional.login":
        case "institutional.logout":
        case "settings.setAutoAnalyzerParam":
        case "settings.setAutoActionsParam":
        case "settings.setBrainParam":
        case "settings.setPromptDir":
        case "settings.setToolsDisabled":
        case "settings.getCitationStyles":
        case "render.citations":
        case "citations.resolveAuthorYear":
        case "zotero.getCollections":
        case "zotero.getTags":
        case "zotero.searchLibrary":
        case "zotero.getSelectedItems":
        case "model.list":
        case "taskContext.list":
        case "taskContext.create":
        case "taskContext.get":
        case "taskContext.addLink":
        case "taskContext.removeLink":
        case "taskContext.findByEntity":
        case "taskContext.updateStatus":
        case "taskContext.delete":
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
        case "backup.delete":
        case "tasks.list":
        case "tasks.cancel":
        case "tasks.markNotified": {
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
            case "config.updateProvider":
              api.config.updateProvider(payload);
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
            // ── Chat session RPC (for in-Hub Chat func) ──
            // Mirrors ChatWindowBridge.handleRequest — all delegate to buildLeaderoAPI().chat.*
            case "chat.listSessions":
              result = await api.chat.listSessions(payload?.soulId);
              break;
            case "chat.listSessionsPaged":
              result = await api.chat.listSessionsPaged(payload?.soulId, {
                limit: payload?.limit,
                offset: payload?.offset,
              });
              break;
            case "chat.createSession":
              result = await api.chat.createSession(
                payload?.soulId || this._chatSoulId,
                payload?.context,
              );
              break;
            case "chat.deleteSession":
              await api.chat.deleteSession(payload?.id);
              result = { success: true };
              break;
            case "chat.getMessages":
              result = await api.chat.getMessages(payload?.sessionId);
              break;
            case "chat.searchSessions":
              result = await api.chat.searchSessions(
                payload?.query,
                payload?.soulId,
              );
              break;
            case "chat.updateSessionTitle":
              await api.chat.updateSessionTitle(payload?.id, payload?.title);
              result = { success: true };
              break;
            case "chat.addMessage":
              result = await api.chat.addMessage(
                payload?.sessionId,
                payload?.soulId,
                payload?.role,
                payload?.content,
                payload?.metadata,
              );
              break;
            case "chat.clearSessionMessages":
              await api.chat.clearSessionMessages(payload?.sessionId);
              result = { success: true };
              break;
            case "chat.updateMessage":
              result = await api.chat.updateMessage(
                payload?.id,
                payload?.newContent,
              );
              break;
            case "chat.searchMessages":
              result = await api.chat.searchMessages(
                payload?.sessionId,
                payload?.query,
              );
              break;
            // ── Cron management (for Hub Settings panel) ──
            case "cron.list": {
              const { default: cronScheduler } =
                await import("../../core/cron/CronScheduler");
              await cronScheduler.initialize();
              result = await cronScheduler.listJobs();
              break;
            }
            case "cron.create": {
              const { default: cronScheduler } =
                await import("../../core/cron/CronScheduler");
              await cronScheduler.initialize();
              result = await cronScheduler.addJob(payload);
              break;
            }
            case "cron.update": {
              const { default: cronScheduler } =
                await import("../../core/cron/CronScheduler");
              await cronScheduler.initialize();
              result = await cronScheduler.updateJob(
                payload?.id,
                payload?.patch,
              );
              break;
            }
            case "cron.delete": {
              const { default: cronScheduler } =
                await import("../../core/cron/CronScheduler");
              await cronScheduler.initialize();
              await cronScheduler.removeJob(payload?.id);
              result = { success: true };
              break;
            }
            case "cron.run": {
              const { default: cronScheduler } =
                await import("../../core/cron/CronScheduler");
              await cronScheduler.initialize();
              result = await cronScheduler.runJob(payload?.id);
              break;
            }
            case "soul.list":
              result = await api.soul.list();
              break;
            case "soul.getActive":
              result = api.soul.getActive();
              break;
            case "soul.switchSoul":
              result = api.soul.switchSoul(payload?.id);
              break;
            case "tasks.list":
              result = await api.tasks.list();
              break;
            case "tasks.cancel":
              result = await api.tasks.cancel(payload?.taskId);
              break;
            case "tasks.markNotified":
              result = await api.tasks.markNotified(payload?.taskId);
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
              } catch (e) {
                Zotero.debug("[Leadero] " + e);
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
            case "settings.getCitationStyles": {
              result = await api.settings.getCitationStyles();
              break;
            }
            case "render.citations": {
              result = await api.render.citations(
                payload?.itemIds,
                payload?.style,
              );
              break;
            }
            // (Author, Year) citation-click resolution → item(s) for navigation
            case "citations.resolveAuthorYear": {
              result = await api.citations.resolveAuthorYear(
                payload?.author,
                payload?.year,
              );
              break;
            }
            case "zotero.getCollections":
              result = await api.zotero.getCollections();
              break;
            case "zotero.getTags":
              result = await api.zotero.getTags();
              break;
            case "zotero.searchLibrary":
              result = await api.zotero.searchLibrary(
                payload?.query,
                payload?.maxResults,
              );
              break;
            case "zotero.getSelectedItems":
              result = await api.zotero.getSelectedItems();
              break;
            case "model.list":
              result = await api.model.list();
              break;
            case "taskContext.list":
              result = await api.taskContext.list(payload);
              break;
            case "taskContext.create":
              result = await api.taskContext.create(
                payload?.label,
                payload?.scale,
                payload?.description,
              );
              break;
            case "taskContext.get":
              result = await api.taskContext.get(payload?.contextId);
              break;
            case "taskContext.addLink":
              result = await api.taskContext.addLink(
                payload?.contextId,
                payload?.kind,
                payload?.entityId,
                payload?.role,
              );
              break;
            case "taskContext.removeLink":
              result = await api.taskContext.removeLink(
                payload?.contextId,
                payload?.kind,
                payload?.entityId,
              );
              break;
            case "taskContext.findByEntity":
              result = await api.taskContext.findByEntity(
                payload?.kind,
                payload?.entityId,
              );
              break;
            case "taskContext.updateStatus":
              result = await api.taskContext.updateStatus(
                payload?.contextId,
                payload?.status,
              );
              break;
            case "taskContext.delete":
              result = await api.taskContext.delete(payload?.contextId);
              break;
            case "agent.listAgents":
              result = await api.agent.listAgents();
              break;
            case "agent.addAgent":
              await api.agent.addAgent(payload);
              result = { success: true };
              break;
            case "agent.removeAgent":
              await api.agent.removeAgent(payload?.id);
              result = { success: true };
              break;
            case "agent.updateAgent":
              result = await api.agent.updateAgent(payload?.id, payload?.patch);
              break;
            case "auth.getOAuthStatus":
              result = await api.auth.getOAuthStatus(payload?.providerId);
              break;
            case "auth.loginOAuth":
              await api.auth.loginOAuth(payload?.providerId);
              result = { success: true };
              break;
            case "auth.logoutOAuth":
              await api.auth.logoutOAuth(payload?.providerId);
              result = { success: true };
              break;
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
