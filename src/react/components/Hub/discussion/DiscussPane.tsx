/**
 * DiscussPane — 讨论室主页面（HubFunc "discuss"）。
 *
 * 群聊化模型（2026-08-21 改造）：零设置入口——hero 输入框说一句话即开讨论
 * （自动召集相关角色 + 路由器接管发言节奏）；"自定义召集"向导降级为可选。
 * 布局：hub-grid-discussion 双栏（左消息流 + 右控制面板），spec §20.1 衍生
 * 变体。事件订阅走 onBackendEvent（AgentEventBus → HubWindowBridge 扇出的
 * discussion:* 事件），RPC 走 hubRequest。
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import SectionHeader from "@/components/ui/SectionHeader";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Textarea } from "@/components/ui/textarea";
import { SearchInput } from "@/components/ui/SearchInput";
import { useAutoResize } from "../../../hooks/useAutoResize";
import { hubRequest } from "../../../utils/hubBridge";
import { bridgeRequest, onBackendEvent } from "../../../utils/bridge";
import { getString } from "../../../utils/locale";
import { DISCUSSION_EVENTS } from "../../../../types/discussion";
import type {
  DiscussionSession,
  DiscussionMessage,
} from "../../../../types/discussion";
import type { SoulConfig } from "../../../../types/soul";
import type { HubFunc } from "../hubTypes";
import { discussSeedAtom } from "../../../atoms/discussion";
import { mapToolToFocus } from "../../../atoms/dashboardAtom";
import type { DashboardFocus } from "../../../atoms/dashboardAtom";
import { DiscussionSetupDialog } from "./DiscussionSetupDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PHASE_TAB_IDS } from "./discussionUi";
import { DiscussionMessageList } from "./DiscussionMessageList";
import { DiscussionPanel } from "./DiscussionPanel";
import { DiscussionInterjectInput } from "./DiscussionInterjectInput";

interface DiscussionPaneProps {
  isActive?: boolean;
  /** 跨页跳转（模型预检横幅 → 设置页） */
  onSwitchFunc?: (func: HubFunc) => void;
}

interface SoulListResponse {
  souls: SoulConfig[];
}

/** 群聊化入口：hero 输入框——说一句话即开（§16.5 键盘约定：Enter 发送）。
 *  busy 期间按钮显示"正在召集…"；失败信息持久显示（下次尝试清除）。
 *  论文锚定（2026-08-21 裁决：自动 + 手动兜底）：挂载时主窗口恰好单选一篇
 *  文献型条目则自动锚定；未锚定时「锚定文献」按钮展开 searchLibrary 搜索。 */
interface AnchorItem {
  id: number;
  title: string;
}

/** 非文献型条目不作为讨论锚点（attachment/note 无可讨论的学术内容） */
const NON_LITERATURE_TYPES = new Set(["attachment", "note"]);

