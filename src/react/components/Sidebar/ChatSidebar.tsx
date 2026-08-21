/**
 * ChatSidebar — Unified entry point for all Leadero chat UI contexts.
 *
 * - library: Session list in Zotero's main sidebar
 * - reader: Session list in Zotero's reader sidebar
 * - isWindow: Full chat UI in standalone window
 */

import React, { useCallback, useEffect, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useReaderTextSelection } from "../../hooks/useReaderTextSelection";
import {
  sessionsAtom,
  sidebarChatSessionIdAtom,
  sidebarViewAtom,
} from "../../atoms/sidebar";
import { activeSessionIdAtom, activeSoulIdAtom } from "../../atoms/chat";
import {
  readerPendingActionAtom,
  sidebarLocationAtom,
  readerItemAtom,
} from "../../atoms/reader";
import { getStore } from "../../store";
import { sendToBackend } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { createSession } from "../../utils/sessionHelpers";
import { ChatPane } from "./ChatPane";
import { SessionPane } from "./SessionPane";
import { PaperRecommendPanel } from "../CrossLink/PaperRecommendPanel";
import { ToastContainer } from "../Toast/ToastContainer";
import Button from "@/components/ui/button";

export interface ChatSidebarProps {
  location: "library" | "reader";
  isWindow?: boolean;
  sessionId?: string;
  soulId?: string;
  workspaceMode?: boolean;
}

