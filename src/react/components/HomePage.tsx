/**
 * HomePage — Landing page when session has no messages.
 * Layout:
 * - Scrollable center: greeting + action cards
 * - Fixed bottom: input
 */

import React from 'react';
import { ChatInput } from './Input/ChatInput';
import { Toolbar } from './Input/Toolbar';
import { GlobeSpinner } from './ui/GlobeSpinner';
import { SearchIcon, NoteIcon, CodeIcon, BoltIcon } from '../utils/icons';
import { ICON } from '../utils/iconSizes';
import { getString } from '../utils/locale';
import { useLeaderoAPI } from '../hooks/useLeaderoAPI';
import type { SendOptions } from '../../types/chat';

interface HomePageProps {
  onSendMessage: (content: string, options?: SendOptions) => void;
  onCancel?: () => void;
  /** Sidebar location context for reader-specific actions */
  location?: 'library' | 'reader';
  /** Whether the globe spinner should animate */
  globeAnimated?: boolean;
  /** When true, show a banner directing the user to Settings to configure a chat model. */
  noChatModel?: boolean;
}

interface ActionCard {
  icon: React.ReactNode;
  label: string;
  prompt: string;
  promptKey?: string;
}

const ACTION_CARDS: { icon: React.ReactNode; labelKey: string; promptKey: string }[] = [
  {
    icon: <SearchIcon size={ICON.base} />,
    labelKey: 'action-summarize',
    promptKey: 'slash-summarize-desc',
  },
  {
    icon: <NoteIcon size={ICON.base} />,
    labelKey: 'action-take-notes',
    promptKey: 'slash-notes-desc',
  },
  {
    icon: <CodeIcon size={ICON.base} />,
    labelKey: 'action-explain',
    promptKey: 'slash-explain-desc',
  },
];

const READER_ACTION_CARDS: { icon: React.ReactNode; labelKey: string; promptKey: string }[] = [
  {
    icon: <SearchIcon size={ICON.base} />,
    labelKey: 'action-summarize-pdf',
    promptKey: 'slash-summarize-pdf-desc',
  },
  {
    icon: <NoteIcon size={ICON.base} />,
    labelKey: 'action-take-notes-pdf',
    promptKey: 'slash-notes-pdf-desc',
  },
  {
    icon: <CodeIcon size={ICON.base} />,
    labelKey: 'action-explain-pdf',
    promptKey: 'slash-explain-pdf-desc',
  },
  {
    icon: <BoltIcon size={ICON.base} />,
    labelKey: 'action-key-arguments',
    promptKey: 'slash-key-arguments-desc',
  },
];

const HomePage: React.FC<HomePageProps> = ({
  onSendMessage,
  onCancel,
  location,
  globeAnimated = true,
  noChatModel = false,
}) => {
  const api = useLeaderoAPI();

  function handleActionClick(prompt: string) {
    onSendMessage(prompt);
  }

  function getPrompt(card: typeof ACTION_CARDS[number]): string {
    if (card.promptKey) return getString(card.promptKey);
    return '';
  }

  function openSettings() {
    try { api?.config?.openPreferences?.(); } catch { /* best-effort */ }
  }

  return (
    <div className="leadero-homepage">
      {/* Scrollable center section */}
      <div className="leadero-homepage-scroll scrollbar">
        {/* No-model banner — shown above the centered content */}
        {noChatModel && (
          <div className="leadero-no-model-banner">
            <div className="leadero-no-model-banner-text">
              {getString('no-model-banner-desc')}
            </div>
            <div
              className="leadero-no-model-banner-btn"
              role="button"
              tabIndex={0}
              onClick={openSettings}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSettings(); } }}
            >
              {getString('no-model-banner-open-settings')}
            </div>
          </div>
        )}

        {/* Top spacer — pushes content to vertical center */}
        <div className="leadero-homepage-spacer" />

        {/* Globe branding */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <GlobeSpinner size={location === 'reader' ? 100 : 180} animated={globeAnimated} />
        </div>

        {/* Tagline */}
        <div className="leadero-tagline">
          <span className="leadero-tagline-text">
            {location === 'reader' ? getString('homepage-tagline-reader') : getString('homepage-tagline')}
          </span>
        </div>

        {/* Action suggestions — horizontal pills */}
        <div className="leadero-action-cards">
          {(location === 'reader' ? READER_ACTION_CARDS : ACTION_CARDS).map((card) => (
            <div
              key={card.labelKey}
              className="leadero-action-card"
              role="button"
              tabIndex={0}
              aria-label={getString(card.labelKey)}
              onClick={() => handleActionClick(getPrompt(card))}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleActionClick(getPrompt(card)); } }}
            >
              {card.icon}
              <span>{getString(card.labelKey)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Fixed bottom: Unified input area */}
      <div className="leadero-input-area">
        <Toolbar onSendMessage={onSendMessage} />
        <ChatInput
          onSend={onSendMessage}
          onCancel={onCancel}
          conversationLength={0}
        />
      </div>
    </div>
  );
};

export default HomePage;
