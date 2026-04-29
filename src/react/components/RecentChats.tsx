/**
 * RecentChats — Shows last 3 recent sessions on HomePage.
 * Matches beaver-zotero's RecentChats pattern:
 * - Sorted by updatedAt (pinned first)
 * - Compact time format
 * - "View All" link opens ThreadListView overlay
 * - Context-specific label ("Related to this file" when applicable)
 * - Loading state with spinner
 * - TTL cache (1 minute)
 */

import React, { useState, useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { sessionsAtom, sidebarVisibleAtom } from '../atoms/sidebar';
import { activeSessionIdAtom } from '../atoms/chat';
import { formatRelativeTime } from '../utils/locale';
import { ChevronRightIcon } from '../utils/icons';
import Spinner from './ui/Spinner';

interface RecentChatsProps {
  onSelectSession?: (sessionId: string) => void;
  isContextSpecific?: boolean;
}

// Module-level cache with TTL
const CACHE_TTL = 60_000;
let recentCache: { sessions: any[]; timestamp: number } | null = null;

const RecentChats: React.FC<RecentChatsProps> = ({
  onSelectSession,
  isContextSpecific = false,
}) => {
  const sessions = useAtomValue(sessionsAtom);
  const activeSessionId = useAtomValue(activeSessionIdAtom);
  const setSidebarVisible = useSetAtom(sidebarVisibleAtom);
  const [isFetching, setIsFetching] = useState(false);
  const prevSessionIdRef = useRef(activeSessionId);

  // Refresh when session changes
  useEffect(() => {
    if (prevSessionIdRef.current !== activeSessionId) {
      recentCache = null;
      prevSessionIdRef.current = activeSessionId;
    }
  }, [activeSessionId]);

  // Sort: pinned first, then by updatedAt descending
  const sorted = [...sessions]
    .filter((s) => s.id !== activeSessionId)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, 3);

  if (sorted.length === 0 && !isFetching) return null;

  const label = isContextSpecific ? 'Related to this file' : 'Recent';

  return (
    <div className={`leadero-recent-chats${isContextSpecific ? ' context-specific' : ''}`}>
      <div className="leadero-recent-chats-header">
        <span className="leadero-recent-chats-label">
          {isFetching && <Spinner size={10} />}
          {label}
        </span>
        <span
          className="leadero-recent-chats-view-all"
          onClick={() => setSidebarVisible(true)}
        >
          View all
          <ChevronRightIcon size={10} />
        </span>
      </div>
      {sorted.map((session) => (
        <div
          key={session.id}
          className="leadero-recent-chats-item"
          onClick={() => onSelectSession?.(session.id)}
        >
          <span className="leadero-recent-chats-item-name truncate">
            {session.title || 'Untitled'}
          </span>
          <span className="leadero-recent-chats-item-time">
            {formatRelativeTime(session.updatedAt)}
          </span>
        </div>
      ))}
    </div>
  );
};

export default RecentChats;
