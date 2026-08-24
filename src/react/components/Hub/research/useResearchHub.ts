/**
 * useResearchHub — stateful store for the Hub Research pane.
 *
 * Extracted verbatim from ResearchDashboard.tsx:66-383 (state / refs / notify /
 * loadSessions / subscribe / handlers). The render layer stays in the pane
 * component (Task 5) — this hook owns state only.
 *
 * Bridge: uses shared getBridge() from utils/bridge.ts, which detects
 * __bridge (standalone) and __hubBridge (Hub iframe) transparently.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { getString } from "../../../utils/locale";
import { copyText } from "../../../utils/clipboard";
import { toErrorMessage } from "../../../utils/error";
import { bridgeRequest, getBridge } from "../../../utils/bridge";
import { researchRequest } from "../../Research/researchRequest";
import { accumulateProgress } from "../../../hooks/useProgressAccumulator";
import type {
  ResearchDashView,
  ResearchSessionSummary,
} from "../../../atoms/researchWindow";
import type {
  ResearchConfig,
  ResearchReport,
} from "../../../../core/research/types";

const getActiveBridge = (): any => {
  const b = getBridge();
  if (!b) throw new Error("Bridge not available");
  return b;
};

type Notification = {
  type: "success" | "error" | "info";
  message: string;
} | null;

/* ── Helpers (copied from ResearchDashboard module scope) ── */

function statusToView(status: string): ResearchDashView {
  switch (status) {
    case "executing":
      return "active";
    case "paused":
      return "active";
    case "completed":
      return "completed";
    case "failed":
      return "completed";
    case "cancelled":
      return "completed";
    default:
      console.warn(`[Leadero] statusToView: unknown status "${status}", falling back to empty view`);
      return "empty";
  }
}