export function ChatSidebar({
  location,
  isWindow,
  sessionId,
  soulId,
  workspaceMode,
}: ChatSidebarProps) {
  const sidebarChatSessionId = useAtomValue(sidebarChatSessionIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const sidebarView = useAtomValue(sidebarViewAtom);
  const setSidebarView = useSetAtom(sidebarViewAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const readerAutoInitDone = useRef(false);
  const workspaceAutoInitDone = useRef(false);

  // Workspace 是内存态单会话工作台：用户"关闭"当前对话 = 开始新对话（非回列表）。
  // 提取为复用函数：首次 mount 自动建会话 + onClose 重新开对话都走它。
  // 修复：旧代码 onClose 清 sessionId 回 SessionPane，但 workspaceAutoInitDone 一次性
  // 守卫不再触发自动建会话，导致用户卡在空 SessionPane。
  const startNewWorkspaceSession = useCallback(() => {
    const store = getStore();
    try {
      const { id, session } = createSession(activeSoulId || "default");
      store.set(sessionsAtom, [session, ...(store.get(sessionsAtom) || [])]);
      store.set(activeSessionIdAtom, id);
      store.set(sidebarChatSessionIdAtom, id);
      sendToBackend("loadSession", {
        sessionId: id,
        soulId: activeSoulId || "default",
      });
    } catch (e) {
      Zotero.debug("[Leadero] src\react\components\Sidebar\ChatSidebar: " + e);
      /* startNewWorkspaceSession failed */
    }
  }, [activeSoulId]);

  // Listen for PDF text selections (reader mode only)
  useReaderTextSelection(location === "reader");

  // Set sidebar location atom on mount
  useEffect(() => {
    getStore().set(sidebarLocationAtom, location);
  }, [location]);

  // Track current PDF item ID when in reader mode
  useEffect(() => {
    if (location !== "reader") return;
    const store = getStore();

    function detectReaderItem() {
      try {
        const Reader = (window as any).Zotero?.Reader;
        const tabID = (window as any).Zotero_Tabs?.selectedID;
        if (Reader && tabID && Reader.getByTabID) {
          const reader = Reader.getByTabID(tabID);
          const itemId = reader?.itemID;
          if (itemId) {
            store.set(readerItemAtom, itemId);
            return;
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\react\components\Sidebar\ChatSidebar: " + e);
        /* detectReaderItem failed */
      }
      store.set(readerItemAtom, null);
    }

    detectReaderItem();
    // Poll on tab changes (Zotero doesn't fire a reliable public event)
    const interval = setInterval(detectReaderItem, 2000);
    return () => clearInterval(interval);
  }, [location]);

  // Reader mode: auto-create a session and open chat view directly
  useEffect(() => {
    if (location !== "reader") return;
    if (sidebarChatSessionId) return; // already in chat view
    if (readerAutoInitDone.current) return;
    readerAutoInitDone.current = true;

    const store = getStore();

    async function initReaderSession() {
      try {
        const api = (window as any).leaderoAPI;
        const readerItemId = store.get(readerItemAtom);

        // Try to find an existing session for this PDF
        if (api?.chat?.findLatestSessionByItemId && readerItemId) {
          const session =
            await api.chat.findLatestSessionByItemId(readerItemId);
          if (session) {
            store.set(activeSessionIdAtom, session.id);
            store.set(sidebarChatSessionIdAtom, session.id);
            sendToBackend("loadSession", {
              sessionId: session.id,
              soulId: session.soulId || "default",
            });
            return;
          }
        }

        // No existing session — create a new one with PDF context.
        // UX-M11: 只建内存会话（ChatPane 正常挂载），不写入 sessionsAtom —
        // 会话列表来自 DB（SessionPane listSessionsPaged），空会话在首条消息
        // 持久化（bridge ensureSessionPersisted）前不会出现在列表里，reader
        // 打开即建会话不再产生"零消息"噪声条目。
        const { id } = createSession(
          activeSoulId || "default",
          readerItemId ? { itemId: readerItemId } : undefined,
        );
        store.set(activeSessionIdAtom, id);
        store.set(sidebarChatSessionIdAtom, id);
        sendToBackend("loadSession", {
          sessionId: id,
          soulId: activeSoulId || "default",
        });
      } catch (e) {
        Zotero.debug("[Leadero] src\react\components\Sidebar\ChatSidebar: " + e);
        /* initReaderSession failed */
      }
    }

    // Small delay to let readerItemAtom be populated by detectReaderItem
    const timer = setTimeout(initReaderSession, 300);
    return () => clearTimeout(timer);
  }, [location, sidebarChatSessionId, activeSoulId]);

  // Listen for reader action events (only in reader sidebar)
  useEffect(() => {
    if (location !== "reader") return;

    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;

      const store = getStore();
      const itemId = detail.itemId || store.get(readerItemAtom);

      // Create a new session for this action
      const { id, session } = createSession(
        activeSoulId || "default",
        itemId ? { itemId } : undefined,
      );

      // Switch back to chat view if currently showing recommendations
      store.set(sidebarViewAtom, "chat");

      // Prepend session to list
      const current = store.get(sessionsAtom);
      store.set(sessionsAtom, [session, ...current]);
      // Set active session → triggers ChatPane mount
      store.set(activeSessionIdAtom, id);
      store.set(sidebarChatSessionIdAtom, id);
      // Store pending action for ChatPane to process
      store.set(readerPendingActionAtom, {
        action: detail.action,
        text: detail.text,
        itemId,
      });
      // Sync bridge sessionId so progress events route correctly
      sendToBackend("loadSession", {
        sessionId: id,
        soulId: activeSoulId || "default",
      });
    };

    window.addEventListener("leadero:readerAction", handler);
    return () => window.removeEventListener("leadero:readerAction", handler);
  }, [location, activeSoulId]);

  // Workspace mode: auto-create a session and open chat view directly (首次 mount)
  useEffect(() => {
    if (!workspaceMode) return;
    if (sidebarChatSessionId) return; // already in chat view
    if (workspaceAutoInitDone.current) return;
    workspaceAutoInitDone.current = true;

    startNewWorkspaceSession();
  }, [location, sidebarChatSessionId, workspaceMode, startNewWorkspaceSession]);

  // UX-M38: 推荐视图的返回语义 — Escape 返回聊天（可见的"×"关闭按钮在
  // PaperRecommendPanel 内部，其 aria-label 不在本文件清单内，无法改文案）。
  useEffect(() => {
    if (sidebarView !== "recommend") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSidebarView("chat");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarView, setSidebarView]);

  function handleBackToList() {
    if (workspaceMode) {
      // 工作台单会话语义：关闭当前对话 = 开始新对话（不清空回列表）。
      startNewWorkspaceSession();
      return;
    }
    setSidebarChatSession(null);
  }

  if (isWindow) {
    return (
      <>
        <ChatPane sessionId={sessionId!} soulId={soulId!} isWindow />
        <ToastContainer />
      </>
    );
  }

  // Recommendation panel view
  if (sidebarView === "recommend") {
    return (
      <>
        <PaperRecommendPanel onClose={() => setSidebarView("chat")} />
        {/* UX-M38: 屏幕阅读器/键盘可达的"返回聊天"入口（鼠标用户用面板
            头部的 ×，键盘用户用 Escape 或 Tab 到此按钮） */}
        <Button
          variant="ghost"
          className="sr-only"
          aria-label={getString("ux3-rec-back-to-chat")}
          onClick={() => setSidebarView("chat")}
        >
          {getString("ux3-rec-back-to-chat")}
        </Button>
        <ToastContainer />
      </>
    );
  }

  return (
    <>
      {sidebarChatSessionId ? (
        <ChatPane
          sessionId={sidebarChatSessionId}
          soulId={activeSoulId}
          onClose={handleBackToList}
          location={location}
        />
      ) : (
        <SessionPane location={location} />
      )}
      <ToastContainer />
    </>
  );
}
