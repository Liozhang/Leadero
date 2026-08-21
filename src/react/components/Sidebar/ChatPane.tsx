/**
 * ChatPane — Full chat UI extracted from ChatWindow.
 *
 * This is the main chat interface used in:
 * - Standalone chat window (isWindow=true)
 * - Sidebar expanded view (future)
 *
 * Layout:
 *   ChatPane
 *   ├── Header (close, history, new session | mode, settings)
 *   ├── Content area (flex-1, min-h-0)
 *   │   ├── ThreadView (if has messages) OR HomePage (if empty)
 *   │   └── ThreadListView overlay (backdrop + panel)
 */

import React, { useRef, useState, useEffect } from "react";
import { researchStateAtom } from "../../atoms/research";
import { messagesAtom } from "../../atoms/chat";
import { sidebarViewAtom } from "../../atoms/sidebar";
import { useAtomValue } from "jotai";
import { useProgressEvents } from "../../hooks/useProgressEvents";
import { useSessionManager } from "../../hooks/useSessionManager";
import { useResearchWorkflow } from "../../hooks/useResearchWorkflow";
import { sendToBackend } from "../../utils/bridge";
import { prefsGetDynamic } from "../../utils/prefsHelpers";
import { getStore } from "../../store";
import { getString } from "../../utils/locale";
import { useLeaderoAPI } from "../../hooks/useLeaderoAPI";
import Button from "@/components/ui/button";
import { DismissibleLayer } from "@/components/ui/dismissible-layer";

