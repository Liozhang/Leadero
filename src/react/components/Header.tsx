/**
 * Header — Top bar with icon+text buttons.
 * Tooltips are removed (unreliable in XUL). Buttons use
 * `leadero-header-btn` for consistent hover/active styling.
 *
 * Left: close (window only), chat history, new session.
 * Right: search, mode toggle, model selector, settings.
 */

import React, { useEffect } from 'react';
import { useAtomValue } from 'jotai';
import { chatModeAtom } from '../atoms/agent';
import { CloseIcon, ClockIcon, PlusIcon, BotIcon, SearchIcon, ArrowLeftIcon } from '../utils/icons';
import { getString } from '../utils/locale';
import { ModelSelectionButton } from './ui/ModelSelectionButton';

interface HeaderProps {
  onClose?: () => void;
  onNewSession?: () => void;
  onToggleMode?: () => void;
  onToggleSearch?: () => void;
  onToggleHistory?: () => void;
  /** Show back arrow instead of close X (for sidebar inline chat) */
  backButton?: boolean;
}

const Header: React.FC<HeaderProps> = ({ onClose, onNewSession, onToggleMode, onToggleSearch, onToggleHistory, backButton }) => {
  const chatMode = useAtomValue(chatModeAtom);

  // Cmd/Ctrl+N: new session
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
        e.preventDefault();
        onNewSession?.();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onNewSession]);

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
            {backButton ? <ArrowLeftIcon size={16} /> : <CloseIcon size={16} />}
          </div>
        )}
        <div
          className="leadero-header-btn"
          onClick={onToggleHistory}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleHistory?.(); } }}
          role="button"
          tabIndex={0}
          title={getString('header-chat-history')}
          aria-label={getString('header-chat-history')}
        >
          <ClockIcon size={16} />
          <span className="leadero-header-btn-label">{getString('header-history')}</span>
        </div>
        <div
          className="leadero-header-btn"
          onClick={onNewSession}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNewSession?.(); } }}
          role="button"
          tabIndex={0}
          title={getString('header-new-session')}
          aria-label={getString('header-new-session')}
        >
          <PlusIcon size={16} />
          <span className="leadero-header-btn-label">{getString('header-new')}</span>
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
            <SearchIcon size={16} />
          </div>
        )}
        <div
          className="leadero-header-btn"
          onClick={onToggleMode}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleMode?.(); } }}
          role="button"
          tabIndex={0}
          title={chatMode === 'agent' ? getString('header-agent-mode') : getString('header-chat-mode')}
          aria-label={chatMode === 'agent' ? getString('header-agent-mode') : getString('header-chat-mode')}
        >
          <BotIcon size={16} />
          <span className="leadero-header-btn-label">{chatMode === 'agent' ? getString('header-agent-mode') : getString('header-chat-mode')}</span>
        </div>
        <ModelSelectionButton compact />
      </div>
    </div>
  );
};

export default Header;
