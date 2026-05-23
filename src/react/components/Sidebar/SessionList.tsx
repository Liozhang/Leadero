/**
 * SessionList — Session list with grouping, search, and empty state.
 */

import React, { useMemo } from 'react';
import type { ChatSession, SessionGroupBy } from '../../../types/chat';
import { SessionItem } from './SessionItem';
import { SessionGroupHeader } from './SessionGroupHeader';
import { getString } from '../../utils/locale';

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
}

/** Skeleton row shown during initial load */
function SkeletonRow({ index }: { index: number }) {
  return (
    <div
      className="session-item"
      style={{ opacity: 0.4, pointerEvents: 'none' }}
    >
      <span
        className="session-title"
        style={{
          width: `${60 + (index % 3) * 15}%`,
          background: 'var(--fill-quaternary, #e0e0e0)',
          borderRadius: '3px',
          color: 'transparent',
          display: 'inline-block',
          height: '14px',
        }}
      >
        loading
      </span>
      <span
        className="session-meta"
        style={{
          width: '40px',
          background: 'var(--fill-quinary, #f0f0f0)',
          borderRadius: '3px',
          color: 'transparent',
          display: 'inline-block',
          height: '10px',
        }}
      >
        ...
      </span>
    </div>
  );
}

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

  if (groupBy === 'none') {
    return [{ label: '', sessions: sorted }];
  }

  if (groupBy === 'soul') {
    const groupsMap = new Map<string, ChatSession[]>();
    for (const session of sorted) {
      const soulName = soulMap?.get(session.soulId) || session.soulId;
      if (!groupsMap.has(soulName)) groupsMap.set(soulName, []);
      groupsMap.get(soulName)!.push(session);
    }
    return Array.from(groupsMap.entries()).map(([label, sessions]) => ({ label, sessions }));
  }

  if (groupBy === 'paper') {
    const groupsMap = new Map<string, ChatSession[]>();
    for (const session of sorted) {
      const paperId = session.context?.paperItemId || session.context?.itemId;
      const paperTitle = paperId ? `Item ${paperId}` : getString('chat-sidebar-group-all');
      if (!groupsMap.has(paperTitle)) groupsMap.set(paperTitle, []);
      groupsMap.get(paperTitle)!.push(session);
    }
    return Array.from(groupsMap.entries()).map(([label, sessions]) => ({ label, sessions }));
  }

  // Date grouping (default)
  const groupsMap = new Map<string, ChatSession[]>();
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;

  for (const session of sorted) {
    const daysDiff = Math.floor((now - session.updatedAt) / oneDay);
    let label: string;
    if (daysDiff === 0) label = getString('chat-sidebar-group-today');
    else if (daysDiff === 1) label = getString('chat-sidebar-group-yesterday');
    else if (daysDiff < 7) label = getString('chat-sidebar-group-this-week');
    else if (daysDiff < 30) label = getString('chat-sidebar-group-this-month');
    else label = getString('chat-sidebar-group-earlier');

    if (!groupsMap.has(label)) groupsMap.set(label, []);
    groupsMap.get(label)!.push(session);
  }

  return Array.from(groupsMap.entries()).map(([label, sessions]) => ({ label, sessions }));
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

  // Show skeleton rows during initial load
  if (loading) {
    return (
      <div className="sidebar-sessions">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonRow key={i} index={i} />
        ))}
      </div>
    );
  }

  if (filtered.length === 0) {
    return (
      <div className="session-empty">
        <div className="empty-icon">💭</div>
        <div className="empty-text">
          {filterQuery
            ? getString('chat-sidebar-no-results')
            : getString('chat-sidebar-empty')}
        </div>
      </div>
    );
  }

  return (
    <div className="sidebar-sessions">
      {groups.map((group, gi) => (
        <React.Fragment key={gi}>
          {group.label && <SessionGroupHeader label={group.label} />}
          {group.sessions.map((session) => {
            const isDeleting = deletingId === session.id;
            const isPinning = pinningId === session.id;
            const isRenaming = renamingId === session.id;
            return (
              <div
                key={session.id}
                style={isDeleting ? { opacity: 0.4, pointerEvents: 'none' } : undefined}
              >
                <SessionItem
                  session={session}
                  isActive={session.id === activeSessionId}
                  onSelect={onSelect}
                  onDelete={onDelete}
                  onPin={onPin}
                  onRename={onRename}
                  onExport={onExport}
                  batchMode={batchMode}
                  selected={selectedIds?.has(session.id)}
                  onBatchSelect={onBatchSelect}
                />
                {isPinning && (
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-tertiary, #999)', padding: '0 8px 2px', marginTop: -2 }}>
                    ...
                  </div>
                )}
                {isRenaming && (
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-tertiary, #999)', padding: '0 8px 2px', marginTop: -2 }}>
                    ...
                  </div>
                )}
              </div>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
}
