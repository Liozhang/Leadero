/**
 * HomePage — Landing page when session has no messages.
 * Layout:
 * - Scrollable center: greeting + action cards
 * - Fixed bottom: input
 */

import React from 'react';
import { ChatInput } from './Input/ChatInput';
import { GlobeSpinner } from './ui/GlobeSpinner';
import { SearchIcon, NoteIcon, CodeIcon, BoltIcon } from '../utils/icons';
import type { SendOptions } from '../../types/chat';

interface HomePageProps {
  onSendMessage: (content: string, options?: SendOptions) => void;
  onCancel?: () => void;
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
}) => {
  function handleActionClick(prompt: string) {
    onSendMessage(prompt);
  }

  return (
    <div className="leadero-homepage">
      {/* Scrollable center section */}
      <div className="leadero-homepage-scroll scrollbar">
        {/* Top spacer — pushes content to vertical center */}
        <div className="leadero-homepage-spacer" />

        {/* Globe branding */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <GlobeSpinner size={180} />
        </div>

        {/* Action suggestions — horizontal pills */}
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

      {/* Fixed bottom: Input */}
      <ChatInput
        onSend={onSendMessage}
        onCancel={onCancel}
      />
    </div>
  );
};

export default HomePage;
