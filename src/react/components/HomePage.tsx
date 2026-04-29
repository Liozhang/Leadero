/**
 * HomePage — Landing page when session has no messages.
 * Matches beaver-zotero's HomePage pattern:
 * - Scrollable top: greeting + input + action cards
 * - Fixed bottom: recent chats
 */

import React from 'react';
import { ChatInput } from './Input/ChatInput';
import RecentChats from './RecentChats';
import { SearchIcon, NoteIcon, CodeIcon, BoltIcon } from '../utils/icons';
import type { SendOptions } from '../../types/chat';

interface HomePageProps {
  onSendMessage: (content: string, options?: SendOptions) => void;
  onCancel?: () => void;
  onSelectSession?: (sessionId: string) => void;
}

interface ActionCard {
  icon: React.ReactNode;
  label: string;
  prompt: string;
}

const ACTION_CARDS: ActionCard[] = [
  {
    icon: <SearchIcon size={14} />,
    label: 'Summarize',
    prompt: 'Summarize the selected items',
  },
  {
    icon: <NoteIcon size={14} />,
    label: 'Take Notes',
    prompt: 'Take reading notes for the selected paper',
  },
  {
    icon: <CodeIcon size={14} />,
    label: 'Explain',
    prompt: 'Explain the key concepts in this paper',
  },
  {
    icon: <BoltIcon size={14} />,
    label: 'Find Related',
    prompt: 'Find related literature for this topic',
  },
];

const HomePage: React.FC<HomePageProps> = ({
  onSendMessage,
  onCancel,
  onSelectSession,
}) => {
  function handleActionClick(prompt: string) {
    onSendMessage(prompt);
  }

  return (
    <div className="leadero-homepage">
      {/* Scrollable top section */}
      <div className="leadero-homepage-scroll scrollbar">
        {/* Top spacer — pushes content to vertical center */}
        <div className="leadero-homepage-spacer" />

        {/* Greeting */}
        <div className="leadero-greeting">How can I help you?</div>

        {/* Input area */}
        <ChatInput
          onSend={onSendMessage}
          onCancel={onCancel}
        />

        {/* Action suggestions — horizontal pills matching beaver's ActionSuggestions */}
        <div className="leadero-action-cards">
          {ACTION_CARDS.map((card) => (
            <div
              key={card.label}
              className="leadero-action-card"
              onClick={() => handleActionClick(card.prompt)}
            >
              {card.icon}
              <span>{card.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Fixed bottom: Recent Chats */}
      <div className="leadero-homepage-footer">
        <RecentChats onSelectSession={onSelectSession} />
      </div>
    </div>
  );
};

export default HomePage;
