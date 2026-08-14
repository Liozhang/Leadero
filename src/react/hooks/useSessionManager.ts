/**
 * useSessionManager — Session CRUD, message handlers, and data loading effects.
 *
 * Extracted from ChatPane.tsx to isolate all session/message management logic.
 */

import { useEffect, useState, useMemo, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  messagesAtom,
  activeSessionIdAtom,
  activeSoulIdAtom,
  isExecutingAtom,
  inputTextAtom,
  progressStepsAtom,
  streamingContentAtom,
  isStreamingAtom,
  pendingAssistantAtom,
  addToastAtom,
} from "../atoms/chat";
import {
  executionStateAtom,
  approvalStateAtom,
  DEFAULT_APPROVAL_STATE,
  continuationStateAtom,
  DEFAULT_CONTINUATION_STATE,
  bypassModeActiveAtom,
  undoStateAtom,
} from "../atoms/agent";
import { researchStateAtom, researchProgressAtom } from "../atoms/research";
import {
  searchResultsAtom,
  searchMatchIndexAtom,
  searchErrorAtom,
} from "../atoms/search";
import {
  sessionsAtom,
  hasMoreSessionsAtom,
  sessionsOffsetAtom,
  sidebarVisibleAtom,
  soulsAtom,
  agentsAtom,
  sidebarChatSessionIdAtom,
  selectedAgentIdAtom,
  selectedPromptIdAtom,
  promptTemplatesAtom,
} from "../atoms/sidebar";
import { resetMessageUIStateAtom } from "../atoms/messageUIState";
import {
  setGrillCardStateAtom,
  DEFAULT_GRILL_CARD_STATE,
} from "../atoms/grill";
import { readerItemAtom } from "../atoms/reader";
import { editingMessageIdAtom } from "../components/AgentRun/UserRequest";
import { unreadSessionIdsAtom } from "../components/Sidebar/SessionItem";
import { useLeaderoAPI } from "./useLeaderoAPI";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { useClipboard } from "./useClipboard";
import { sendToBackend, onBackendEvent } from "../utils/bridge";
import { createSession } from "../utils/sessionHelpers";
import { getStore } from "../store";
import { getString } from "../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { truncate } from "../../utils/truncate";
import { RESEARCH_TREE } from "../../core/grill/questionTrees";

import type { ChatMessage, SendOptions } from "../../types/chat";

/** Number of sessions fetched per page (must match SessionPane's page size). */
const SESSIONS_PAGE_SIZE = 100;

export interface UseSessionManagerProps {
  sessionId: string;
  soulId: string;
  location?: "library" | "reader";
  onClose?: () => void;
  /** Stable ref callback for showing paused research (wired from useResearchWorkflow) */
  showPausedResearchRef?: React.MutableRefObject<() => void>;
}

export interface UseSessionManagerReturn {
  // Read state
  messages: ChatMessage[];
  isExecuting: boolean;
  activeSession: string;
  activeSoul: string;
  chatMode: "agent";
  sidebarVisible: boolean;
  sessions: ReturnType<typeof useAtomValue<typeof sessionsAtom>>;
  souls: ReturnType<typeof useAtomValue<typeof soulsAtom>>;
  noChatModel: boolean;
  showSearch: boolean;
  loadingMessages: boolean;
  hasMessages: boolean;
  showLoading: boolean;
  isEmpty: boolean;
  soulMap: Map<string, string>;

  // Setters for local state
  setShowSearch: React.Dispatch<React.SetStateAction<boolean>>;
  setSidebarVisible: React.Dispatch<React.SetStateAction<boolean>>;

  // Handlers
  handleSend: (content: string, options?: SendOptions) => void;
  handleCancel: () => void;
  handleSteer: (content: string) => void;
  handleSystemMessage: (content: string) => void;
  handleClearMessages: () => void;
  handleNewSession: () => void;
  handleSelectSession: (id: string) => void;
  handleDeleteSession: (id: string) => void;
  handleRenameSession: (id: string, title: string) => void;
  handleTogglePin: (id: string) => void;
  handleCopyMessage: (messageId: string) => void;
  handleQuoteMessage: (messageId: string) => void;
  handleEditMessage: (messageId: string) => void;
  handleRegenerateMessage: (messageId: string) => void;
  handleSaveAsNote: (messageId: string) => void;
  handleSearch: (query: string) => void;
  handleSearchNavigate: (messageId: string) => void;
  closeSearch: () => void;
  handleClose: () => void;
}

