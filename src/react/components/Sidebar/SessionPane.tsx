/**
 * SessionPane — Full session list view with search, grouping, and agent selector.
 *
 * Used both in sidebar mode (Zotero's sidebar panel) and window mode (history button).
 * Shares the same Jotai store so data is always consistent.
 */

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  sessionsAtom,
  hasMoreSessionsAtom,
  sessionsOffsetAtom,
  isLoadingMoreSessionsAtom,
  sessionsLoadedAtom,
  groupByAtom,
  sidebarFilterAtom,
  soulsAtom,
  agentsAtom,
  sidebarChatSessionIdAtom,
  sidebarViewAtom,
} from "../../atoms/sidebar";
import { activeSessionIdAtom, activeSoulIdAtom } from "../../atoms/chat";
import { getString, getSoulName } from "../../utils/locale";
import { getSoulTags } from "../../utils/soulTags";
import {
  PlusIcon,
  DownloadIcon,
  ChevronDownIcon,
  CheckIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { useLeaderoAPI } from "../../hooks/useLeaderoAPI";
import { getStore } from "../../store";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createSession,
  loadSessionsFirstPage,
} from "../../utils/sessionHelpers";
import { addToastAtom } from "../../atoms/chat";
import { SessionList } from "./SessionList";
import { SessionSearch } from "./SessionSearch";
import { useSessionActions } from "./useSessionActions";
import { useBatchOperations } from "./useBatchOperations";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export interface SessionPaneProps {
  location?: "library" | "reader";
  /** Called when a session is selected (for window mode to switch back to chat) */
  onSelectSession?: (id: string) => void;
}

/** Number of sessions fetched per page (initial load + each "load more"). */
const SESSIONS_PAGE_SIZE = 100;

