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
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onPin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onExport?: (id: string) => void;
  soulMap?: Map<string, string>;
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
  onSelect,
  onDelete,
  onPin,
  onRename,
  onExport,
  soulMap,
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
          {group.sessions.map((session) => (
            <SessionItem
              key={session.id}
              session={session}
              isActive={session.id === activeSessionId}
              onSelect={onSelect}
              onDelete={onDelete}
              onPin={onPin}
              onRename={onRename}
              onExport={onExport}
            />
          ))}
        </React.Fragment>
      ))}
    </div>
  );
}
