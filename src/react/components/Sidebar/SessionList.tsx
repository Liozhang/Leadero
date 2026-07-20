/**
 * SessionList — Session list with grouping, search, and empty state.
 *
 * Uses @tanstack/react-virtual to window the rendered rows: only the visible
 * items (+ overscan) are mounted to the DOM, so the list scales to thousands
 * of sessions without DOM bloat.
 */

import React, { useEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { ChatSession, SessionGroupBy } from "../../../types/chat";
import { SessionItem } from "./SessionItem";
import { SessionGroupHeader } from "./SessionGroupHeader";
import { getString } from "../../utils/locale";

interface SessionGroup {
  label: string;
  sessions: ChatSession[];
}

export interface SessionListProps {
  sessions: ChatSession[];
  activeSessionId: string;
  groupBy: SessionGroupBy;
  filterQuery: string;
  loading?: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onPin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onExport?: (id: string) => void;
  soulMap?: Map<string, string>;
  /** ID of session currently being deleted (dim it) */
  deletingId?: string | null;
  /** ID of session currently being pinned/unpinned */
  pinningId?: string | null;
  /** ID of session currently being renamed (show saving indicator) */
  renamingId?: string | null;
  /** Whether batch mode is active */
  batchMode?: boolean;
  /** Set of selected session IDs in batch mode */
  selectedIds?: Set<string>;
  /** Callback when a session is toggled in batch mode */
  onBatchSelect?: (id: string) => void;
  /** Whether more pages can be loaded from the backend */
  hasMore?: boolean;
  /** Whether a "load more" fetch is currently in-flight */
  isLoadingMore?: boolean;
  /** Called when the user scrolls near the bottom (infinite-scroll trigger) */
  onLoadMore?: () => void;
}

/** Fixed row heights (must match the CSS min-height values). */
const ITEM_ROW_HEIGHT = 34;
const HEADER_ROW_HEIGHT = 24;

/** Skeleton row shown during initial load */
function SkeletonRow({ index }: { index: number }) {
  return (
    <div className="session-item session-dimmed">
      <span
        className="session-title skeleton-title"
        style={{
          width: `${60 + (index % 3) * 15}%`,
        }}
      >
        {getString("common-loading")}
      </span>
      <span className="session-meta skeleton-meta">...</span>
    </div>
  );
}

/**
 * Flattened virtual row: either a group header or a session item.
 * The groups (which are React.Fragments with no DOM wrapper) are flattened into
 * a single sequence so the virtualizer can index uniformly.
 */
type FlatRow =
  | { kind: "header"; key: string; label: string }
  | { kind: "item"; key: string; session: ChatSession };

/**
 * A single virtualized session row. Wraps SessionItem with the dimmed wrapper
 * and an absolutely-positioned operation hint (pinning/renaming) so the hint
 * does not inflate the row's measured height.
 *
 * Memoized (default shallow compare) — re-renders only when its own props
 * change, not when unrelated rows' transient states flip. Relies on upstream
 * callback stability (see useSessionActions ref-stabilization).
 */
const VirtualizedSessionRow = React.memo(function VirtualizedSessionRow({
  session,
  isActive,
  isDeleting,
  operationHint,
  onSelect,
  onDelete,
  onPin,
  onRename,
  onExport,
  batchMode,
  selected,
  onBatchSelect,
}: {
  session: ChatSession;
  isActive: boolean;
  isDeleting: boolean;
  /** 'pinning' | 'renaming' | null — shows an overlay hint */
  operationHint: "pinning" | "renaming" | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onPin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onExport?: (id: string) => void;
  batchMode?: boolean;
  selected?: boolean;
  onBatchSelect?: (id: string) => void;
}) {
  return (
    <div
      className={isDeleting ? "session-dimmed" : undefined}
      style={{ position: "relative" }}
    >
      <SessionItem
        session={session}
        isActive={isActive}
        onSelect={onSelect}
        onDelete={onDelete}
        onPin={onPin}
        onRename={onRename}
        onExport={onExport}
        batchMode={batchMode}
        selected={selected}
        onBatchSelect={onBatchSelect}
      />
      {operationHint && (
        <div
          className="session-operation-hint"
          style={{ position: "absolute", left: 0, right: 0, top: "100%" }}
        >
          ...
        </div>
      )}
    </div>
  );
});

function groupSessions(
  sessions: ChatSession[],
  groupBy: SessionGroupBy,
  soulMap?: Map<string, string>,
): SessionGroup[] {
  // Sort: pinned first, then by updatedAt desc
  const sorted = [...sessions].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return b.updatedAt - a.updatedAt;
  });

  if (groupBy === "none") {
    return [{ label: "", sessions: sorted }];
  }

  if (groupBy === "soul") {
    const groupsMap = new Map<string, ChatSession[]>();
    for (const session of sorted) {
      const soulName = soulMap?.get(session.soulId) || session.soulId;
      if (!groupsMap.has(soulName)) groupsMap.set(soulName, []);
      groupsMap.get(soulName)!.push(session);
    }
    return Array.from(groupsMap.entries()).map(([label, sessions]) => ({
      label,
      sessions,
    }));
  }

  if (groupBy === "paper") {
    const groupsMap = new Map<string, ChatSession[]>();
    for (const session of sorted) {
      const paperId = session.context?.paperItemId || session.context?.itemId;
      const paperTitle = paperId ? `Item ${paperId}` : getString("common-all");
      if (!groupsMap.has(paperTitle)) groupsMap.set(paperTitle, []);
      groupsMap.get(paperTitle)!.push(session);
    }
    return Array.from(groupsMap.entries()).map(([label, sessions]) => ({
      label,
      sessions,
    }));
  }

  // Date grouping (default)
  const groupsMap = new Map<string, ChatSession[]>();
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;

  for (const session of sorted) {
    const daysDiff = Math.floor((now - session.updatedAt) / oneDay);
    let label: string;
    if (daysDiff === 0) label = getString("common-today");
    else if (daysDiff === 1) label = getString("common-yesterday");
    else if (daysDiff < 7) label = getString("chat-sidebar-group-this-week");
    else if (daysDiff < 30) label = getString("chat-sidebar-group-this-month");
    else label = getString("chat-sidebar-group-earlier");

    if (!groupsMap.has(label)) groupsMap.set(label, []);
    groupsMap.get(label)!.push(session);
  }

  return Array.from(groupsMap.entries()).map(([label, sessions]) => ({
    label,
    sessions,
  }));
}