export function useSessionManager(
  props: UseSessionManagerProps,
): UseSessionManagerReturn | null {
  const { sessionId, soulId, onClose, showPausedResearchRef } = props;
  const api = useLeaderoAPI();
  const confirm = useConfirm();
  const { copy } = useClipboard();

  // All hooks must be called unconditionally (React hooks rules).
  // When api is null, effects that use api will no-op via their try-catch.

  // Read atoms
  const messages = useAtomValue(messagesAtom);
  const isExecuting = useAtomValue(isExecutingAtom);
  const activeSession = useAtomValue(activeSessionIdAtom);
  const activeSoul = useAtomValue(activeSoulIdAtom);
  // H-16: refs for the mount-once backend-event subscription below. The old
  // effect (deps []) froze activeSession/activeSoul at first render, so a
  // compact event after switching sessions pulled/wrote the WRONG session
  // (or the initial "" id).
  const activeSessionRef = useRef(activeSession);
  activeSessionRef.current = activeSession;
  const activeSoulRef = useRef(activeSoul);
  activeSoulRef.current = activeSoul;
  const chatMode = "agent" as const;
  const sidebarVisible = useAtomValue(sidebarVisibleAtom);
  const sessions = useAtomValue(sessionsAtom);
  const souls = useAtomValue(soulsAtom);

  // Write atoms
  const setMessages = useSetAtom(messagesAtom);
  const setActiveSession = useSetAtom(activeSessionIdAtom);
  const setActiveSoul = useSetAtom(activeSoulIdAtom);
  const setSessions = useSetAtom(sessionsAtom);
  const setHasMoreSessions = useSetAtom(hasMoreSessionsAtom);
  const setSessionsOffset = useSetAtom(sessionsOffsetAtom);
  const setSidebarVisible = useSetAtom(sidebarVisibleAtom);
  const setSearchResults = useSetAtom(searchResultsAtom);
  const setMatchIndex = useSetAtom(searchMatchIndexAtom);
  const setSearchError = useSetAtom(searchErrorAtom);

  // Local state
  const [noChatModel, setNoChatModel] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const resetMessageUIState = useSetAtom(resetMessageUIStateAtom);

  // Lightweight alignment state for /research pre-research interview
  const alignmentRef = useRef<{
    active: boolean;
    topic: string;
    stepIndex: number;
    answers: Record<string, string>;
  } | null>(null);

  // NOTE: `api` may be null on first render (iframe bridge not ready yet).
  // Historically this did `if (!api) return null;` here, but that early
  // return sat ABOVE several useEffect/useMemo calls below, violating the
  // Rules of Hooks and corrupting React's hook-call order. The return is
  // now deferred to AFTER the last hook (see bottom of this function), and
  // every effect/handler that dereferences `api` guards with `if (!api)`.
  // This matches the original intent documented above the hooks.

  // Set session/soul on mount
  useEffect(() => {
    setActiveSession(sessionId);
    setActiveSoul(soulId);
  }, [sessionId, soulId, setActiveSession, setActiveSoul]);

  // Reset UI state on session change (clear expansion states)
  useEffect(() => {
    resetMessageUIState();
    alignmentRef.current = null;
    // UX-M8: opening a session clears its unread dot (central path — covers
    // window/sidebar alike; SessionItem also clears on isActive for the list).
    getStore().set(unreadSessionIdsAtom, (prev) => {
      if (!prev.has(activeSession)) return prev;
      const next = new Set(prev);
      next.delete(activeSession);
      return next;
    });
  }, [activeSession, resetMessageUIState]);

  // Load messages when active session changes
  useEffect(() => {
    if (!api) return;
    let cancelled = false;
    setLoadingMessages(true);
    const load = async () => {
      try {
        const msgs = await api.chat.getMessages(activeSession);
        if (!cancelled) setMessages(msgs);
      } catch {
        if (!cancelled)
          getStore().set(addToastAtom, {
            message: getString("chat-error-load-messages"),
            severity: "error",
          });
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [activeSession, api, setMessages]);

  // Load sessions for the sidebar session list (initial mount — first page only)
  useEffect(() => {
    if (!api) return;
    const load = async () => {
      try {
        const { items, total } = await api.chat.listSessionsPaged(undefined, {
          limit: SESSIONS_PAGE_SIZE,
          offset: 0,
        });
        setSessions(items);
        setSessionsOffset(items.length);
        setHasMoreSessions(items.length < total);
      } catch {
        getStore().set(addToastAtom, {
          message: getString("chat-error-load-sessions"),
          severity: "error",
        });
      }
    };
    load();
  }, [api, setSessions, setSessionsOffset, setHasMoreSessions]);

  // Refresh sessions when sidebar opens to avoid stale data (reset to first page)
  useEffect(() => {
    if (!api || !sidebarVisible) return;
    let cancelled = false;
    (async () => {
      try {
        const { items, total } = await api.chat.listSessionsPaged(undefined, {
          limit: SESSIONS_PAGE_SIZE,
          offset: 0,
        });
        if (!cancelled) {
          setSessions(items);
          setSessionsOffset(items.length);
          setHasMoreSessions(items.length < total);
        }
      } catch {
        if (!cancelled) {
          getStore().set(addToastAtom, {
            message: getString("chat-error-load-sessions"),
            severity: "error",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sidebarVisible, api, setSessions, setSessionsOffset, setHasMoreSessions]);

  // Load souls and agents
  useEffect(() => {
    if (!api) return;
    const load = async () => {
      try {
        const [soulList, agentList] = await Promise.all([
          api.soul.list(),
          api.agent.listAgents(),
        ]);
        getStore().set(soulsAtom, soulList);
        getStore().set(agentsAtom, agentList);
      } catch {
        // Souls/agents loading failure is non-critical, no toast needed
      }
    };
    load();
  }, [api]);

  // Check whether chat is usable; if not, surface a lightweight banner.
  // Checks BOTH features: AgentEngine.execute hard-codes feature "agent"
  // regardless of chat mode — checking only "chat" made the banner lie by
  // omission (user configured chat, switched to agent mode, got a raw error).
  useEffect(() => {
    if (!api) return;
    const check = async () => {
      try {
        const [modelForChat, modelForAgent] = await Promise.all([
          api.config.getModelForFeature("chat"),
          api.config.getModelForFeature("agent"),
        ]);
        if (!modelForChat || !modelForAgent) setNoChatModel(true);
      } catch (e) {
        Zotero.debug(
          "[Leadero] useSessionManager: check chat model config failed: " + e,
        );
        setNoChatModel(true);
      }
    };
    check();
  }, [api]);

  // Status bar error from progress events + compact feedback
  useEffect(() => {
    const unsub = onBackendEvent("progress", (detail: any) => {
      // UX-M8: completion in a non-active session → unread dot on its item.
      if (detail.type === "execution_end" && detail.sessionId) {
        if (detail.sessionId !== activeSessionRef.current) {
          getStore().set(unreadSessionIdsAtom, (prev) => {
            if (prev.has(detail.sessionId)) return prev;
            const next = new Set(prev);
            next.add(detail.sessionId);
            return next;
          });
        }
      } else if (detail.type === "message_delete_failed") {
        // UX-M4: backend delete failed after optimistic removal — restore the
        // view from the DB and surface the error.
        getStore().set(addToastAtom, {
          message: getString("ux3-chat-error-delete-message"),
          severity: "error",
        });
        api?.chat
          .getMessages(activeSessionRef.current)
          .then(setMessages)
          .catch(() => {});
      }
      // H-16: compact events carry the backend sessionId — drop events for
      // sessions other than the currently active one (refs keep this check
      // fresh without re-subscribing).
      const isForActiveSession =
        !detail.sessionId || detail.sessionId === activeSessionRef.current;
      if (detail.type === "compact_too_short") {
        if (isForActiveSession) {
          handleSystemMessage(getString("chat-compact-too-short"));
        }
      } else if (detail.type === "compact_done" && detail.count) {
        if (!isForActiveSession) return;
        handleSystemMessage(
          getString("chat-compact-done")
            .replace("{ $count }", String(detail.count))
            .replace("{ $count}", String(detail.count)),
        );
        // Refresh messages to reflect compacted state (old messages removed)
        api?.chat
          .getMessages(activeSessionRef.current)
          .then(setMessages)
          .catch(() => {});
      } else if (detail.type === "compact_failed") {
        if (isForActiveSession) {
          handleSystemMessage(
            getString("chat-compact-failed")
              .replace("{ $error }", detail.error || "")
              .replace("{ $error}", detail.error || ""),
          );
        }
      } else if (detail.type === "grill_batch") {
        // Backend pushed a batch of grill questions — activate the overlay card.
        getStore().set(setGrillCardStateAtom, {
          active: true,
          questions: detail.questions ?? [],
          batchIndex: detail.batchIndex ?? 0,
          sessionId: detail.sessionId ?? "",
        });
      } else if (detail.type === "grill_end") {
        getStore().set(setGrillCardStateAtom, DEFAULT_GRILL_CARD_STATE);
      }
    });
    return () => {
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derived: soul id → name lookup map. Must be the LAST hook call — all
  // hooks (useState/useAtom*/useEffect/useMemo) now run unconditionally above
  // this point, satisfying the Rules of Hooks.
  const soulMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of souls) map.set(s.id, s.name);
    return map;
  }, [souls]);

  // Don't render until the API is ready. Placed AFTER every hook so the
  // hook-call order is stable across renders; `api` is narrowed to non-null
  // for all handlers/closures below.
  if (!api) return null;

  // Derived state
  const hasMessages = messages.length > 0;
  const showLoading = loadingMessages && !hasMessages;
  const isEmpty = !hasMessages && !isExecuting && !loadingMessages;

  // ==================== Handlers ====================

  const handleSystemMessage = (content: string) => {
    if (!api) return;
    api.chat
      .addMessage(
        activeSessionRef.current,
        activeSoulRef.current,
        "system",
        content,
      )
      .then((msg) => {
        setMessages((prev) => [...prev, msg]);
      })
      .catch(() => {
        /* system message best-effort */
      });
  };

  /** Build structured alignment output from a completed interview */
  const buildAlignment = (state: {
    topic: string;
    answers: Record<string, string>;
    tree: typeof RESEARCH_TREE;
  }): Record<string, any> => {
    const qaPairs = state.tree.steps.map((step) => ({
      id: step.id,
      question: step.question,
      answer: state.answers[step.id] || "",
      recommendedAnswer: step.recommendedAnswer,
    }));

    const summaryLines = qaPairs.map((qa, i) => {
      const snippet =
        qa.answer.length > 120 ? qa.answer.slice(0, 120) + "..." : qa.answer;
      return `${i + 1}. ${qa.question}\n   Answer: ${snippet}`;
    });

    return {
      topic: state.topic,
      qaPairs,
      summary: summaryLines.join("\n\n"),
      completedAt: Date.now(),
    };
  };

  const handleContextInfo = () => {
    (async () => {
      try {
        const info = await (api as any).context.getInfo(activeSession);
        if (!info) return;
        const pct = info.usagePercent;
        // Textual level tag replaces the previous emoji bar (⚪🔴🟡🟢) — the emoji
        // set rendered inconsistently across fonts/themes and clashed with the
        // academic tone. Empty string when pct is unknown so the line stays clean.
        const level =
          pct == null
            ? ""
            : pct > 80
              ? getString("context-usage-critical")
              : pct > 50
                ? getString("context-usage-high")
                : getString("context-usage-low");
        const ctxLabel =
          info.contextWindow != null
            ? formatNumber(info.contextWindow)
            : getString("context-unknown");
        const lines = [
          `**${getString("context-report-title")}**`,
          `**${getString("context-model")}**: ${info.model || "?"}`,
          `**${getString("context-window")}**: ${ctxLabel}`,
          ``,
          `**${getString("context-composition")}** (${getString("context-estimated")}):`,
          ...info.sections.map(
            (s: any) =>
              `  - ${s.label}: ~${formatNumber(s.tokens)} tok (${formatNumber(s.chars)} chars)`,
          ),
          ``,
          `${level ? `${level} ` : ""}**${getString("context-usage")}**: ${pct != null ? `${pct}%` : getString("context-unknown")}`,
          `  - ${getString("context-actual-input")}: ${formatNumber(info.actualInputTokens)}`,
          `  - ${getString("context-actual-output")}: ${formatNumber(info.actualOutputTokens)}`,
          `  - ${getString("context-remaining")}: ${info.remaining != null ? `~${formatNumber(info.remaining)}` : getString("context-unknown")}`,
        ];
        handleSystemMessage(lines.join("\n"));
      } catch {
        handleSystemMessage(getString("context-error"));
      }
    })();
  };

  const formatNumber = (n: number): string => {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
    if (n >= 1000) return (n / 1000).toFixed(1) + "K";
    return String(n);
  };

  const closeSearch = () => {
    setShowSearch(false);
    setSearchResults([]);
    setMatchIndex(-1);
    setSearchError(null);
  };

  const handleSend = async (content: string, options?: SendOptions) => {
    const trimmed = content.trim();
    if (!trimmed) return;

    if (trimmed.startsWith("/")) {
      const cmd = trimmed.split(" ")[0].toLowerCase();
      switch (cmd) {
        case "/help":
        case "/?":
          handleSystemMessage(getString("chat-help-text"));
          return;
        case "/clear":
          handleClearMessages();
          return;
        case "/new":
          handleNewSession();
          return;
        case "/export":
          sendToBackend("exportChat", {
            sessionId: activeSession,
            format: "markdown",
          });
          return;
        case "/undo":
          sendToBackend("executeUndo", { sessionId: activeSession });
          return;
        case "/compact":
          handleSystemMessage(getString("chat-compact-starting"));
          sendToBackend("compactSession", { sessionId: activeSession });
          return;
        case "/context":
          handleContextInfo();
          return;
        case "/research": {
          const topic = trimmed.replace(/^\/research\s*/, "").trim();

          // If alignment is already active, /research acts as "skip alignment"
          if (alignmentRef.current?.active) {
            const state = alignmentRef.current;
            alignmentRef.current = null;
            getStore().set(researchStateAtom, {
              phase: "executing",
              question: state.topic,
            });
            sendToBackend("researchStart", {
              config: { question: state.topic } as any,
              sessionId: activeSession,
            });
            return;
          }

          if (topic) {
            // Initialize alignment state and push Q1
            alignmentRef.current = {
              active: true,
              topic,
              stepIndex: 0,
              answers: {},
            };

            const first = RESEARCH_TREE.steps[0];
            if (first && api) {
              const questionText = `Q1: ${first.question}\n\nRecommended answer: ${first.recommendedAnswer}`;
              api.chat
                .addMessage(
                  activeSession,
                  activeSoul,
                  "assistant",
                  questionText,
                )
                .then((msg) => {
                  setMessages((prev) => [...prev, msg]);
                })
                .catch(() => {
                  /* question push best-effort */
                });
            }
          } else {
            // Call showPausedResearch via ref (set by useResearchWorkflow)
            showPausedResearchRef?.current();
          }
          return;
        }
        case "/grill":
        case "/grill-agent": {
          const topic = trimmed.replace(/^\/(grill|grill-agent)\s*/, "").trim();
          sendToBackend("grillStart", {
            topic,
            mode: cmd === "/grill" ? "plan" : "agent",
            sessionId: activeSession,
          });
          return;
        }
        case "/grill-end":
          sendToBackend("grillEnd", { sessionId: activeSession });
          return;
        default:
          break;
      }
    }

    // If a research-alignment session is active, route normal chat messages
    // into the interview flow instead of sending them to the agent.
    if (alignmentRef.current?.active && api) {
      const state = alignmentRef.current;
      const tree = RESEARCH_TREE;
      const currentStep = tree.steps[state.stepIndex];

      if (currentStep) {
        // Record answer for the current question
        state.answers[currentStep.id] = trimmed;
        state.stepIndex += 1;

        const nextIndex = state.stepIndex;
        if (nextIndex < tree.steps.length) {
          // More questions remaining — push the next one
          const nextStep = tree.steps[nextIndex];
          const questionText = `Q${nextIndex + 1}: ${nextStep.question}\n\nRecommended answer: ${nextStep.recommendedAnswer}`;
          api.chat
            .addMessage(activeSession, activeSoul, "assistant", questionText)
            .then((msg) => {
              setMessages((prev) => [...prev, msg]);
            })
            .catch(() => {
              /* question push best-effort */
            });
        } else {
          // Alignment complete — build structured output and start research
          const alignment = buildAlignment({
            topic: state.topic,
            answers: state.answers,
            tree,
          });
          alignmentRef.current = null;

          getStore().set(researchStateAtom, {
            phase: "executing",
            question: state.topic,
          });
          sendToBackend("researchStart", {
            config: {
              question: state.topic,
              topicName: state.topic,
              params: { alignment },
            } as any,
            sessionId: activeSession,
          });
        }
      }
      return;
    }

    const selectedPromptId = getStore().get(selectedPromptIdAtom);
    let customInstructions: string | undefined;
    if (selectedPromptId) {
      const templates = getStore().get(promptTemplatesAtom);
      const template = templates.find((t) => t.id === selectedPromptId);
      if (template?.content) {
        customInstructions = template.content;
      }
    }

    sendToBackend("sendMessage", {
      content: trimmed,
      sessionId: activeSession,
      attachments: options?.attachments,
      options,
      agentId: getStore().get(selectedAgentIdAtom),
      ...(customInstructions ? { customInstructions } : {}),
    });
  };

  const handleCancel = () => {
    sendToBackend("cancelExecution");
  };

  const handleSteer = (content: string) => {
    sendToBackend("steeringMessage", { content, sessionId: activeSession });
  };

  const handleClearMessages = async () => {
    try {
      await api.chat.clearSessionMessages(activeSession);
      setMessages([]);
      handleSystemMessage(getString("chat-cleared"));
    } catch {
      // UX-M6: surface clear failures instead of silently swallowing them.
      getStore().set(addToastAtom, {
        message: getString("chat-error-clear-messages"),
        severity: "error",
      });
    }
  };

  const handleNewSession = async () => {
    try {
      const store = getStore();
      const readerItemId =
        props.location === "reader" ? store.get(readerItemAtom) : undefined;

      // Create session in memory only — persisted to DB on first message
      const { id, session } = createSession(
        activeSoul,
        readerItemId ? { itemId: readerItemId } : undefined,
      );
      setActiveSession(id);
      setMessages([]);
      setSessions([session, ...sessions]);
      store.set(sidebarChatSessionIdAtom, id);

      // Full execution-state cleanup to prevent UI ghosts in the new session
      store.set(progressStepsAtom, []);
      store.set(streamingContentAtom, "");
      store.set(isStreamingAtom, false);
      store.set(pendingAssistantAtom, null);
      store.set(executionStateAtom, "idle");
      store.set(researchStateAtom, null);
      store.set(researchProgressAtom, {
        version: 0,
        phaseEvents: [],
        latestDetail: "",
        stage: "",
        dimensions: [],
        sections: [],
        toolCallCount: 0,
      });
      store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
      store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
      store.set(undoStateAtom, { depth: 0, description: null });
      store.set(bypassModeActiveAtom, false);

      // Sync bridge sessionId so progress events route correctly
      sendToBackend("loadSession", { sessionId: id });
    } catch {
      // UX-M6: surface new-session failures instead of silently swallowing them.
      getStore().set(addToastAtom, {
        message: getString("ux3-chat-new-session-failed"),
        severity: "error",
      });
    }
  };

  const handleCopyMessage = async (messageId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    try {
      // Replace [[itemId:N]] markers with readable (Author, Year) for clipboard
      const markers = [...msg.content.matchAll(/\[\[itemId:(\d+)\]\]/g)];
      let cleanContent = msg.content;

      if (markers.length > 0 && api) {
        // Batch-resolve up to 20 distinct item IDs via the bridge
        const uniqueIds = [...new Set(markers.map((m) => Number(m[1])))].slice(
          0,
          20,
        );
        const resolved = new Map<number, string>();
        await Promise.all(
          uniqueIds.map(async (id) => {
            try {
              const info = await api.zotero.getItemInfo(id);
              if (info) {
                const year = (info.date || "").match(/\d{4}/)?.[0] || "";
                const author =
                  info.firstCreator || info.title?.slice(0, 30) || `Item ${id}`;
                resolved.set(id, `(${author}${year ? ", " + year : ""})`);
              }
            } catch {
              /* skip unresolvable items */
            }
          }),
        );
        cleanContent = msg.content.replace(/\[\[itemId:\d+\]\]/g, (match) => {
          const id = Number(match.match(/\[\[itemId:(\d+)\]\]/)![1]);
          return resolved.get(id) || "";
        });
      } else {
        // No API or no markers — strip as before
        cleanContent = msg.content.replace(/\[\[itemId:\d+\]\]/g, "");
      }

      const ok = await copy(cleanContent);
      if (ok) {
        getStore().set(addToastAtom, {
          message: getString("copy-success"),
          severity: "success",
        });
      } else {
        getStore().set(addToastAtom, {
          message: getString("copy-failed"),
          severity: "error",
        });
      }
    } catch {
      getStore().set(addToastAtom, {
        message: getString("copy-failed"),
        severity: "error",
      });
    }
  };

  const handleQuoteMessage = (messageId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    const content = truncate(msg.content, 300);
    getStore().set(inputTextAtom, `> ${content}\n\n`);
  };

  const handleEditMessage = (messageId: string) => {
    // UX-H12: open the inline bubble editor (textarea + save / save-and-
    // regenerate) instead of window.prompt — iframe hosts may block prompt()
    // and it can't offer regeneration. Failure feedback lives in the editor
    // (toast on update failure), not here.
    getStore().set(editingMessageIdAtom, messageId);
  };

  const handleRegenerateMessage = (messageId: string) => {
    sendToBackend("regenerateMessage", { messageId, sessionId: activeSession });
  };

  const handleSaveAsNote = async (messageId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    // 从当前会话 context 取 itemId，让笔记挂到当前文献（侧边栏场景）。
    // 独立窗口的会话通常无 itemId（刻意解耦），parentId 为 undefined → 顶层笔记。
    const session = sessions.find((s) => s.id === activeSession);
    const parentId = session?.context?.itemId;
    // UX-M5: await the save and toast per outcome — the old fire-and-forget
    // path showed "success" before (and regardless of) the backend result.
    try {
      await api.zotero.saveNote(msg.content, parentId);
      getStore().set(addToastAtom, {
        message: getString("save-note-success"),
        severity: "success",
      });
    } catch {
      getStore().set(addToastAtom, {
        message: getString("chat-error-save-note"),
        severity: "error",
      });
    }
  };

  const handleSelectSession = async (id: string) => {
    if (isExecuting) {
      const ok = await confirm({
        title: getString("chat-switch-session-confirm-title"),
        message: getString("chat-switch-session-confirm-message"),
        confirmLabel: getString("chat-switch-session-confirm-ok"),
        cancelLabel: getString("chat-switch-session-confirm-cancel"),
      });
      if (!ok) return;

      sendToBackend("cancelExecution");
      sendToBackend("researchCancel");

      // Wait briefly for backend cancellation to settle before switching
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    // Full execution-state cleanup to prevent stale "generating" UI / ghost cards
    const store = getStore();
    store.set(isExecutingAtom, false);
    store.set(executionStateAtom, "idle");
    store.set(progressStepsAtom, []);
    store.set(streamingContentAtom, "");
    store.set(isStreamingAtom, false);
    store.set(pendingAssistantAtom, null);
    store.set(researchStateAtom, null);
    store.set(researchProgressAtom, {
      version: 0,
      phaseEvents: [],
      latestDetail: "",
      stage: "",
      dimensions: [],
      sections: [],
      toolCallCount: 0,
    });
    store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
    store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
    store.set(undoStateAtom, { depth: 0, description: null });
    store.set(bypassModeActiveAtom, false);
    // Clear per-agent selection so the new session uses its own soulId,
    // not a role the user picked in a previous session.
    store.set(selectedAgentIdAtom, undefined);

    setActiveSession(id);
    sendToBackend("loadSession", { sessionId: id });
    try {
      const msgs = await api.chat.getMessages(id);
      if (getStore().get(activeSessionIdAtom) === id) {
        setMessages(msgs);
      }
    } catch {
      // Session load failure handled by loadSession event
    }
  };

  const handleDeleteSession = async (id: string) => {
    // Confirmation handled by caller (SessionPane / inline confirm)
    try {
      await api.chat.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      getStore().set(addToastAtom, {
        message: getString("session-batch-delete-success", { count: 1 }),
        severity: "success",
      });
    } catch {
      // Error previously surfaced via the removed errorMessage state.
    }
  };

  const handleRenameSession = async (id: string, title: string) => {
    try {
      await api.chat.updateSessionTitle(id, title);
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, title } : s)),
      );
    } catch {
      getStore().set(addToastAtom, {
        message: getString("chat-error-rename-session"),
        severity: "error",
      });
    }
  };

  const handleTogglePin = async (id: string) => {
    try {
      const pinned = await api.session.toggleSessionPin(id);
      if (pinned !== undefined) {
        setSessions((prev) =>
          prev.map((s) => (s.id === id ? { ...s, pinned } : s)),
        );
      }
    } catch {
      getStore().set(addToastAtom, {
        message: getString("chat-error-toggle-pin"),
        severity: "error",
      });
    }
  };

  const handleSearch = async (query: string) => {
    try {
      const messages =
        (await api.chat.searchMessages(activeSession, query)) || [];
      // Map ChatMessage[] → SearchResult[] (the atom/ResultList shape).
      const sessionTitle =
        sessions.find((s) => s.id === activeSession)?.title || "";
      const results = (Array.isArray(messages) ? messages : []).map((m) => ({
        sessionId: m.sessionId,
        sessionTitle,
        messageId: m.id,
        matchSnippet: m.content.slice(0, 120),
        matchRole: m.role,
        matchTimestamp: m.timestamp,
        score: 1,
      }));
      setSearchResults(results);
      setMatchIndex(results.length > 0 ? 0 : -1);
      setSearchError(null);
    } catch (e: any) {
      setSearchResults([]);
      setMatchIndex(-1);
      setSearchError(toErrorMessage(e) || getString("chat-error-generic"));
    }
  };

  const handleSearchNavigate = (messageId: string) => {
    const prev = document.querySelector(".search-highlight");
    prev?.classList.remove("search-highlight");

    const el = document.querySelector(`[data-message-id="${messageId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("search-highlight");
    }
  };

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      window.close();
    }
  };

  return {
    // Read state
    messages,
    isExecuting,
    activeSession,
    activeSoul,
    chatMode,
    sidebarVisible,
    sessions,
    souls,
    noChatModel,
    showSearch,
    loadingMessages,
    hasMessages,
    showLoading,
    isEmpty,
    soulMap,

    // Setters for local state
    setShowSearch,
    setSidebarVisible,

    // Handlers
    handleSend,
    handleCancel,
    handleSteer,
    handleSystemMessage,
    handleClearMessages,
    handleNewSession,
    handleSelectSession,
    handleDeleteSession,
    handleRenameSession,
    handleTogglePin,
    handleCopyMessage,
    handleQuoteMessage,
    handleEditMessage,
    handleRegenerateMessage,
    handleSaveAsNote,
    handleSearch,
    handleSearchNavigate,
    closeSearch,
    handleClose,
  };
}