function QuickStartHero({
  onSubmit,
}: {
  onSubmit: (
    text: string,
    topicItemId?: number,
  ) => Promise<string | undefined>;
}): React.ReactElement {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(160);
  const [anchor, setAnchor] = useState<AnchorItem | null>(null);
  const [anchorSearchOpen, setAnchorSearchOpen] = useState(false);
  const [anchorQuery, setAnchorQuery] = useState("");
  const [anchorResults, setAnchorResults] = useState<AnchorItem[] | null>(null);
  const [anchorSearching, setAnchorSearching] = useState(false);

  useEffect(() => {
    if (textareaRef.current) resize(textareaRef.current);
  }, [text, resize]);

  // 自动识别：挂载时主窗口单选一篇文献 → 自动锚定（多选/无选中不预填）
  useEffect(() => {
    void (async () => {
      try {
        const items = await hubRequest<
          Array<{ id: number; title: string; data?: { itemType?: string } }>
        >("zotero.getSelectedItems");
        const lit = (items ?? []).filter(
          (it) =>
            typeof it?.id === "number" &&
            it?.data?.itemType &&
            !NON_LITERATURE_TYPES.has(it.data.itemType),
        );
        if (lit.length === 1) {
          setAnchor({ id: lit[0].id, title: lit[0].title ?? String(lit[0].id) });
        }
      } catch {
        /* 桥不可用/无选中——静默，手动兜底仍可用 */
      }
    })();
  }, []);

  // 手动兜底：searchLibrary 检索（debounce 400ms，同 setup 向导）
  useEffect(() => {
    if (!anchorSearchOpen) return;
    const q = anchorQuery.trim();
    if (!q) {
      setAnchorResults(null);
      return;
    }
    setAnchorSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await bridgeRequest<AnchorItem[]>(
          "zotero.searchLibrary",
          { query: q, maxResults: 8 },
        );
        setAnchorResults(results ?? []);
      } catch {
        setAnchorResults([]);
      } finally {
        setAnchorSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [anchorQuery, anchorSearchOpen]);

  const pickAnchor = (item: AnchorItem) => {
    setAnchor(item);
    setAnchorSearchOpen(false);
    setAnchorQuery("");
    setAnchorResults(null);
    if (textareaRef.current) textareaRef.current.focus();
  };

  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    const err = await onSubmit(value, anchor?.id);
    setBusy(false);
    if (err) {
      setError(err);
    } else {
      setText("");
    }
  };

  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="rounded-[10px] border border-input bg-[color:var(--fill-senary)] px-[var(--space-3)] py-[var(--space-2)] transition-colors focus-within:border-[color:var(--accent-blue)]">
        <Textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={3}
          aria-label={getString("discussion-quickstart-placeholder")}
          placeholder={getString("discussion-quickstart-placeholder")}
          className="min-h-[66px] w-full resize-none border-0 bg-transparent p-0 [font:var(--ui-font-meta)] leading-relaxed focus-visible:ring-0 focus-visible:outline-none"
        />
      </div>
      {/* 论文锚定行：已锚定 chip（可清除）/ 未锚定「锚定文献」按钮 + 搜索兜底 */}
      {anchor ? (
        <div className="flex items-center gap-[var(--space-2)] rounded-md border border-border px-[var(--space-2)] py-[var(--space-1)]">
          <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)] text-foreground">
            {anchor.title}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAnchor(null)}
          >
            {getString("discussion-clear-selection")}
          </Button>
        </div>
      ) : anchorSearchOpen ? (
        <div className="flex flex-col gap-[var(--space-1)]">
          <SearchInput
            size="sm"
            autoFocus
            value={anchorQuery}
            onChange={(e) => setAnchorQuery(e.target.value)}
            placeholder={getString("discussion-setup-item-placeholder")}
          />
          {anchorResults && (
            <ul className="flex max-h-40 flex-col overflow-y-auto scrollbar">
              {anchorResults.map((item) => (
                <li key={item.id}>
                  <Button
                    variant="ghost"
                    className="flex min-h-[var(--row-height-md)] w-full items-center rounded-md px-[var(--space-2)] text-left"
                    onClick={() => pickAnchor(item)}
                  >
                    <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)] text-foreground">
                      {item.title}
                    </span>
                  </Button>
                </li>
              ))}
              {anchorResults.length === 0 && !anchorSearching && (
                <li className="px-[var(--space-2)] py-[var(--space-2)] [font:var(--ui-font-meta)] text-muted-foreground">
                  —
                </li>
              )}
            </ul>
          )}
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAnchorSearchOpen(false);
                setAnchorQuery("");
                setAnchorResults(null);
              }}
            >
              {getString("discussion-anchor-cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAnchorSearchOpen(true)}
          >
            {getString("discussion-anchor-button")}
          </Button>
        </div>
      )}
      <div className="flex items-center justify-between gap-[var(--space-2)]">
        {error ? (
          <p role="alert" className="min-w-0 flex-1 [font:var(--ui-font-meta)] text-destructive">
            {error}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        <Button disabled={!text.trim() || busy} onClick={() => void submit()}>
          {busy
            ? getString("discussion-quickstart-busy")
            : getString("discussion-quickstart-send")}
        </Button>
      </div>
    </div>
  );
}

