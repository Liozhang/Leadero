/**
 * Header — Top bar with icon+text buttons.
 * Tooltips are removed (unreliable in XUL). Buttons use
 * `leadero-header-btn` for consistent hover/active styling.
 *
 * Left: close (window only), chat history, new session.
 * Right: search, model selector, settings.
 */

import React, { useCallback, useEffect } from 'react';
import { CloseIcon, ClockIcon, PlusIcon, SearchIcon, ArrowLeftIcon, FileDownIcon } from '../utils/icons';
import { ICON } from '../utils/tokens';
import { getString } from '../utils/locale';
import { ModelSelectionButton } from './ui/ModelSelectionButton';
import { Spinner } from './ui/Spinner';
import { messagesAtom, activeSessionIdAtom, addToastAtom } from '../atoms/chat';
import { exportToMarkdown, downloadMarkdown } from '../utils/exportChat';
import { useAtomValue, useSetAtom } from 'jotai';

interface HeaderProps {
  onClose?: () => void;
  onNewSession?: () => void;
  onToggleSearch?: () => void;
  onToggleHistory?: () => void;
  /** Show back arrow instead of close X (for sidebar inline chat) */
  backButton?: boolean;
  /** Whether a new session is currently being created */
  creating?: boolean;
}

const Header: React.FC<HeaderProps> = ({ onClose, onNewSession, onToggleSearch, onToggleHistory, backButton, creating }) => {
  const messages = useAtomValue(messagesAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const addToast = useSetAtom(addToastAtom);

  const handleExport = useCallback(() => {
    try {
      if (messages.length === 0) return;
      const date = new Date().toISOString().slice(0, 10);
      const filename = getString('export-filename', { date });
      const title = getString('chat-session-title-prefix') + ' ' + sessionId.slice(0, 8);
      const md = exportToMarkdown({ messages, sessionTitle: title });
      downloadMarkdown(md, filename.replace(/"/g, ''));
      addToast({ message: getString('export-success'), severity: 'success', duration: 3000 });
    } catch {
      addToast({ message: getString('export-error'), severity: 'error', duration: 4000 });
    }
  }, [messages, sessionId, addToast]);
  // Cmd/Ctrl+N: new session (disabled while creating)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
        e.preventDefault();
        if (!creating) onNewSession?.();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onNewSession, creating]);

  return (
    <div className="leadero-header">
      {/* Left section */}
      <div className="leadero-header-left">
        {onClose && (
          <div
            className="leadero-header-btn"
            onClick={onClose}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClose(); } }}
            role="button"
            tabIndex={0}
            title={backButton ? getString('header-back') : getString('header-close')}
            aria-label={backButton ? getString('header-back') : getString('header-close')}
          >
            {backButton ? <ArrowLeftIcon size={ICON.lg} /> : <CloseIcon size={ICON.lg} />}
          </div>
        )}
        {!backButton && (
          <div
            className="leadero-header-btn"
            onClick={onToggleHistory}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleHistory?.(); } }}
            role="button"
            tabIndex={0}
            title={getString('header-chat-history')}
            aria-label={getString('header-chat-history')}
          >
            <ClockIcon size={ICON.lg} />
            <span className="leadero-header-btn-label">{getString('header-history')}</span>
          </div>
        )}
        <div
          className={`leadero-header-btn${creating ? ' disabled' : ''}`}
          onClick={() => { if (!creating) onNewSession?.(); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!creating) onNewSession?.(); } }}
          role="button"
          tabIndex={creating ? -1 : 0}
          title={creating ? getString('header-creating') : getString('header-new-session')}
          aria-label={creating ? getString('header-creating') : getString('header-new-session')}
        >
          {creating ? <Spinner size={ICON.lg} /> : <PlusIcon size={ICON.lg} />}
          <span className="leadero-header-btn-label">{creating ? getString('header-creating') : getString('header-new')}</span>
        </div>
      </div>

      {/* Right section */}
      <div className="leadero-header-right">
        {onToggleSearch && (
          <div
            className="leadero-header-btn"
            onClick={onToggleSearch}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleSearch(); } }}
            role="button"
            tabIndex={0}
            title={getString('header-search')}
            aria-label={getString('header-search')}
          >
            <SearchIcon size={ICON.lg} />
          </div>
        )}
        {messages.length > 0 && (
          <div
            className="leadero-header-btn"
            onClick={handleExport}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleExport(); } }}
            role="button"
            tabIndex={0}
            title={getString('header-export-chat')}
            aria-label={getString('header-export-chat')}
          >
            <FileDownIcon size={ICON.lg} />
          </div>
        )}
        <ModelSelectionButton compact />
      </div>
    </div>
  );
};

export default Header;
