/**
 * DiscussPane — 讨论室主页面（HubFunc "discuss"，决策 3/8）。
 *
 * 布局：hub-grid-discussion 双栏（左消息流 + 右控制面板），
 * spec §20.1 衍生变体。事件订阅走 onBackendEvent（AgentEventBus →
 * HubWindowBridge 扇出的 discussion:* 事件），RPC 走 hubRequest。
 *
 * 批次 1 范围：创建（自由主题）/ 三阶段 / 暂停点推进 / 插话(steer) /
 * 取消发言 / 结束 / 重启恢复。批次 2：Facilitator LLM + 纪要。
 * 批次 3：paper item 锚定 + 临时角色内联创建 + 附注导出。
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { hubRequest } from "../../../utils/hubBridge";
import { bridgeRequest, onBackendEvent } from "../../../utils/bridge";
import { getString } from "../../../utils/locale";
import { DISCUSSION_EVENTS } from "../../../../types/discussion";
import type {
  DiscussionSession,
  DiscussionMessage,
  DiscussionPhase,
} from "../../../../types/discussion";
import type { SoulConfig } from "../../../../types/soul";
import { DiscussionSetupDialog } from "./DiscussionSetupDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PHASE_TAB_IDS } from "./discussionUi";
import { DiscussionMessageList } from "./DiscussionMessageList";
import { DiscussionPanel } from "./DiscussionPanel";
import { DiscussionInterjectInput } from "./DiscussionInterjectInput";

interface DiscussionPaneProps {
  isActive?: boolean;
}

interface SoulListResponse {
  souls: SoulConfig[];
}

export function DiscussPane({
  isActive = true,
}: DiscussionPaneProps): React.ReactElement {
  const [sessions, setSessions] = useState<DiscussionSession[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [session, setSession] = useState<DiscussionSession | null>(null);
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [souls, setSouls] = useState<SoulConfig[]>([]);
  const [speakingSoulId, setSpeakingSoulId] = useState<string | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<
    Array<{ approvalId: string; toolId: string; argsSummary: string }>
  >([]);
  /** 面板操作反馈（导出/复制/删除收尾），2.5s 自动清除 */
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [summaryGenerating, setSummaryGenerating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DiscussionSession | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  // ── 数据加载 ──────────────────────────────────────────────

  const refreshList = useCallback(async () => {
    try {
      const list = await hubRequest<DiscussionSession[]>("discussion.list");
      setSessions(list ?? []);
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e?.message ?? String(e));
    }
  }, []);

  const refreshSession = useCallback(async (id: string) => {
    try {
      const s = await hubRequest<DiscussionSession | null>(
        "discussion.get",
        { sessionId: id },
      );
      if (s) setSession(s);
    } catch {
      /* 会话可能刚被删除 */
    }
  }, []);

  const loadMessages = useCallback(async (id: string) => {
    const msgs = await hubRequest<DiscussionMessage[]>(
      "discussion.getMessages",
      { sessionId: id },
    );
    setMessages(msgs ?? []);
  }, []);

  // 激活时加载列表 + souls（静态）
  useEffect(() => {
    if (!isActive) return;
    void refreshList();
    if (souls.length === 0) {
      void bridgeRequest<SoulListResponse>("soul.list")
        .then((res) => {
          // soul.list 返回可见 souls（隐藏的 facilitator 不参与选择）
          const list = Array.isArray(res) ? res : res?.souls ?? [];
          setSouls(list);
        })
        .catch(() => {
          /* souls 加载失败不阻断——显示原始 id */
        });
    }
  }, [isActive, souls.length, refreshList]);

  // activeId 变化 → 加载会话 + 消息
  useEffect(() => {
    if (!activeId) {
      setSession(null);
      setMessages([]);
      return;
    }
    void refreshSession(activeId);
    void loadMessages(activeId);
  }, [activeId, refreshSession, loadMessages]);

  // ── 事件订阅（discussion:* → 局部状态更新） ───────────────

  useEffect(() => {
    const unsubs: Array<() => void> = [
      onBackendEvent(DISCUSSION_EVENTS.MESSAGE_SAVED, (p: any) => {
        if (p?.sessionId !== activeIdRef.current || !p?.message) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === p.message.id)) return prev;
          return [...prev, p.message as DiscussionMessage].sort(
            (a, b) => a.turnIndex - b.turnIndex,
          );
        });
      }),
      onBackendEvent(DISCUSSION_EVENTS.SPEAKER_START, (p: any) => {
        if (p?.sessionId !== activeIdRef.current) return;
        setSpeakingSoulId(p.soulId ?? null);
      }),
      onBackendEvent(DISCUSSION_EVENTS.SPEAKER_END, (p: any) => {
        if (p?.sessionId !== activeIdRef.current) return;
        setSpeakingSoulId(null);
        // turn 结束：清空审批队列（未决审批由引擎侧超时自动 Block）
        setPendingApprovals([]);
        // error/cancelled 落库走 message_saved；这里兜底刷新会话状态
        if (activeIdRef.current) void refreshSession(activeIdRef.current);
      }),
      onBackendEvent(DISCUSSION_EVENTS.STATUS_CHANGE, (p: any) => {
        if (p?.sessionId !== activeIdRef.current) return;
        setSession((prev) =>
          prev ? { ...prev, status: p.status } : prev,
        );
        if (p.status === "ended" || p.status === "paused") {
          if (activeIdRef.current) void refreshSession(activeIdRef.current);
        }
      }),
      onBackendEvent(DISCUSSION_EVENTS.PHASE_CHANGE, (p: any) => {
        if (p?.sessionId !== activeIdRef.current) return;
        if (activeIdRef.current) void refreshSession(activeIdRef.current);
      }),
      onBackendEvent(DISCUSSION_EVENTS.TURN_ERROR, (p: any) => {
        if (p?.sessionId !== activeIdRef.current) return;
        setSpeakingSoulId(null);
      }),
      onBackendEvent(DISCUSSION_EVENTS.APPROVAL_REQUEST, (p: any) => {
        if (p?.sessionId !== activeIdRef.current || !p?.approvalId) return;
        // 队列：一次 turn 批量审批请求逐卡并排（去重防事件重放）
        setPendingApprovals((prev) =>
          prev.some((a) => a.approvalId === p.approvalId)
            ? prev
            : [...prev, { approvalId: p.approvalId, toolId: p.toolId, argsSummary: p.argsSummary }],
        );
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [refreshSession]);

  // ── 动作 ──────────────────────────────────────────────────

  const handleCreate = async (opts: {
    participants: string[];
    topicItemId?: number;
    topicText?: string;
    title?: string;
  }) => {
    const created = await hubRequest<DiscussionSession>(
      "discussion.create",
      opts,
    );
    await refreshList();
    if (created?.id) setActiveId(created.id);
  };

  // B3：临时角色创建后刷新 souls 列表（新角色已在对话框内自动勾选）
  const handleSoulCreated = () => {
    void bridgeRequest<SoulListResponse>("soul.list")
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.souls ?? [];
        setSouls(list);
      })
      .catch(() => {});
  };

  // B2：主持人介入（LLM；失败降级在后端，这里只需刷新）
  const handleIntervene = () => {
    if (!activeId) return;
    void hubRequest("discussion.intervene", { sessionId: activeId }).then(
      () => {
        if (activeIdRef.current) {
          void refreshSession(activeIdRef.current);
          void loadMessages(activeIdRef.current);
        }
      },
    );
  };

  // B2：生成纪要
  const handleGenerateSummary = () => {
    if (!activeId) return;
    setSummaryGenerating(true);
    void hubRequest("discussion.generateSummary", { sessionId: activeId })
      .then((res) => {
        if (res?.ok === false) {
          window.alert?.(getString("discussion-summary-generate-failed"));
        }
        if (activeIdRef.current) void refreshSession(activeIdRef.current);
      })
      .catch(() => {})
      .finally(() => setSummaryGenerating(false));
  };

  // B3：纪要导出（note=存 Zotero 附注 / markdown=复制剪贴板）；带用户反馈
  const handleExportSummary = async (format: "note" | "markdown") => {
    if (!activeId) return;
    try {
      const res = await hubRequest<{ saved?: boolean; markdown?: string }>(
        "discussion.exportSummary",
        { sessionId: activeId, format },
      );
      if (format === "note" && res?.saved) {
        showNotice(getString("discussion-export-done"));
      } else if (format === "markdown" && res?.markdown) {
        await navigator.clipboard.writeText(res.markdown);
        showNotice(getString("discussion-export-done"));
      } else {
        showNotice(getString("discussion-export-copy-failed"), "error");
      }
    } catch {
      showNotice(getString("discussion-export-copy-failed"), "error");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await hubRequest("discussion.delete", { sessionId: target.id });
      if (activeId === target.id) setActiveId(null);
      await refreshList();
    } catch {
      // 发言仍在收尾（handler 8s 有界等待超时）——告知而非静默
      showNotice(getString("discussion-delete-winding"), "error");
    }
  };

  const handleContinue = () => {
    if (!activeId) return;
    void hubRequest("discussion.proceed", { sessionId: activeId });
  };

  const handlePickSpeaker = (soulId: string) => {
    if (!activeId) return;
    void hubRequest("discussion.proceed", {
      sessionId: activeId,
      speakerSoulId: soulId,
    });
  };

  const handleInterject = (content: string) => {
    if (!activeId) return;
    void hubRequest("discussion.interject", {
      sessionId: activeId,
      content,
    });
  };

  const handleCancelTurn = () => {
    if (!activeId) return;
    void hubRequest("discussion.cancelTurn", { sessionId: activeId });
  };

  const handleStop = () => {
    if (!activeId) return;
    void hubRequest("discussion.stop", { sessionId: activeId });
  };

  const handleTransitionPhase = (phase: DiscussionPhase) => {
    if (!activeId) return;
    void hubRequest("discussion.transitionPhase", {
      sessionId: activeId,
      phase,
    });
  };

  const showNotice = (text: string, tone: "ok" | "error" = "ok") => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice({ text, tone });
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2500);
  };

  const handleResolveApproval = (
    approvalId: string,
    decision: "block" | "allow_once" | "allow_session",
  ) => {
    if (!activeId) return;
    setPendingApprovals((prev) => prev.filter((a) => a.approvalId !== approvalId));
    void hubRequest("discussion.resolveApproval", {
      sessionId: activeId,
      approvalId,
      decision,
    });
  };

  // 决策 5 自动推进开关（乐观更新 + RPC）
  const handleToggleAutoAdvance = (next: boolean) => {
    if (!activeId) return;
    setSession((prev) =>
      prev ? { ...prev, turnState: { ...prev.turnState, autoAdvance: next } } : prev,
    );
    void hubRequest("discussion.setTurnOptions", {
      sessionId: activeId,
      autoAdvance: next,
    });
  };

  // 参与者中途增删（单写者经编排器 RPC；最少 2 位的守卫在面板侧）
  const handleAddParticipant = (soulId: string) => {
    if (!activeId || !session || session.participants.includes(soulId)) return;
    void hubRequest("discussion.setParticipants", {
      sessionId: activeId,
      participants: [...session.participants, soulId],
    }).then((fresh) => {
      if (fresh) setSession(fresh as DiscussionSession);
    });
  };

  const handleRemoveParticipant = (soulId: string) => {
    if (!activeId || !session || session.participants.length <= 2) return;
    void hubRequest("discussion.setParticipants", {
      sessionId: activeId,
      participants: session.participants.filter((p) => p !== soulId),
    }).then((fresh) => {
      if (fresh) setSession(fresh as DiscussionSession);
    });
  };

  // 复制讨论记录（纯 UI 侧组装——messages 已在本地状态）
  const handleCopyTranscript = async () => {
    const lines = messages.map((m) => {
      const name =
        m.soulId === "user"
          ? getString("discussion-you")
          : m.soulId === "discussion-facilitator"
            ? getString("discussion-facilitator-name")
            : souls.find((x) => x.id === m.soulId)?.name ?? m.soulId;
      return `${name}: ${m.content}`;
    });
    try {
      await navigator.clipboard.writeText(lines.join("\n\n"));
      showNotice(getString("discussion-export-done"));
    } catch {
      showNotice(getString("discussion-export-copy-failed"), "error");
    }
  };

  const handleToggleAutoApprove = (next: boolean) => {
    if (!activeId) return;
    setSession((prev) =>
      prev
        ? {
            ...prev,
            turnState: { ...prev.turnState, autoApproveSession: next },
          }
        : prev,
    );
    void hubRequest("discussion.setTurnOptions", {
      sessionId: activeId,
      autoApproveSession: next,
    });
  };

  const handleResume = () => {
    if (!activeId) return;
    void hubRequest("discussion.resume", { sessionId: activeId }).then(() => {
      void refreshSession(activeId);
    });
  };

  // ── 渲染 ──────────────────────────────────────────────────

  if (loadError) {
    return (
      <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-8)]">
        <ErrorState message={loadError} onRetry={() => void refreshList()} />
      </div>
    );
  }

  // 加载中
  if (sessions === null) {
    return (
      <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
        <LoadingState />
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
      {/* 页头：无活跃讨论时展示完整头 + 列表；有活跃讨论时紧凑头（返回 + 新建） */}
      {!session ? (
        <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
          <div className="mt-[var(--space-8)] flex flex-col gap-[var(--space-4)]">
            {sessions.length === 0 ? (
              <EmptyState
                title={getString("discussion-empty-title")}
                desc={getString("discussion-empty-sub")}
              >
                <Button onClick={() => setSetupOpen(true)}>
                  {getString("discussion-new")}
                </Button>
              </EmptyState>
            ) : (
              <>
                <div>
                  <Button onClick={() => setSetupOpen(true)}>
                    {getString("discussion-new")}
                  </Button>
                </div>
                <ul className="flex flex-col">
                  {sessions.map((s) => (
                    <li
                      key={s.id}
                      className="group flex items-center gap-[var(--space-1)]"
                    >
                      <Button
                        variant="ghost"
                        className="flex min-h-[var(--row-height-md)] min-w-0 flex-1 flex-col items-start justify-center gap-[var(--space-0-5)] rounded-md px-[var(--space-2)] text-left"
                        onClick={() => setActiveId(s.id)}
                      >
                        <span className="min-w-0 truncate text-[length:var(--text-sm)] text-foreground">
                          {s.title}
                        </span>
                        <span className="flex min-w-0 items-center gap-[var(--space-1-5)] text-[length:var(--text-3xs)] text-muted-foreground">
                          <span className="shrink-0">
                            {getString(`discussion-status-${s.status}` as any)}
                          </span>
                          <span className="shrink-0">
                            ·{" "}
                            {getString(
                              `discussion-phase-${PHASE_TAB_IDS[s.turnState.phase]}`,
                            )}
                          </span>
                          <span className="min-w-0 truncate">
                            · {s.participants.length} ·{" "}
                            {new Date(s.updatedAt).toLocaleDateString()}
                          </span>
                        </span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mr-[var(--space-1)] opacity-0 group-hover:opacity-100"
                        onClick={() => setDeleteTarget(s)}
                        aria-label={getString("discussion-delete")}
                      >
                        ×
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="hub-grid-discussion flex-1 min-h-0">
          {/* 左栏：消息流 + 插话输入 */}
          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex items-center gap-[var(--space-2)] border-b border-border px-[var(--space-3)] py-[var(--space-2)]">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActiveId(null)}
                aria-label={getString("discussion-page-title")}
              >
                ←
              </Button>
              <h2 className="min-w-0 flex-1 truncate text-[length:var(--text-base)] font-semibold text-foreground">
                {session.title}
              </h2>
            </div>
            {/* 重启中断横幅（write-ahead 恢复入口） */}
            {session.status === "interrupted" && (
              <div className="flex flex-wrap items-center gap-[var(--space-2)] border-b border-border bg-[color:var(--fill-senary)] px-[var(--space-3)] py-[var(--space-2)]">
                <p className="min-w-0 flex-1 text-[length:var(--text-xs)] text-muted-foreground">
                  {getString("discussion-interrupted-banner")}
                </p>
                <Button size="sm" onClick={handleResume}>
                  {getString("discussion-resume")}
                </Button>
                <Button size="sm" variant="outline" onClick={handleStop}>
                  {getString("discussion-abandon")}
                </Button>
              </div>
            )}
            <DiscussionMessageList
              messages={messages}
              speakingSoulId={speakingSoulId}
              souls={souls}
            />
            <DiscussionInterjectInput
              disabled={session.status === "ended"}
              running={session.status === "running"}
              onSend={handleInterject}
            />
          </div>

          {/* 右栏：控制面板 */}
          <DiscussionPanel
            session={session}
            messages={messages}
            souls={souls}
            speakingSoulId={speakingSoulId}
            pendingApprovals={pendingApprovals}
            onContinue={handleContinue}
            onPickSpeaker={handlePickSpeaker}
            onCancelTurn={handleCancelTurn}
            onStop={handleStop}
            onTransitionPhase={handleTransitionPhase}
            onResolveApproval={handleResolveApproval}
            onToggleAutoApprove={handleToggleAutoApprove}
            onToggleAutoAdvance={handleToggleAutoAdvance}
            onIntervene={handleIntervene}
            onGenerateSummary={handleGenerateSummary}
            onExportSummary={(f) => void handleExportSummary(f)}
            onCopyTranscript={() => void handleCopyTranscript()}
            onAddParticipant={handleAddParticipant}
            onRemoveParticipant={handleRemoveParticipant}
            summaryGenerating={summaryGenerating}
            notice={notice}
          />
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={getString("discussion-delete")}
        message={getString("discussion-delete-confirm")}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
      <DiscussionSetupDialog
        open={setupOpen}
        souls={souls}
        onOpenChange={setSetupOpen}
        onCreate={handleCreate}
        onSoulCreated={handleSoulCreated}
      />
    </div>
  );
}
