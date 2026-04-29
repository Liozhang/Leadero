/**
 * Header — Top bar matching beaver-zotero's Header pattern.
 * Left: close (window only), chat history (overlay), new session.
 * Right: search, mode toggle, model selector, settings.
 */

import React, { useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { sidebarVisibleAtom, settingsVisibleAtom } from '../atoms/sidebar';
import { chatModeAtom } from '../atoms/agent';
import Tooltip from './ui/Tooltip';
import { CloseIcon, ChatBubbleIcon, PlusIcon, SettingsIcon, BotIcon, SearchIcon, ArrowLeftIcon } from '../utils/icons';
import { ModelSelectionButton } from './ui/ModelSelectionButton';

interface HeaderProps {
  onClose?: () => void;
  onNewSession?: () => void;
  onToggleMode?: () => void;
  onToggleSearch?: () => void;
  /** Show back arrow instead of close X (for sidebar inline chat) */
  backButton?: boolean;
}

const Header: React.FC<HeaderProps> = ({ onClose, onNewSession, onToggleMode, onToggleSearch, backButton }) => {
  const setSidebarVisible = useSetAtom(sidebarVisibleAtom);
  const setSettingsVisible = useSetAtom(settingsVisibleAtom);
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
          <Tooltip content={backButton ? 'Back' : 'Close'}>
            {backButton ? (
              <ArrowLeftIcon
                size={14}
                className="scale-14 cursor-pointer font-color-secondary"
                onClick={onClose}
              />
            ) : (
              <CloseIcon
                size={14}
                className="scale-14 cursor-pointer font-color-secondary"
                onClick={onClose}
              />
            )}
          </Tooltip>
        )}
        <Tooltip content="Chat History">
          <ChatBubbleIcon
            size={14}
            className="scale-14 cursor-pointer font-color-secondary"
            onClick={() => setSidebarVisible(true)}
          />
        </Tooltip>
        <Tooltip content="New Session">
          <PlusIcon
            size={14}
            className="scale-14 cursor-pointer font-color-secondary"
            onClick={onNewSession}
          />
        </Tooltip>
      </div>

      {/* Right section */}
      <div className="leadero-header-right">
        {onToggleSearch && (
          <Tooltip content="Search">
            <SearchIcon
              size={14}
              className="scale-14 cursor-pointer font-color-secondary"
              onClick={onToggleSearch}
            />
          </Tooltip>
        )}
        <Tooltip content={chatMode === 'agent' ? 'Agent Mode' : 'Chat Mode'}>
          <BotIcon
            size={14}
            className="scale-14 cursor-pointer font-color-secondary"
            onClick={onToggleMode}
          />
        </Tooltip>
        <ModelSelectionButton compact />
        <Tooltip content="Settings">
          <SettingsIcon
            size={14}
            className="scale-14 cursor-pointer font-color-secondary"
            onClick={() => setSettingsVisible(true)}
          />
        </Tooltip>
      </div>
    </div>
  );
};

export default Header;
