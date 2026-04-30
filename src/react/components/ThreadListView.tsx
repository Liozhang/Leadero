/**
 * ThreadListView — Session list overlay (exact beaver-zotero pattern).
 * Renders as an overlay with backdrop + slide-in panel from the right.
 * Features: search with debounce, date grouping, inline rename, delete.
 */

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { sessionsAtom, sidebarVisibleAtom } from '../atoms/sidebar';
import { activeSessionIdAtom } from '../atoms/chat';
import { SearchIcon, CloseIcon, TrashIcon, EditIcon, CheckIcon, PinIcon } from '../utils/icons';
import { formatRelativeTime } from '../utils/locale';

export interface ThreadListViewProps {
  onSelectSession?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onTogglePin?: (sessionId: string) => void;
  soulMap?: Map<string, string>;
}

/** Date grouping helper (beaver pattern) */
function getDateGroup(timestamp: number): string {
  const now = new Date();
  const date = new Date(timestamp);
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return 'This Week';
  if (diffDays < 30) return 'This Month';
  return 'Older';
}

/** Highlight matching text */
function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const lower = text.toLowerCase();
  const idx = lower.indexOf(query.toLowerCase());
  if (idx === -1) return text;

  return (
    <>
      {text.substring(0, idx)}
      <span className="thread-match">{text.substring(idx, idx + query.length)}</span>
      {text.substring(idx + query.length)}
    </>
  );
}

export function ThreadListView({
  onSelectSession,
  onDeleteSession,
  onRenameSession,
  onTogglePin,
  soulMap,
}: ThreadListViewProps) {
  const sessions = useAtomValue(sessionsAtom);
  const activeSessionId = useAtomValue(activeSessionIdAtom);
  const setSidebarVisible = useSetAtom(sidebarVisibleAtom);

  const [searchQuery, setSearchQuery] = useState('');
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Debounced search
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebouncedQuery(searchQuery), 400);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [searchQuery]);

  // Filter sessions
  const filtered = useMemo(() => {
    if (!debouncedQuery) return sessions;
    const q = debouncedQuery.toLowerCase();
    return sessions.filter((s) => {
      const title = s.title.toLowerCase().includes(q);
      const soulName = (soulMap?.get(s.soulId) || '').toLowerCase().includes(q);
      const snippet = (s.lastMessageSnippet || '').toLowerCase().includes(q);
      return title || soulName || snippet;
    });
  }, [sessions, debouncedQuery]);

  // Sort: pinned first, then by updatedAt descending
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [filtered]);

  // Group by date
  const grouped = useMemo(() => {
    const groups: Record<string, typeof sorted> = {};
    for (const session of sorted) {
      const group = session.pinned ? 'Pinned' : getDateGroup(session.updatedAt);
      if (!groups[group]) groups[group] = [];
      groups[group].push(session);
    }
    return groups;
  }, [sorted]);

  const handleClose = useCallback(() => {
    setSidebarVisible(false);
  }, [setSidebarVisible]);

  const handleSelect = useCallback((id: string) => {
    onSelectSession?.(id);
    setSidebarVisible(false);
  }, [onSelectSession, setSidebarVisible]);

  const handleStartRename = useCallback((session: typeof sessions[0]) => {
    setRenameId(session.id);
    setRenameText(session.title || '');
  }, []);

  const handleSaveRename = useCallback(() => {
    if (renameId && renameText.trim()) {
      onRenameSession?.(renameId, renameText.trim());
    }
    setRenameId(null);
    setRenameText('');
  }, [renameId, renameText, onRenameSession]);

  const handleCancelRename = useCallback(() => {
    setRenameId(null);
    setRenameText('');
  }, []);

  const handleRenameKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSaveRename();
    if (e.key === 'Escape') handleCancelRename();
  }, [handleSaveRename, handleCancelRename]);

  // Auto-focus rename input
  useEffect(() => {
    if (renameId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renameId]);

  // Build className with hovered state
  function getItemClasses(session: typeof sessions[0]): string {
    const base = 'thread-list-item';
    if (session.id === activeSessionId) return `${base} thread-list-item-active`;
    if (hoveredId === session.id) return `${base} thread-list-item-hovered`;
    return base;
  }

  return (
    <div className="thread-overlay-container">
      {/* Backdrop */}
      <div className="thread-overlay-backdrop" onClick={handleClose} />

      {/* Panel */}
      <div className="thread-overlay-panel">
        {/* Title */}
        <div className="thread-overlay-title">Chats</div>

        {/* Search */}
        <div className="px-3 pb-2">
          <div className="thread-search-wrapper">
            <span className="thread-search-icon">
              <SearchIcon size={14} />
            </span>
            <input
              className="thread-search-input"
              type="text"
              placeholder="Search chats..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            {searchQuery && (
              <span
                className="thread-search-icon cursor-pointer"
                onClick={() => setSearchQuery('')}
              >
                <CloseIcon size={12} />
              </span>
            )}
          </div>
        </div>

        {/* Session list */}
        <div className="flex-1 overflow-y-auto px-1">
          {sorted.length === 0 && (
            <div className="thread-list-empty">
              {debouncedQuery ? 'No matching chats' : 'No chats yet'}
            </div>
          )}

          {Object.entries(grouped).map(([groupName, items]) => (
            <React.Fragment key={groupName}>
              <div className="thread-group-header">{groupName}</div>
              {items.map((session) => (
                <div
                  key={session.id}
                  className={getItemClasses(session)}
                  onClick={() => session.id !== activeSessionId && handleSelect(session.id)}
                  onMouseEnter={() => setHoveredId(session.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  {renameId === session.id ? (
                    <div className="thread-rename" onClick={(e) => e.stopPropagation()}>
                      <input
                        ref={renameInputRef}
                        className="thread-rename-input"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={handleRenameKeyDown}
                      />
                      <div className="thread-rename-actions">
                        <span className="thread-rename-btn" onClick={handleSaveRename}>
                          <CheckIcon size={12} />
                        </span>
                        <span className="thread-rename-btn" onClick={handleCancelRename}>
                          <CloseIcon size={12} />
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 min-w-0">
                        <div className="thread-list-item-name truncate">
                          {session.pinned && <PinIcon size={10} />}
                          {highlightMatch(session.title || 'Untitled', debouncedQuery)}
                        </div>
                        <div className="thread-list-item-meta">
                          {soulMap?.get(session.soulId) && (
                            <>{soulMap.get(session.soulId)}</>
                          )}
                          {soulMap?.get(session.soulId) && session.messageCount > 0 && (
                            <> · </>
                          )}
                          {session.messageCount > 0 && (
                            <>{session.messageCount} msg{session.messageCount > 1 ? 's' : ''}</>
                          )}
                        </div>
                        {session.lastMessageSnippet && (
                          <div className="thread-list-item-snippet">
                            {session.lastMessageSnippet}
                          </div>
                        )}
                        <div className="thread-list-item-time">
                          {formatRelativeTime(session.updatedAt)}
                        </div>
                      </div>
                      <div className="thread-list-item-actions">
                        <span onClick={(e) => { e.stopPropagation(); handleStartRename(session); }} title="Rename">
                          <EditIcon size={12} />
                        </span>
                        <span onClick={(e) => { e.stopPropagation(); onTogglePin?.(session.id); }} title={session.pinned ? 'Unpin' : 'Pin'}>
                          <PinIcon size={12} />
                        </span>
                        <span onClick={(e) => { e.stopPropagation(); onDeleteSession?.(session.id); }} title="Delete">
                          <TrashIcon size={12} />
                        </span>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