import Header from "../Header";
import HomePage from "../HomePage";
import { SessionPane } from "./SessionPane";
import { SearchBar } from "../ChatSearch/SearchBar";
import { SearchResults } from "../ChatSearch/SearchResults";
import { MessageList } from "../MessageList/MessageList";
import { OverlayCards } from "../MessageList/MessageList";
import { ChatInput } from "../Input/ChatInput";
import { Toolbar } from "../Input/Toolbar";
import { ModelQuickSwitch } from "../Input/ModelQuickSwitch";
import { ResearchResumeCard } from "../Cards/ResearchResumeCard";
import { TaskListPanel } from "../Agent/TaskListPanel";
import { GlobeSpinner } from "@/components/ui/GlobeSpinner";
import { BookIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { SelectionActionBar } from "./SelectionActionBar";
import { AgentRail } from "./AgentRail";
import { ActionPanel } from "./ActionPanel";
import { BackgroundTasksSection } from "./BackgroundTasksSection";
import { SessionOutputSection } from "./SessionOutputSection";

export interface ChatPaneProps {
  sessionId: string;
  soulId: string;
  isWindow?: boolean;
  /** Sidebar location context (library or reader) */
  location?: "library" | "reader";
  /** Callback when user clicks back/close button. If not provided, button is hidden in sidebar mode. */
  onClose?: () => void;
}

export function ChatPane({
  sessionId,
  soulId,
  isWindow = false,
  location,
  onClose,
}: ChatPaneProps) {
  // Stable ref to wire research hook's showPausedResearch into session manager
  const showPausedResearchRef = useRef<() => void>(() => {});

  // API for the "open settings" CTA in the no-model banner
  const api = useLeaderoAPI();

  // Read globe animation pref (default true until loaded)
  const [globeAnimated, setGlobeAnimated] = useState(true);
  useEffect(() => {
    // Non-critical visual pref — bridge failure keeps default (animated)
    prefsGetDynamic("ui.globeAnimated")
      .then((val) => {
        if (typeof val === "boolean") setGlobeAnimated(val);
      })
      .catch(() => {});
  }, []);

  /* Responsive chrome: narrow-window adaptations for standalone chat.
     - < 800px: auto-collapse AgentRail to 44px icon strip
     - < 700px: ActionPanel becomes fixed bottom drawer (40vh) */
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    if (!isWindow) return;
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isWindow]);
  const agentRailAutoCollapsed = isWindow && windowWidth < 800;
  const actionPanelIsDrawer = isWindow && windowWidth < 700;

  // Research workflow hook — self-contained, no dependency on session manager
  const research = useResearchWorkflow(location);

  // Wire showPausedResearch into the ref so session manager can call it
  showPausedResearchRef.current = research.showPausedResearch;

  // Session manager hook
  const sm = useSessionManager({
    sessionId,
    soulId,
    location,
    onClose,
    showPausedResearchRef,
  });

  // Wire session manager's handleSend into research hook's ref
  research.setHandleSend(sm?.handleSend ?? (() => {}));

  // Subscribe to progress events
  useProgressEvents(sm?.activeSession ?? "");

  const messages = useAtomValue(messagesAtom);

  // Don't render until API is ready — show a branded loading state instead of
  // a blank panel (reader-mode auto-init takes ~300ms before sm becomes non-null).
  if (!sm) {
    return (
      <div className="leadero-chat-root leadero-chat-loading bg-sidepane h-full w-full display-flex flex-col">
        <div className="flex-1 min-h-0" />
        <div className="leadero-globe-wrapper">
          <GlobeSpinner
            size={location === "reader" ? 100 : 180}
            animated={globeAnimated}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`leadero-chat-root bg-sidepane h-full w-full min-w-0 display-flex${isWindow ? " has-agent-rail" : " flex-col"}${agentRailAutoCollapsed ? " agent-rail-auto-collapsed" : ""}`}
      {...(isWindow ? { "data-window": "" } : {})}
    >
      {/* 独立窗口：左侧角色列表（可折叠），让 8+ preset 角色可发现可切换 */}
      {isWindow && <AgentRail />}
      <div className="leadero-chat-main flex-col flex-1 min-w-0 display-flex">
        {/* Header — 窗口模式与正文同宽居中（布局 P2），侧栏模式全宽 */}
        <div className="leadero-header-wrap">
          <Header
            onNewSession={sm.handleNewSession}
            onToggleSearch={() => {
              sm.setSidebarVisible(false);
              sm.setShowSearch((v) => !v);
            }}
            onToggleHistory={() => {
              sm.setShowSearch(false);
              sm.setSidebarVisible((v) => !v);
            }}
          />
        </div>

        {/* Selection action bar — reader 模式专属：选区到达时显示一键操作
          （解释/总结/翻译），缩短"选中→提问"路径。 */}
        {location === "reader" && (
          <SelectionActionBar onSendMessage={sm.handleSend} />
        )}

        {/* No-model banner — persistent across empty/chat states so the user can
          always reach Settings even after sending the first message. Mirrors
          the previous HomePage banner (CSS class reused). */}
        {sm.noChatModel && (
          <div className="flex items-center justify-between gap-[var(--space-3)] shrink-0 py-[var(--space-2)] px-[var(--space-3)] bg-[var(--fill-quinary)] border border-[var(--fill-quarternary)] rounded-[var(--radius-md)]">
            <div className="text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] leading-[var(--leading-tight)]">
              {getString("no-model-banner-desc")}
            </div>
            <Button
              variant="outline"
              size="default"
              type="button"
              onClick={() => {
                try {
                  api?.config?.openPreferences?.();
                } catch (e) {
                  Zotero.debug("[Leadero] src\react\components\Sidebar\ChatPane: " + e);
                  /* best-effort */
                }
              }}
            >
              {getString("no-model-banner-open-settings")}
            </Button>
          </div>
        )}

        {/* Content area */}
        <div
          className="leadero-content display-flex flex-col flex-1 min-h-0 relative overflow-hidden"
          data-state={
            sm.isEmpty ? "empty" : sm.showLoading ? "loading" : "chat"
          }
        >
          {sm.showLoading ? (
            <div className="flex flex-col flex-1 min-h-0 bg-transparent">
              <div className="flex flex-col flex-1 overflow-y-auto py-[var(--space-4)] px-[var(--space-3)] gap-[var(--space-3)] scrollbar">
                <div className="flex-1 min-h-0" />
                <div className="text-[length:var(--text-xl)] font-bold font-[family-name:var(--font-sans)] text-center p-[var(--space-2)] text-[color:var(--fill-tertiary)]">
                  {getString("common-loading")}
                </div>
                <div className="p-[var(--space-3)] flex flex-col gap-[var(--space-2)]">
                  <div className="leadero-shimmer-line w-80" />
                  <div className="leadero-shimmer-line short" />
                  <div className="leadero-shimmer-line w-70" />
                </div>
              </div>
            </div>
          ) : sm.isEmpty ? (
            <HomePage
              onSendMessage={sm.handleSend}
              onCancel={sm.handleCancel}
              location={location}
              globeAnimated={globeAnimated}
            />
          ) : (
            <>
              <MessageList
                sessionId={sm.activeSession}
                hideOverlay={isWindow}
                onMessageAction={(messageId, action) => {
                  switch (action) {
                    case "copy":
                      sm.handleCopyMessage(messageId);
                      break;
                    case "quote":
                      sm.handleQuoteMessage(messageId);
                      break;
                    case "regenerate":
                      sm.handleRegenerateMessage(messageId);
                      break;
                    case "saveAsNote":
                      sm.handleSaveAsNote(messageId);
                      break;
                    case "edit":
                      sm.handleEditMessage(messageId);
                      break;
                    case "toggleSource":
                      break;
                  }
                }}
                extraOverlay={
                  research.researchState?.phase === "paused" &&
                  research.pausedSessions.length > 0 ? (
                    <ResearchResumeCard
                      sessions={research.pausedSessions}
                      onResume={(sid) =>
                        sendToBackend("resumeResearch", {
                          sessionId: sid,
                          chatSessionId: sm.activeSession,
                        })
                      }
                      onDiscard={(sid) => {
                        sendToBackend("deleteResearchSession", {
                          sessionId: sid,
                        });
                        research.setPausedSessions((prev) =>
                          prev.filter((s) => s.sessionId !== sid),
                        );
                      }}
                      onNewResearch={() => {
                        research.setPausedSessions([]);
                        getStore().set(researchStateAtom, null);
                      }}
                    />
                  ) : null
                }
              />
              {/* NOTE: onEditMessage removed — MessageList renders no inline edit UI;
                edit lives in session-manager handleEditMessage for other entry points. */}

              {/* Sub-agent task list — auto-hides when empty (hideWhenEmpty) */}
              <TaskListPanel hideWhenEmpty maxTasks={10} />

              {/* Unified input area (toolbar + input) */}
              <div className="leadero-input-area">
                <div className="leadero-toolbar-row">
                  <Toolbar onSendMessage={sm.handleSend} />
                  <ModelQuickSwitch />
                  {/* UX-M38: 相关文献（CrossLink 推荐）入口 — 原先只有会话列表
                      头部一个小按钮，聊天界面内无入口。侧栏模式显示（独立窗口
                      的 sidebarView 分支不生效，故隐藏）。 */}
                  {!isWindow && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="flex-shrink-0"
                      aria-label={getString("ux3-rec-open-panel")}
                      title={getString("ux3-rec-open-panel")}
                      onClick={() => {
                        getStore().set(sidebarViewAtom, "recommend");
                      }}
                    >
                      <BookIcon size={ICON.sm} />
                    </Button>
                  )}
                </div>
                <ChatInput
                  onSend={sm.handleSend}
                  onCancel={sm.handleCancel}
                  onSteer={sm.handleSteer}
                  location={location}
                  conversationLength={messages.length}
                />
              </div>
            </>
          )}
        </div>

        {/* Session list overlay — SessionPane with search, grouping, agent selector */}
        {sm.sidebarVisible ? (
          <DismissibleLayer
            onDismiss={() => sm.setSidebarVisible(false)}
            closeOnOutsideClick={true}
            closeOnEscapeKey={true}
          >
            <div className="session-pane-overlay">
              <SessionPane
                onSelectSession={(id) => {
                  sm.handleSelectSession(id);
                  sm.setSidebarVisible(false);
                }}
              />
            </div>
          </DismissibleLayer>
        ) : null}

        {/* Search overlay */}
        {sm.showSearch && (
          <div className="leadero-search-overlay">
            <SearchBar onSearch={sm.handleSearch} onClose={sm.closeSearch} />
            <SearchResults
              onNavigate={sm.handleSearchNavigate}
              onClose={sm.closeSearch}
            />
          </div>
        )}
      </div>
      {/* 独立窗口右侧操作面板：审批/续轮/文献导入卡片集中显示（不散在消息流里）。
          按需展开：有活跃卡片自动展开，空闲折叠为 44px 图标条（ActionPanel 内部逻辑）。 */}
      {isWindow && (
        <ActionPanel isDrawer={actionPanelIsDrawer}>
          <OverlayCards />
          <SessionOutputSection sessionId={sm.activeSession} />
          <BackgroundTasksSection />
        </ActionPanel>
      )}
    </div>
  );
}