export function useResearchHub() {
  /* ── State (ResearchDashboard:66-103) ── */
  const [view, setView] = useState<ResearchDashView>("empty");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ResearchSessionSummary[]>([]);
  // Track sessions that have already triggered a refresh on their first
  // progress event. handleStartResearch 调用后立即 loadSessions()，但 session 的
  // status 字段可能在首个 progress 事件时才更新为最新阶段（PipelineEngine 在
  // afterInit 前 saveSession，status:"executing"；后续阶段推进时 status 才细化）。
  // 首个 progress 触发额外一次 loadSessions 让任务列表显示最新状态。经核实此 ref
  // 是"刷新时机优化"，非"等待 session 落地"（session 早已持久化）。
  const sessionFirstLoadDoneRef = useRef<Set<string>>(new Set());
  const [progress, setProgress] = useState<{
    version: number;
    phaseEvents: any[];
    latestDetail: string;
    stage: string;
    dimensions: string[];
    sections: string[];
    toolCallCount: number;
    warnings: string[];
    /** Per-subtask durations (ms), parallel to dimensions/sections arrays */
    dimensionsDurations?: (number | undefined)[];
    sectionsDurations?: (number | undefined)[];
    /** Per-phase durations (ms), keyed by phase display name (e.g. 'deep-dive').
     *  Accumulated from 'phase-complete' events in accumulateProgress. */
    phaseDurations?: Record<string, number>;
    semanticProgress?: {
      evidenceCount: number;
      dimensionsDiscovered: number;
      dimensionsInvestigated: number;
      learningsCount: number;
      warningsCount: number;
      sectionsCompleted: number;
      sectionsTotal: number;
    };
    directionHint?:
      | "on_track"
      | "exploring"
      | "narrowing"
      | "stuck"
      | "pivoting";
    directionDescription?: string;
    /** Latest alternative path evaluation (from PATH_EVALUATED events) */
    latestAlternativePath?: {
      iteration: number;
      chosen: Array<{ id: string; name: string; arguments: string }>;
      rejected: Array<{ id: string; name: string; arguments: string; reason: string }>;
      reason: string;
    };
  }>({
    version: 0,
    phaseEvents: [] as unknown[],
    latestDetail: "",
    stage: "",
    dimensions: [] as string[],
    sections: [] as string[],
    toolCallCount: 0,
    warnings: [] as string[],
  });
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState<Notification>(null);

  /* ── Notification with auto-dismiss (ResearchDashboard:114-130) ── */
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // UX-L21: notify 支持 info（中性蓝色）——Banner (ui/alert.tsx BannerTone)
  // 本就支持 success/error/info 三色。error 需用户手动关闭；success/info 3s
  // 自动消失。
  const notify = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      setNotification({ type, message });
      if (timerRef.current) clearTimeout(timerRef.current);
      if (type !== "error") {
        timerRef.current = setTimeout(() => setNotification(null), 3000);
      }
    },
    [],
  );

  const dismissNotification = useCallback(() => {
    setNotification(null);
  }, []);

  /* ── Load sessions (ResearchDashboard:133-147) ── */
  const loadSessions = useCallback(async () => {
    try {
      const result = await researchRequest<ResearchSessionSummary[]>(
        "research.listSessions",
      );
      if (Array.isArray(result)) {
        setSessions(result);
      }
    } catch (e: unknown) {
      notify("error", toErrorMessage(e) || getString("research-load-failed"));
    }
    setLoading(false);
  }, [notify]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  /* ── Subscribe to notifications (ResearchDashboard:150-255) ── */
  useEffect(() => {
    // cancelled flag: async 订阅回调在 await 后须检查，防止卸载后 setState
    let cancelled = false;

    const mergeProgress = (info: any) => {
      if (cancelled) return;
      const sid = info?.sessionId;
      if (
        sid &&
        typeof sid === "string" &&
        !sessionFirstLoadDoneRef.current.has(sid)
      ) {
        sessionFirstLoadDoneRef.current.add(sid);
        loadSessions();
      }

      setProgress((prev) => accumulateProgress(prev, info));
    };

    // Dedicated channel from ResearchWindowBridge (standalone research window)
    const unsubDedicated = getActiveBridge().on(
      "research.progress",
      mergeProgress,
    );
    // Generic progress channel from ChatWindowBridge (chat-initiated research)
    const unsubGeneric = getActiveBridge().on("progress", (event: any) => {
      if (cancelled) return;
      if (event?.type === "research_progress" && event?.info) {
        mergeProgress(event.info);
      }
      // State-transition events from ChatWindowBridge refresh the session list
      if (event?.type === "research_paused" || event?.type === "error") {
        loadSessions();
      }
    });

    const unsubCompleted = getActiveBridge().on(
      "research.completed",
      async (payload: any) => {
        // Refresh sessions list, switch selected session to completed view
        await loadSessions();
        if (cancelled) return;
        if (payload?.sessionId) {
          setSelectedId(payload.sessionId);
          setView("completed");
        }
      },
    );

    const unsubPaused = getActiveBridge().on(
      "research.paused",
      async (payload: any) => {
        await loadSessions();
        if (cancelled) return;
        // I2 UI side: surface pause visibly. Previously only refreshed sessions
        // silently — user saw spinner and thought pipeline was still running.
        // UX-L21: 暂停是可恢复的中性状态，不是成功事件——原绿色 success 通知
        // 语义误导，改 info（蓝色中性 Banner）。
        notify("info", getString("research-paused"));
        if (payload?.sessionId) {
          setSelectedId(payload.sessionId);
          setView("active");
        }
      },
    );

    const unsubError = getActiveBridge().on(
      "research.error",
      async (payload: any) => {
        await loadSessions();
        if (cancelled) return;
        // C1: surface error visibly to user. Previously only switched view silently —
        // user saw empty completed page with no indication of failure.
        notify("error", payload?.error || getString("research-failed"));
        if (payload?.sessionId) {
          setSelectedId(payload.sessionId);
          setView("completed");
        }
      },
    );

    return () => {
      cancelled = true;
      unsubDedicated();
      unsubGeneric();
      unsubCompleted();
      unsubPaused();
      unsubError();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSessions]);

  /* ── Selected session (ResearchDashboard:261) ── */
  // useMemo：sessions/selectedId 不变时引用稳定，避免作为下游 useCallback/handler 的
  // deps 频繁变动触发重建（原每次渲染 O(n) find 且引用每次都变）。
  const selectedSession = useMemo(
    () => sessions.find((s) => s.sessionId === selectedId) ?? null,
    [sessions, selectedId],
  );

  /* ── 启动期就绪信号（无需超时兜底） ──
   * research.start 是 fire-and-forget，bridge 立即返回 sessionId。关键事实（经后端
   * 核实 PipelineEngine.ts:149-159）：session 在 afterInit *之前* 就由 saveSession
   * 持久化了（status:"executing"），故 handleStartResearch 后的 loadSessions() 能立刻
   * 拉到 → selectedSession 非空 → ResearchPane 进入 active 视图，不再依赖"首个 progress
   * 事件"作为就绪信号。
   *
   * engine 真正的失败一定会通过 research.error 通知送达（订阅见上方 effect），
   * afterInit 自身有 pre-search 60s 硬上限（research-task.ts:599），不会死循环。
   * 重复研究已被 _researchInProgress + engine.isRunning() 双重守卫挡住（HubWindowBridge）。
   * 故此处不需要超时兜底——若发生宿主级崩溃（Zotero 进程退出/bridge 断连），任何静态
   * 超时也救不了（listSessions 同样会失败）。ResearchPane 第 4 分支（view=active &&
   * selectedId && !selectedSession）的 spinner 仅在 session 极短暂未落地的窗口出现。
   */

  /* ── Handlers (ResearchDashboard:265-383) ── */

  // 以下 handler 全部 useCallback 包裹，使引用稳定——作为 props 下传给
  // ActiveResearchView / CompletedResearchView / TaskCard 等时不致每次渲染新建引用、
  // 使下游 React.memo 失效。deps 已逐项核对（selectedId / selectedSession / notify /
  // loadSessions），避免 stale closure。
  const handleTaskClick = useCallback((session: ResearchSessionSummary) => {
    setSelectedId(session.sessionId);
    setView(statusToView(session.status));
    setProgress((prev) => ({
      ...prev,
      version: 0,
      phaseEvents: [],
      latestDetail: "",
      stage: "",
      dimensions: [],
      sections: [],
      toolCallCount: 0,
      warnings: [],
      dimensionsDurations: undefined,
      sectionsDurations: undefined,
      phaseDurations: undefined,
      semanticProgress: undefined,
      directionHint: undefined,
      directionDescription: undefined,
    }));
  }, []);

  const handleNewResearch = useCallback(() => {
    setSelectedId(null);
    setView("new");
  }, []);

  const handleStartResearch = useCallback(
    async (config: ResearchConfig) => {
      // Preflight via FeatureReadiness (settings.readiness RPC): Deep Research
      // snapshots getModelForFeature("agent") at session start. Checking the
      // real resolution chain BEFORE research.start replaces the old
      // regex-sniffing of error text — the toast now fires before any work,
      // with an actionable message instead of a raw "start failed".
      try {
        const readiness = await bridgeRequest<any[]>("settings.readiness");
        const research = (readiness ?? []).find?.(
          (r: any) => r?.feature === "research",
        );
        if (research && !research.ready) {
          notify("error", getString("research-start-no-model"));
          return;
        }
      } catch (e) {
        if (typeof Zotero !== "undefined" && Zotero.debug) {
          Zotero.debug("[Leadero] " + e);
        }
        /* preflight is best-effort — let research.start surface real errors */
      }
      try {
        const result = await researchRequest<{ sessionId: string }>(
          "research.start",
          config,
        );
        if (result?.sessionId) {
          setSelectedId(result.sessionId);
          setView("active");
          await loadSessions();
        }
      } catch (e: unknown) {
        notify(
          "error",
          toErrorMessage(e) || getString("research-start-failed"),
        );
      }
    },
    [loadSessions, notify],
  );

  const handleCancel = useCallback(async () => {
    if (!selectedId) return;
    try {
      await researchRequest("research.cancel", { sessionId: selectedId });
    } catch (e: unknown) {
      notify("error", toErrorMessage(e) || getString("research-cancel-failed"));
    }
  }, [selectedId, notify]);

  const handleResume = useCallback(async () => {
    if (!selectedId) return;
    // P0: clear the first-load marker so the resumed session gets a fresh
    // loadSessions() on its next progress event (the Set previously prevented
    // this because the id was already recorded from the earlier run).
    sessionFirstLoadDoneRef.current.delete(selectedId);
    try {
      await researchRequest("research.resume", { sessionId: selectedId });
    } catch (e: unknown) {
      notify("error", toErrorMessage(e) || getString("research-resume-failed"));
    }
  }, [selectedId, notify]);

  const handleDelete = useCallback(
    async (sessionId: string) => {
      try {
        await researchRequest("research.deleteSession", { sessionId });
        setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
        if (selectedId === sessionId) {
          setSelectedId(null);
          setView("empty");
        }
        notify("success", getString("research-delete-success"));
      } catch (e: unknown) {
        // P0: rollback optimistic update by reloading from backend so the user
        // does not lose the session visually after a failed delete.
        await loadSessions();
        notify(
          "error",
          toErrorMessage(e) || getString("research-delete-failed"),
        );
      }
    },
    [selectedId, notify, loadSessions],
  );

  const handleRetry = useCallback(async () => {
    if (!selectedSession) return;
    // Clear stale progress data from the previous failed run
    setProgress({
      version: 0,
      phaseEvents: [],
      latestDetail: "",
      stage: "",
      dimensions: [],
      sections: [],
      toolCallCount: 0,
      warnings: [],
      dimensionsDurations: undefined,
      sectionsDurations: undefined,
      phaseDurations: undefined,
      semanticProgress: undefined,
      directionHint: undefined,
      directionDescription: undefined,
    });
    try {
      await researchRequest("research.resume", {
        sessionId: selectedSession.sessionId,
      });
      setView("active");
      await loadSessions();
    } catch (e: unknown) {
      notify("error", toErrorMessage(e) || getString("research-retry-failed"));
    }
  }, [selectedSession, loadSessions, notify]);

  const handleCopy = useCallback(async () => {
    const report = selectedSession?.report as ResearchReport | undefined | null;
    const content = report?.fullContent || report?.summary || "";
    if (!content) return;
    const ok = await copyText(content);
    notify(ok ? "success" : "error", getString(ok ? "copy-success" : "copy-failed"));
  }, [selectedSession, notify]);

  const handleExport = useCallback(() => {
    const report = selectedSession?.report;
    const content = report?.fullContent || report?.summary || "";
    if (!content) {
      notify("error", getString("research-export-empty"));
      return;
    }
    try {
      const blob = new Blob([content], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `research-${selectedSession?.sessionId || Date.now()}.md`;
      // P0: revoke after a short delay so the browser can finish the async
      // download; immediate revoke in the original code caused flaky exports.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      a.click();
      notify("success", getString("research-export-success"));
    } catch (e) {
      if (typeof Zotero !== "undefined" && Zotero.debug) {
        Zotero.debug("[Leadero] " + e);
      }
      notify("error", getString("research-export-failed"));
    }
  }, [selectedSession, notify]);

  /* ── cancelNew (Task 6 MethodSelector needs it; mirrors NewResearchForm onCancel) ── */
  const cancelNew = useCallback(() => {
    // 读 sessions state（非 ref）—— 依赖 sessions 让 useCallback 在列表变化后拿到最新值
    setView(sessions.length > 0 ? "empty" : "new");
  }, [sessions]);

  return {
    view,
    selectedId,
    sessions,
    progress,
    loading,
    notification,
    selectedSession,
    handleTaskClick,
    handleNewResearch,
    handleStartResearch,
    handleCancel,
    handleResume,
    handleDelete,
    handleRetry,
    handleCopy,
    handleExport,
    dismissNotification,
    cancelNew,
    reload: loadSessions,
  };
}