export function SessionPane({ onSelectSession }: SessionPaneProps) {
  const sessions = useAtomValue(sessionsAtom);
  const groupBy = useAtomValue(groupByAtom);
  const filterQuery = useAtomValue(sidebarFilterAtom);
  const activeSessionId = useAtomValue(activeSessionIdAtom);
  const souls = useAtomValue(soulsAtom);
  const agents = useAtomValue(agentsAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const setSessions = useSetAtom(sessionsAtom);
  const setHasMoreSessions = useSetAtom(hasMoreSessionsAtom);
  const setSessionsOffset = useSetAtom(sessionsOffsetAtom);
  const setIsLoadingMore = useSetAtom(isLoadingMoreSessionsAtom);
  const hasMoreSessions = useAtomValue(hasMoreSessionsAtom);
  const sessionsOffset = useAtomValue(sessionsOffsetAtom);
  const isLoadingMore = useAtomValue(isLoadingMoreSessionsAtom);
  const setFilter = useSetAtom(sidebarFilterAtom);
  const setGroupBy = useSetAtom(groupByAtom);
  const setActiveSessionId = useSetAtom(activeSessionIdAtom);
  const setSidebarView = useSetAtom(sidebarViewAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const addToast = useSetAtom(addToastAtom);
  const api = useLeaderoAPI();

  const [agentMap, setAgentMap] = useState<
    Map<string, { name: string; soulId: string; description?: string }>
  >(new Map());
  const soulMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of souls) map.set(s.id, getSoulName(s.id, s.name));
    return map;
  }, [souls]);
  const [soulDropdownOpen, setSoulDropdownOpen] = useState(false);
  const soulSelectorRef = useRef<HTMLDivElement>(null);
  const [jumpValue, setJumpValue] = useState("");
  const [jumpError, setJumpError] = useState("");
  const jumpInputRef = useRef<HTMLInputElement>(null);

  // Loading & async operation states
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [switchingSoul, setSwitchingSoul] = useState(false);

  // Batch mode state
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const abortBatchRef = useRef(false);

  // Load sessions on mount (first page only; subsequent pages via loadMore)
  // C3: sessionsLoadedAtom 去重——useSessionManager（窗口先挂载/侧栏 ChatPane）
  // 已加载过则跳过首拉，避免重复 DB 读取；首拉统一走 loadSessionsFirstPage。
  useEffect(() => {
    async function load() {
      try {
        if (!api?.chat?.listSessionsPaged) return;
        if (getStore().get(sessionsLoadedAtom)) return;
        const { items, total } = await loadSessionsFirstPage(
          api,
          SESSIONS_PAGE_SIZE,
        );
        setSessions(items);
        setSessionsOffset(items.length);
        setHasMoreSessions(items.length < total);
        getStore().set(sessionsLoadedAtom, true);
      } catch {
        addToast({
          message: getString("chat-error-load-sessions"),
          severity: "error",
        });
      } finally {
        setLoading(false);
      }
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setSessions, setHasMoreSessions, setSessionsOffset, addToast]);

  // Load the next page of sessions (appends to the atom). Guarded against
  // concurrent calls and no-more-pages. Uses refs for guard values so the
  // callback identity stays stable for memoized children.
  const hasMoreRef = useRef(hasMoreSessions);
  hasMoreRef.current = hasMoreSessions;
  const offsetRef = useRef(sessionsOffset);
  offsetRef.current = sessionsOffset;
  const loadingMoreRef = useRef(isLoadingMore);
  loadingMoreRef.current = isLoadingMore;
  const apiRef = useRef(api);
  apiRef.current = api;

  const loadMoreSessions = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current) return;
    if (!apiRef.current?.chat?.listSessionsPaged) return;
    setIsLoadingMore(true);
    try {
      const { items, total } = await apiRef.current.chat.listSessionsPaged(
        undefined,
        {
          limit: SESSIONS_PAGE_SIZE,
          offset: offsetRef.current,
        },
      );
      setSessions((prev) => [...prev, ...items]);
      setSessionsOffset((prev) => prev + items.length);
      setHasMoreSessions(offsetRef.current + items.length < total);
    } catch {
      // Silently skip — the user can scroll/retry.
    } finally {
      setIsLoadingMore(false);
    }
  }, [setSessions, setSessionsOffset, setHasMoreSessions, setIsLoadingMore]);

  // Build agent name map (soulId -> agent name for display)
  useEffect(() => {
    const map = new Map<
      string,
      { name: string; soulId: string; description?: string }
    >();
    for (const a of agents)
      map.set(a.soulId, {
        name: getSoulName(a.soulId || a.id, a.name),
        soulId: a.soulId,
        description: a.description,
      });
    setAgentMap(map);
  }, [agents]);

  // Close soul dropdown on outside click
  useEffect(() => {
    if (!soulDropdownOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (
        soulSelectorRef.current &&
        !soulSelectorRef.current.contains(e.target as Node)
      ) {
        setSoulDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [soulDropdownOpen]);

  async function handleNewSession() {
    try {
      // Create session in memory only — persisted to DB on first message
      const { id, session } = createSession(activeSoulId || "default");
      setSessions([session, ...sessions]);
      setActiveSessionId(id);
      if (onSelectSession) {
        onSelectSession(id);
      } else {
        setSidebarChatSession(id);
      }
    } catch {
      addToast({
        message: getString("chat-error-create-session"),
        severity: "error",
      });
    }
  }

  const sessionActions = useSessionActions({
    sessions,
    activeSessionId,
    activeSoulId,
    onSelectSession,
    api,
    setDeletingId,
    setPinningId,
    setRenamingId,
    setSwitchingSoul,
    setSoulDropdownOpen,
    jumpValue,
    setJumpValue,
    setJumpError,
  });

  const batchOps = useBatchOperations({
    sessions,
    activeSessionId,
    api,
    selectedIds,
    abortBatchRef,
    setBatchMode,
    setSelectedIds,
    setBatchProgress,
  });

  const activeAgentInfo = agentMap.get(activeSoulId);
  const activeSoulName =
    activeAgentInfo?.name || activeSoulId || getString("settings-default");

  return (
    <div className="sidebar-container">
      <div className="sidebar-header">
        <span className="sidebar-title">Leadero</span>
        <div className="sidebar-header-actions">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSidebarView("recommend")}
          >
            {getString("recommend-panel-button")}
          </Button>
          <Button variant="secondary" size="sm" onClick={handleNewSession}>
            <PlusIcon size={ICON.base} />
            {getString("chat-sidebar-new-session")}
          </Button>
        </div>
      </div>

      {/* Agent Selector — 窗口模式（onSelectSession 存在）隐藏：角色切换由
          AgentRail 承担，历史浮层内再放选择器是重复入口（布局 P4）。 */}
      {!onSelectSession && agents.length > 0 && (
        <div className="sidebar-soul-selector" ref={soulSelectorRef}>
          <div
            className="soul-select-trigger"
            style={
              switchingSoul
                ? { opacity: 0.6, pointerEvents: "none" }
                : undefined
            }
            onClick={() => setSoulDropdownOpen(!soulDropdownOpen)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
          >
            <span className="soul-select-label">
              {getString("sidebar-agent-label")}
            </span>
            <span className="soul-select-value">{activeSoulName}</span>
            <ChevronDownIcon
              size={ICON.sm}
              className={`soul-select-arrow ${soulDropdownOpen ? "open" : ""}`}
            />
          </div>
          {soulDropdownOpen && (
            <div className="soul-select-dropdown">
              {agents.map((agent) => (
                <div
                  key={agent.id}
                  className={`soul-select-option ${agent.soulId === activeSoulId ? "selected" : ""}`}
                  onClick={() => sessionActions.handleAgentSelect(agent.soulId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                >
                  <span className="soul-option-name">
                    {getSoulName(agent.soulId || agent.id, agent.name)}
                  </span>
                  {(() => {
                    const count = agent.tools?.length ?? 0;
                    const tags = getSoulTags(agent.id);
                    if (!count && !tags) return null;
                    return (
                      <span className="soul-option-tags">
                        {count ? `(${count})` : ""}
                        {count && tags ? " " : ""}
                        {tags}
                      </span>
                    );
                  })()}
                  {agent.description && (
                    <span className="soul-option-desc">
                      {agent.description}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <SessionSearch value={filterQuery} onChange={setFilter} />

      <div className="sidebar-actions">
        <div className="sidebar-actions-row">
          <div
            className="group-select"
            onClick={() => {
              const next =
                groupBy === "date"
                  ? "soul"
                  : groupBy === "soul"
                    ? "none"
                    : "date";
              setGroupBy(next);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
          >
            <span>
              {groupBy === "date"
                ? getString("chat-sidebar-group-date")
                : groupBy === "soul"
                  ? getString("chat-sidebar-group-soul")
                  : getString("common-all")}
            </span>
          </div>
          <div className="sidebar-action-btns">
            {!batchMode && (
              <Button
                variant="ghost"
                size="icon"
                className="sidebar-icon-btn"
                onClick={batchOps.handleToggleBatchMode}
                tooltip={getString("session-batch-select")}
                aria-label={getString("session-batch-select")}
              >
                <CheckIcon size={ICON.sm} />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="sidebar-icon-btn"
              disabled={!activeSessionId}
              onClick={() =>
                sessionActions.handleExportSession(activeSessionId)
              }
              tooltip={getString("sidebar-export-chat")}
              aria-label={getString("sidebar-export-chat")}
            >
              <DownloadIcon size={ICON.sm} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="sidebar-icon-btn"
              onClick={sessionActions.handleAttachItems}
              tooltip={getString("sidebar-attach-items")}
              aria-label={getString("sidebar-attach-items")}
            >
              <DownloadIcon
                size={ICON.sm}
                style={{ transform: "rotate(180deg)" }}
              />
            </Button>
          </div>
        </div>
      </div>

      <SessionList
        sessions={sessions}
        activeSessionId={activeSessionId}
        groupBy={groupBy}
        filterQuery={filterQuery}
        loading={loading}
        onSelect={sessionActions.handleSelectSession}
        onDelete={sessionActions.handleDeleteCallback}
        onPin={sessionActions.handlePinCallback}
        onRename={sessionActions.handleRenameCallback}
        onExport={sessionActions.handleExportCallback}
        deletingId={deletingId}
        pinningId={pinningId}
        renamingId={renamingId}
        soulMap={soulMap}
        batchMode={batchMode}
        selectedIds={selectedIds}
        onBatchSelect={batchOps.handleBatchSelect}
        hasMore={hasMoreSessions}
        isLoadingMore={isLoadingMore}
        onLoadMore={loadMoreSessions}
      />

      {/* Batch action bar */}
      {batchMode && (
        <div className="batch-action-bar">
          <div className="batch-action-left">
            <Button
              variant="ghost"
              size="sm"
              className="batch-action-btn small"
              onClick={batchOps.handleBatchSelectAll}
            >
              {getString("session-batch-select-all")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="batch-action-btn small"
              onClick={batchOps.handleBatchDeselectAll}
            >
              {getString("session-batch-deselect-all")}
            </Button>
          </div>
          <div className="batch-action-right">
            {batchProgress ? (
              <span className="batch-progress-text">
                {getString("session-batch-delete-progress", {
                  current: batchProgress.current,
                  total: batchProgress.total,
                })}
              </span>
            ) : (
              <Button
                variant="destructive"
                size="sm"
                disabled={selectedIds.size === 0}
                onClick={batchOps.handleBatchDelete}
              >
                {getString("session-batch-delete", { count: selectedIds.size })}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="batch-action-btn small"
              onClick={() => {
                if (batchProgress) {
                  abortBatchRef.current = true;
                } else {
                  batchOps.handleToggleBatchMode();
                }
              }}
            >
              {getString("btn-cancel")}
            </Button>
          </div>
        </div>
      )}

      {/* Jump to session ID */}
      <div className="sidebar-jump">
        <Input
          ref={jumpInputRef}
          type="text"
          className="sidebar-jump-input"
          placeholder={getString("sidebar-jump-placeholder")}
          value={jumpValue}
          onChange={(e) => {
            setJumpValue(e.target.value);
            setJumpError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") sessionActions.handleJumpToSession();
          }}
        />
        {jumpError && <div className="jump-error">{jumpError}</div>}
      </div>

      {/* Soul footer — 当前 soul 身份持续可见（窗口模式隐藏，AgentRail 已承担） */}
      {!onSelectSession && activeAgentInfo && (
        <div
          className="sidebar-soul-footer"
          onClick={() => setSoulDropdownOpen(!soulDropdownOpen)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.currentTarget.click();
            }
          }}
        >
          <Avatar className="size-7">
            <AvatarFallback className="sidebar-soul-footer-avatar bg-[var(--leadero-brand)] text-[color:var(--text-on-accent)]">
              {(activeSoulName || "?").charAt(0)}
            </AvatarFallback>
          </Avatar>
          <div className="sidebar-soul-footer-info">
            <span className="sidebar-soul-footer-name">{activeSoulName}</span>
            {activeAgentInfo.description && (
              <span className="sidebar-soul-footer-desc">
                {activeAgentInfo.description}
              </span>
            )}
          </div>
          <ChevronDownIcon
            size={ICON.sm}
            className={`sidebar-soul-footer-arrow ${soulDropdownOpen ? "open" : ""}`}
          />
        </div>
      )}
    </div>
  );
}