export function SessionList({
  sessions,
  activeSessionId,
  groupBy,
  filterQuery,
  loading,
  onSelect,
  onDelete,
  onPin,
  onRename,
  onExport,
  soulMap,
  deletingId,
  pinningId,
  renamingId,
  batchMode,
  selectedIds,
  onBatchSelect,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: SessionListProps) {
  // Filter sessions
  const filtered = useMemo(() => {
    if (!filterQuery) return sessions;
    const q = filterQuery.toLowerCase();
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) || s.soulId.toLowerCase().includes(q),
    );
  }, [sessions, filterQuery]);

  // Group sessions
  const groups = useMemo(
    () => groupSessions(filtered, groupBy, soulMap),
    [filtered, groupBy, soulMap],
  );

  // Flatten groups into a single heterogeneous row sequence for the virtualizer.
  const flatRows = useMemo<FlatRow[]>(() => {
    const out: FlatRow[] = [];
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      if (g.label)
        out.push({ kind: "header", key: `h-${gi}-${g.label}`, label: g.label });
      for (const s of g.sessions)
        out.push({ kind: "item", key: s.id, session: s });
    }
    return out;
  }, [groups]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: flatRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) =>
      flatRows[i].kind === "header" ? HEADER_ROW_HEIGHT : ITEM_ROW_HEIGHT,
    overscan: 8,
  });

  // Infinite-scroll: when the last rendered virtual row is within a few rows of
  // the end (and more pages exist), trigger loadMore. Skipped during active
  // filtering (user is searching, not browsing) and while a fetch is in-flight.
  const virtualItems = virtualizer.getVirtualItems();
  useEffect(() => {
    if (!onLoadMore || !hasMore || isLoadingMore) return;
    if (filterQuery) return; // don't auto-page while filtering
    if (virtualItems.length === 0) return;
    const last = virtualItems[virtualItems.length - 1];
    if (last.index >= flatRows.length - 4) {
      onLoadMore();
    }
  }, [
    virtualItems,
    flatRows.length,
    onLoadMore,
    hasMore,
    isLoadingMore,
    filterQuery,
  ]);

  // Show skeleton rows during initial load

  // Show skeleton rows during initial load
  if (loading) {
    return (
      <div className="sidebar-sessions leadero-scroll">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonRow key={i} index={i} />
        ))}
      </div>
    );
  }

  if (filtered.length === 0) {
    return (
      <div className="session-empty">
        <div className="empty-icon">
          <svg
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ opacity: 0.4 }}
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </div>
        <div className="empty-text">
          {filterQuery
            ? getString("chat-sidebar-no-results")
            : getString("chat-sidebar-empty")}
        </div>
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="sidebar-sessions leadero-scroll">
      <div
        style={{
          height: virtualizer.getTotalSize(),
          position: "relative",
          width: "100%",
        }}
      >
        {virtualItems.map((virtualItem) => {
          const row = flatRows[virtualItem.index];
          if (row.kind === "header") {
            return (
              <div
                key={row.key}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${virtualItem.start}px)`,
                }}
              >
                <SessionGroupHeader label={row.label} />
              </div>
            );
          }
          const session = row.session;
          const isDeleting = deletingId === session.id;
          const isPinning = pinningId === session.id;
          const isRenaming = renamingId === session.id;
          return (
            <div
              key={row.key}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${virtualItem.start}px)`,
              }}
            >
              <VirtualizedSessionRow
                session={session}
                isActive={session.id === activeSessionId}
                isDeleting={isDeleting}
                operationHint={
                  isPinning ? "pinning" : isRenaming ? "renaming" : null
                }
                onSelect={onSelect}
                onDelete={onDelete}
                onPin={onPin}
                onRename={onRename}
                onExport={onExport}
                batchMode={batchMode}
                selected={selectedIds?.has(session.id)}
                onBatchSelect={onBatchSelect}
              />
            </div>
          );
        })}
      </div>
      {isLoadingMore && (
        <div
          className="session-item session-dimmed"
          style={{ justifyContent: "center" }}
        >
          <span
            className="session-title skeleton-title"
            style={{ width: "40%" }}
          >
            {getString("common-loading")}
          </span>
        </div>
      )}
    </div>
  );
}