export function DiscussPane({
  isActive = true,
  onSwitchFunc,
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
    if (created?.id) setActiveId(created.id);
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

  /** fire-and-forget 动作的安全壳：后端防御性 throw（如会话已删/状态竞态）
   *  不再变成未捕获拒绝（resume bug 同类），改为拉真实状态让 UI 自校正 */
  const safeAction = (run: () => Promise<unknown>) => {
    void run().catch(() => {
      if (activeIdRef.current) void refreshSession(activeIdRef.current);
    });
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

  // 参与者中途增删（单写者经编排器 RPC；最少 2 位的守卫在面板侧）
  const handleAddParticipant = (soulId: string) => {
    if (!activeId || !session || session.participants.includes(soulId)) return;
    safeAction(() =>
      hubRequest("discussion.setParticipants", {
        sessionId: activeId,
        participants: [...session.participants, soulId],
      }).then((fresh) => {
        if (fresh) setSession(fresh as DiscussionSession);
      }),
    );
  };

  const handleRemoveParticipant = (soulId: string) => {
    if (!activeId || !session || session.participants.length <= 2) return;
    safeAction(() =>
      hubRequest("discussion.setParticipants", {
        sessionId: activeId,
        participants: session.participants.filter((p) => p !== soulId),
      }).then((fresh) => {
        if (fresh) setSession(fresh as DiscussionSession);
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

  // ── 渲染 ──────────────────────────────────────────────────

  if (loadError) {
    return (
      <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
        <SectionHeader
          title={getString("discussion-page-title")}
          desc={getString("discussion-page-sub")}
        />
        <ErrorState message={loadError} onRetry={() => void refreshList()} />
      </div>
    );
  }

  if (sessions === null) {
    return (
      <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
        <SectionHeader
          title={getString("discussion-page-title")}
          desc={getString("discussion-page-sub")}
        />
        <LoadingState />
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
      {!session ? (
        <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
          <SectionHeader
            title={getString("discussion-page-title")}
            desc={getString("discussion-page-sub")}
          />
          <div className="mt-[var(--space-8)] flex flex-col gap-[var(--space-4)]">
            {/* 模型预检横幅（无模型时讨论无法开口——先引导配置再玩） */}
            {noModel && (
              <div className="flex items-center justify-between gap-[var(--space-3)] shrink-0 py-[var(--space-2)] px-[var(--space-3)] bg-[var(--fill-quinary)] border border-[var(--fill-quarternary)] rounded-[var(--radius-md)]">
                <div className="text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] leading-[var(--leading-tight)]">
                  {getString("discussion-model-missing")}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onSwitchFunc?.("settings")}
                >
                  {getString("discussion-model-goto")}
                </Button>
              </div>
            )}
            {/* 群聊化入口：hero 输入框（零设置——说了就开） */}
            <QuickStartHero onSubmit={handleQuickStart} />
            {sessions.length === 0 ? (
              <EmptyState
                title={getString("discussion-empty-title")}
                desc={getString("discussion-empty-sub")}
              />
            ) : (
              <>
                <div>
                  <Button variant="outline" onClick={() => setSetupOpen(true)}>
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
                        <span className="min-w-0 truncate [font:var(--ui-font-meta)] text-foreground">
                          {s.title}
                        </span>
                        <span className="flex min-w-0 items-center gap-[var(--space-1-5)] [font:var(--ui-font-caption)] text-muted-foreground">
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
              <h2 className="min-w-0 flex-1 truncate [font:var(--ui-font-heading)] text-foreground">
                {session.title}
              </h2>
            </div>
            {/* 重启中断横幅（write-ahead 恢复入口） */}
            {session.status === "interrupted" && (
              <div className="flex flex-wrap items-center gap-[var(--space-2)] border-b border-border bg-[color:var(--fill-senary)] px-[var(--space-3)] py-[var(--space-2)]">
                <p className="min-w-0 flex-1 [font:var(--ui-font-meta)] text-muted-foreground">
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
              workingHint={
                session.status === "running" &&
                !speakingSoulId &&
                session.participants.length === 0
                  ? getString("discussion-quickstart-busy")
                  : null
              }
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
            onContinueSolo={handleContinueSolo}
            dashboardFocus={dashboardFocus}
            onCancelTurn={handleCancelTurn}
            onStop={handleStop}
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
            tokenTotal={tokenTotal}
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
