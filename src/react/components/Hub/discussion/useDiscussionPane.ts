/**
 * useDiscussionPane — 讨论室主状态与动作 hook（仿 useResearchHub 范式）。
 *
 * 承载 DiscussPane 的全部状态：会话列表/当前会话/消息/souls/发言占位/
 * 审批队列/看板舞台，数据加载（hubRequest RPC）、discussion:* 事件订阅
 * （onBackendEvent）、全部动作 handler。视图组装留在 DiscussPane.tsx。
 * 从 DiscussPane.tsx 拆出（2026-08-22 组件复杂度整理批），逻辑逐字保留。
 *
 * @module react/components/Hub/discussion/useDiscussionPane
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { hubRequest } from "../../../utils/hubBridge";
import { bridgeRequest, onBackendEvent } from "../../../utils/bridge";
import { getString } from "../../../utils/locale";
import { DISCUSSION_EVENTS } from "../../../../types/discussion";
import type {
  DiscussionSession,
  DiscussionMessage,
} from "../../../../types/discussion";
import type { SoulConfig } from "../../../../types/soul";
import { discussSeedAtom } from "../../../atoms/discussion";
import { mapToolToFocus } from "../../../atoms/dashboardAtom";
import type { DashboardFocus } from "../../../atoms/dashboardAtom";

interface SoulListResponse {
  souls: SoulConfig[];
}

export function useDiscussionPane(isActive: boolean) {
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
  /** 模型预检：无 chat/agent 模型时 hero 上方横幅（对齐 ChatPane no-model 语义） */
  const [noModel, setNoModel] = useState(false);
  /** 看板舞台数据（融合 Stage 2 T2.4：TURN_PROGRESS 的 tools 经
   *  mapToolToFocus 映射；讨论作用域本地态，不写全局 dashboardFocusAtom） */
  const [dashboardFocus, setDashboardFocus] = useState<DashboardFocus | null>(
    null,
  );
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  // 深链 seed（融合 Stage 2）：hub.open { tab:"discuss", seedSessionId } 写入，
  // 激活时消费——先刷新列表（含新会话）再跳转，随后清空（一次性语义）
  const discussSeed = useAtomValue(discussSeedAtom);
  const setDiscussSeed = useSetAtom(discussSeedAtom);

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
      const s = await hubRequest<DiscussionSession | null>("discussion.get", {
        sessionId: id,
      });
      if (s) setSession(s);
    } catch {
      /* 会话可能刚被删除 */
    }
  }, []);

  const loadMessages = useCallback(async (id: string) => {
    try {
      const msgs = await hubRequest<DiscussionMessage[]>(
        "discussion.getMessages",
        { sessionId: id },
      );
      setMessages(msgs ?? []);
    } catch {
      /* 会话可能刚被删除——静默，列表刷新会收尾 */
    }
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

  // 模型预检（chat+agent 双查，同 useSessionManager 的 noChatModel 口径）
  useEffect(() => {
    if (!isActive) return;
    void (async () => {
      try {
        const [chatModel, agentModel] = await Promise.all([
          bridgeRequest<any>("config.getModelForFeature", { feature: "chat" }),
          bridgeRequest<any>("config.getModelForFeature", { feature: "agent" }),
        ]);
        setNoModel(!chatModel || !agentModel);
      } catch {
        /* 预检失败不拦路 */
      }
    })();
  }, [isActive]);

  // 深链 seed 消费：激活且列表就绪后跳到指定会话
  useEffect(() => {
    if (!isActive || !discussSeed) return;
    const seed = discussSeed;
    setDiscussSeed(null);
    void refreshList().then(() => setActiveId(seed));
  }, [isActive, discussSeed, setDiscussSeed, refreshList]);

  // activeId 变化 → 加载会话 + 消息；切换时清掉上一场的审批队列与发言
  // 指示（审批卡跨会话残留会指向已失效的 approvalId）
  useEffect(() => {
    if (!activeId) {
      setSession(null);
      setMessages([]);
      return;
    }
    setPendingApprovals([]);
    setSpeakingSoulId(null);
    void refreshSession(activeId);
    void loadMessages(activeId);
  }, [activeId, refreshSession, loadMessages]);

  // 反馈定时器清理
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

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
        // 加入/移出参与者会改名单——system 消息落地时同步刷新会话；
        // 现场造人的 guest 角色不在本地 souls 缓存里，一并刷新名字解析
        if (p.message.role === "system" && activeIdRef.current) {
          void refreshSession(activeIdRef.current);
          void bridgeRequest<SoulListResponse>("soul.list")
            .then((res) => {
              const list = Array.isArray(res) ? res : res?.souls ?? [];
              setSouls(list);
            })
            .catch(() => {});
        }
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
        setSession((prev) => (prev ? { ...prev, status: p.status } : prev));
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
      onBackendEvent(DISCUSSION_EVENTS.TURN_PROGRESS, (p: any) => {
        if (p?.sessionId !== activeIdRef.current) return;
        // 同 chat 面的看板映射口径（useProgressEvents）：成功且有结果的
        // 工具 → 可视化 focus；切换会话不清理（舞台可回看本场产物）
        const tools = p?.info?.tools ?? p?.tools;
        if (!Array.isArray(tools)) return;
        for (const tool of tools) {
          if (tool?.success && tool?.result) {
            const focus = mapToolToFocus(tool.name, tool.result);
            if (focus) setDashboardFocus(focus);
          }
        }
      }),
      onBackendEvent(DISCUSSION_EVENTS.APPROVAL_REQUEST, (p: any) => {
        if (p?.sessionId !== activeIdRef.current || !p?.approvalId) return;
        // 队列：一次 turn 批量审批请求逐卡并排（去重防事件重放）
        setPendingApprovals((prev) =>
          prev.some((a) => a.approvalId === p.approvalId)
            ? prev
            : [
                ...prev,
                {
                  approvalId: p.approvalId,
                  toolId: p.toolId,
                  argsSummary: p.argsSummary,
                },
              ],
        );
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [refreshSession]);

  // ── 动作 ──────────────────────────────────────────────────

  const showNotice = (text: string, tone: "ok" | "error" = "ok") => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice({ text, tone });
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2500);
  };

  /** fire-and-forget 动作的安全壳：后端防御性 throw（如会话已删/状态竞态）
   *  不再变成未捕获拒绝（resume bug 同类），改为拉真实状态让 UI 自校正 */
  const safeAction = (run: () => Promise<unknown>) => {
    void run().catch(() => {
      if (activeIdRef.current) void refreshSession(activeIdRef.current);
    });
  };

  // 群聊化入口：一句话快速开始（自动建场 + 召集 + 路由器接管）。
  // 返回错误文案给 hero 持久显示（区别于面板 2.5s notice——入口失败必须
  // 一直可见，否则用户只看到"毫无动作"）；topicItemId = hero 锚定的论文
  const handleQuickStart = async (
    text: string,
    topicItemId?: number,
  ): Promise<string | undefined> => {
    try {
      const created = await hubRequest<DiscussionSession>(
        "discussion.quickStart",
        { text, topicItemId },
        20000,
      );
      await refreshList();
      if (created?.id) setActiveId(created.id);
      return undefined;
    } catch (e: any) {
      return e?.message ?? String(e);
    }
  };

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
    if (created?.id) {
      setActiveId(created.id);
      // 向导建完直接开聊（对齐 hero「说了就开」心智，2026-08-23 用户裁决）：
      // create 落 idle 态，这里补一次 proceed 让第一轮发言立即启动
      void hubRequest("discussion.proceed", { sessionId: created.id }).catch(
        () => {},
      );
    }
  };

  // 临时角色创建后刷新 souls 列表（新角色已在对话框内自动勾选）
  const handleSoulCreated = () => {
    void bridgeRequest<SoulListResponse>("soul.list")
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.souls ?? [];
        setSouls(list);
      })
      .catch(() => {});
  };

  const handleIntervene = () => {
    if (!activeId) return;
    safeAction(() =>
      hubRequest("discussion.intervene", { sessionId: activeId }).then(
        () => {
          if (activeIdRef.current) {
            void refreshSession(activeIdRef.current);
            void loadMessages(activeIdRef.current);
          }
        },
      ),
    );
  };

  const handleGenerateSummary = () => {
    if (!activeId) return;
    setSummaryGenerating(true);
    void hubRequest<{ ok?: boolean; error?: string }>(
        "discussion.generateSummary",
        { sessionId: activeId },
      )
      .then((res) => {
        if (res?.ok === false) {
          showNotice(
            res.error
              ? `${getString("discussion-summary-generate-failed")} — ${res.error}`
              : getString("discussion-summary-generate-failed"),
            "error",
          );
        }
        if (activeIdRef.current) void refreshSession(activeIdRef.current);
      })
      .catch(() => {})
      .finally(() => setSummaryGenerating(false));
  };

  // 纪要导出（note=存 Zotero 附注 / markdown=复制剪贴板）；带用户反馈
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
    safeAction(() => hubRequest("discussion.proceed", { sessionId: activeId }));
  };

  const handlePickSpeaker = (soulId: string) => {
    if (!activeId) return;
    safeAction(() =>
      hubRequest("discussion.proceed", {
        sessionId: activeId,
        speakerSoulId: soulId,
      }),
    );
  };

  // 与参与者单独继续（融合 Stage 2 T2.3，2026-08-21 裁决：种子自动发送）：
  // 打开 Chat 窗口，soul = 该角色，initialPrompt = 纪要（无纪要时取最近
  // transcript 尾段，钳制 1500 字符）
  const handleContinueSolo = (soulId: string) => {
    if (!session) return;
    const summary =
      session.summary?.trim() ||
      messages
        .slice(-8)
        .map((m) => {
          const name =
            m.soulId === "user"
              ? getString("discussion-you")
              : souls.find((x) => x.id === m.soulId)?.name ?? m.soulId;
          return `${name}: ${m.content}`;
        })
        .join("\n")
        .slice(-1500);
    const seed = getString("discussion-solo-continue-prompt", {
      args: { title: session.title, summary },
    });
    void hubRequest("chat.open", { soulId, initialPrompt: seed })
      .then(() => showNotice(getString("discussion-solo-opened")))
      .catch(() => showNotice(getString("discussion-solo-failed"), "error"));
  };

  const handleInterject = (content: string) => {
    if (!activeId) return;
    safeAction(() =>
      hubRequest("discussion.interject", {
        sessionId: activeId,
        content,
      }),
    );
  };

  const handleCancelTurn = () => {
    if (!activeId) return;
    safeAction(() =>
      hubRequest("discussion.cancelTurn", { sessionId: activeId }),
    );
  };

  const handleStop = () => {
    if (!activeId) return;
    safeAction(() => hubRequest("discussion.stop", { sessionId: activeId }));
  };

  const handleResolveApproval = (
    approvalId: string,
    decision: "block" | "allow_once" | "allow_session",
  ) => {
    if (!activeId) return;
    setPendingApprovals((prev) =>
      prev.filter((a) => a.approvalId !== approvalId),
    );
    safeAction(() =>
      hubRequest("discussion.resolveApproval", {
        sessionId: activeId,
        approvalId,
        decision,
      }),
    );
  };

  // 自动讨论开关（乐观更新 + RPC）
  const handleToggleAutoAdvance = (next: boolean) => {
    if (!activeId) return;
    setSession((prev) =>
      prev
        ? { ...prev, turnState: { ...prev.turnState, autoAdvance: next } }
        : prev,
    );
    safeAction(() =>
      hubRequest("discussion.setTurnOptions", {
        sessionId: activeId,
        autoAdvance: next,
      }),
    );
  };

  // 参与者中途增删（后端读库-合并-写库原子操作：UI 拿本地旧名单拼接会把
  // 路由 join 刚拉进来的人覆盖掉；最少 2 位的守卫在面板侧）
  const handleAddParticipant = (soulId: string) => {
    if (!activeId || !session || session.participants.includes(soulId)) return;
    safeAction(() =>
      hubRequest<DiscussionSession>("discussion.addParticipant", {
        sessionId: activeId,
        soulId,
      }).then((fresh) => {
        if (fresh) setSession(fresh);
      }),
    );
  };

  const handleRemoveParticipant = (soulId: string) => {
    if (!activeId || !session || session.participants.length <= 2) return;
    safeAction(() =>
      hubRequest<DiscussionSession>("discussion.removeParticipant", {
        sessionId: activeId,
        soulId,
      }).then((fresh) => {
        if (fresh) setSession(fresh);
      }),
    );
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
    safeAction(() =>
      hubRequest("discussion.setTurnOptions", {
        sessionId: activeId,
        autoApproveSession: next,
      }),
    );
  };

  const handleResume = () => {
    if (!activeId) return;
    // 乐观隐藏横幅；后端竞态下 resume 幂等返回真实状态 → UI 自校正；
    // 失败兜底刷新（不再产生未捕获拒绝）
    setSession((prev) => (prev ? { ...prev, status: "paused" } : prev));
    void hubRequest("discussion.resume", { sessionId: activeId })
      .then((fresh) => {
        if (fresh) setSession(fresh as DiscussionSession);
      })
      .catch(() => {
        if (activeIdRef.current) void refreshSession(activeIdRef.current);
      });
  };

  // 本场 token 消耗（参与者轮次 metadata.tokens.totalTokens 汇总；
  // 主持人一次性调用未计——展示口径为"发言消耗"）
  const tokenTotal = messages.reduce(
    (sum, m) => sum + (m.metadata?.tokens?.totalTokens ?? 0),
    0,
  );

  return {
    // 状态
    sessions,
    loadError,
    activeId,
    setActiveId,
    session,
    messages,
    souls,
    speakingSoulId,
    pendingApprovals,
    notice,
    setupOpen,
    setSetupOpen,
    summaryGenerating,
    deleteTarget,
    setDeleteTarget,
    noModel,
    dashboardFocus,
    tokenTotal,
    // 动作
    refreshList,
    handleQuickStart,
    handleCreate,
    handleSoulCreated,
    handleIntervene,
    handleGenerateSummary,
    handleExportSummary,
    handleDelete,
    handleContinue,
    handlePickSpeaker,
    handleContinueSolo,
    handleInterject,
    handleCancelTurn,
    handleStop,
    handleResolveApproval,
    handleToggleAutoAdvance,
    handleAddParticipant,
    handleRemoveParticipant,
    handleCopyTranscript,
    handleToggleAutoApprove,
    handleResume,
  };
}
