/**
 * ThreadListView — Session list overlay.
 * Renders as an overlay with backdrop + slide-in panel from the right.
 * Features: search with debounce, date grouping, inline rename, delete.
 */

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { sessionsAtom, sidebarVisibleAtom } from '../atoms/sidebar';
import { activeSessionIdAtom } from '../atoms/chat';
import { SearchIcon, CloseIcon, TrashIcon, EditIcon, CheckIcon, PinIcon } from '../utils/icons';
import { ICON } from '../utils/iconSizes';
import { getString, formatRelativeTime } from '../utils/locale';
import ConfirmButton from './ui/ConfirmButton';

export interface ThreadListViewProps {
  onSelectSession?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onTogglePin?: (sessionId: string) => void;
  soulMap?: Map<string, string>;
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, debouncedQuery]);

  // Sort: pinned first, then by updatedAt descending
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [filtered]);

  // Group by date (stable keys for map, display labels applied in render)
  const grouped = useMemo(() => {
    const groups: Record<string, typeof sorted> = {};
    for (const session of sorted) {
      let key: string;
      if (session.pinned) {
        key = '__pinned__';
      } else {
        const diffDays = Math.floor((Date.now() - session.updatedAt) / (1000 * 60 * 60 * 24));
        if (diffDays === 0) key = 'today';
        else if (diffDays === 1) key = 'yesterday';
        else if (diffDays < 7) key = 'this_week';
        else if (diffDays < 30) key = 'this_month';
        else key = 'older';
      }
      if (!groups[key]) groups[key] = [];
      groups[key].push(session);
    }
    return groups;
  }, [sorted]);

  const groupLabel = useCallback((key: string): string => {
    switch (key) {
      case '__pinned__': return getString('chat-sidebar-group-pinned');
      case 'today': return getString('common-today');
      case 'yesterday': return getString('common-yesterday');
      case 'this_week': return getString('chat-sidebar-group-this-week');
      case 'this_month': return getString('chat-sidebar-group-this-month');
      case 'older': return getString('chat-sidebar-group-earlier');
      default: return key;
    }
  }, []);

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

  // Build className (hover handled by CSS :hover)
  function getItemClasses(session: typeof sessions[0]): string {
    const base = 'thread-list-item';
    if (session.id === activeSessionId) return `${base} thread-list-item-active`;
    return base;
  }

  return (
    <div className="thread-overlay-container">
      {/* Backdrop */}
      <div className="thread-overlay-backdrop" onClick={handleClose} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }} />

      {/* Panel */}
      <div className="thread-overlay-panel">
        {/* Title */}
        <div className="thread-overlay-title">{getString('header-chat-history')}</div>

        {/* Search */}
        <div className="px-3 pb-2">
          <div className="thread-search-wrapper">
            <span className="thread-search-icon">
              <SearchIcon size={ICON.base} />
            </span>
            <input
              className="thread-search-input"
              type="text"
              placeholder={getString('chat-sidebar-search-placeholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            {searchQuery && (
              <span
                className="thread-search-icon cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSearchQuery('');
                  }
                }}
              >
                <CloseIcon size={ICON.sm} />
              </span>
            )}
          </div>
        </div>

        {/* Session list */}
        <div className="flex-1 overflow-y-auto px-1">
          {sorted.length === 0 && (
            <div className="thread-list-empty">
              {debouncedQuery ? getString('chat-sidebar-no-results') : getString('chat-sidebar-empty')}
            </div>
          )}

          {Object.entries(grouped).map(([groupName, items]) => (
            <React.Fragment key={groupName}>
              <div className="thread-group-header">{groupLabel(groupName)}</div>
              {items.map((session) => (
                <div
                  key={session.id}
                  className={getItemClasses(session)}
                  onClick={() => session.id !== activeSessionId && handleSelect(session.id)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
                >
                  {renameId === session.id ? (
                    <div className="thread-rename" onClick={(e) => e.stopPropagation()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}>
                      <input
                        ref={renameInputRef}
                        className="thread-rename-input"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={handleRenameKeyDown}
                      />
                      <div className="thread-rename-actions">
                        <span className="thread-rename-btn" onClick={handleSaveRename}>
                          <CheckIcon size={ICON.sm} />
                        </span>
                        <span className="thread-rename-btn" onClick={handleCancelRename}>
                          <CloseIcon size={ICON.sm} />
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 min-w-0">
                        <div className="thread-list-item-name-row">
                          <span className="thread-list-item-name truncate">
                            {session.pinned && <PinIcon size={ICON.xs} />}
                            {highlightMatch(session.title || getString('common-untitled'), debouncedQuery)}
                          </span>
                          <span className="thread-list-item-time">
                            {formatRelativeTime(session.updatedAt)}
                          </span>
                        </div>
                        {session.lastMessageSnippet && (
                          <div className="thread-list-item-snippet">
                            {session.lastMessageSnippet}
                          </div>
                        )}
                      </div>
                      <div className="thread-list-item-actions">
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label={getString('chat-sidebar-action-rename')}
                          onClick={(e) => { e.stopPropagation(); handleStartRename(session); }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              handleStartRename(session);
                            }
                          }}
                          title={getString('chat-sidebar-action-rename')}
                        >
                          <EditIcon size={ICON.sm} />
                        </span>
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label={session.pinned ? getString('chat-sidebar-action-unpin') : getString('chat-sidebar-action-pin')}
                          onClick={(e) => { e.stopPropagation(); onTogglePin?.(session.id); }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              onTogglePin?.(session.id);
                            }
                          }}
                          title={session.pinned ? getString('chat-sidebar-action-unpin') : getString('chat-sidebar-action-pin')}
                        >
                          <PinIcon size={ICON.sm} />
                        </span>
                        <ConfirmButton
                          variant="ghost"
                          size="compact"
                          className="thread-list-item-delete"
                          title={getString('btn-delete')}
                          confirmMessage={getString('chat-sidebar-delete-confirm')}
                          confirmLabel={getString('btn-delete')}
                          cancelLabel={getString('btn-cancel')}
                          onConfirm={() => onDeleteSession?.(session.id)}
                        >
                          <TrashIcon size={ICON.sm} />
                        </ConfirmButton>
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
