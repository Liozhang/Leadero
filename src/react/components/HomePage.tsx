/**
 * HomePage — Landing page when session has no messages.
 * Layout:
 * - Scrollable center: greeting + action cards
 * - Fixed bottom: input
 */

import React, { useState } from "react";
import { ChatInput } from "./Input/ChatInput";
import { Toolbar } from "./Input/Toolbar";
import { GlobeSpinner } from "./ui/GlobeSpinner";
import { SearchIcon, NoteIcon, CodeIcon, BoltIcon } from "../utils/icons";
import { ICON } from "../utils/iconSizes";
import { getString } from "../utils/locale";
import type { SendOptions } from "../../types/chat";

interface HomePageProps {
  onSendMessage: (content: string, options?: SendOptions) => void;
  onCancel?: () => void;
  /** Sidebar location context for reader-specific actions */
  location?: "library" | "reader";
  /** Whether the globe spinner should animate */
  globeAnimated?: boolean;
}

/** Available actions for the home page */

const ACTION_CARDS: {
  icon: React.ReactNode;
  labelKey: string;
  promptKey: string;
}[] = [
  {
    icon: <SearchIcon size={ICON.base} />,
    labelKey: "action-summarize",
    promptKey: "slash-summarize-desc",
  },
  {
    icon: <NoteIcon size={ICON.base} />,
    labelKey: "action-take-notes",
    promptKey: "slash-notes-desc",
  },
  {
    icon: <CodeIcon size={ICON.base} />,
    labelKey: "action-explain",
    promptKey: "slash-explain-desc",
  },
];

const READER_ACTION_CARDS: {
  icon: React.ReactNode;
  labelKey: string;
  promptKey: string;
}[] = [
  {
    icon: <SearchIcon size={ICON.base} />,
    labelKey: "action-summarize-pdf",
    promptKey: "slash-summarize-pdf-desc",
  },
  {
    icon: <NoteIcon size={ICON.base} />,
    labelKey: "action-take-notes-pdf",
    promptKey: "slash-notes-pdf-desc",
  },
  {
    icon: <CodeIcon size={ICON.base} />,
    labelKey: "action-explain-pdf",
    promptKey: "slash-explain-pdf-desc",
  },
  {
    icon: <BoltIcon size={ICON.base} />,
    labelKey: "action-key-arguments",
    promptKey: "slash-key-arguments-desc",
  },
];

const HomePage: React.FC<HomePageProps> = ({
  onSendMessage,
  onCancel,
  location,
  globeAnimated = true,
}) => {
  const [openSlash, setOpenSlash] = useState(false);

  function handleActionClick(prompt: string) {
    onSendMessage(prompt);
  }

  function getPrompt(card: (typeof ACTION_CARDS)[number]): string {
    if (card.promptKey) return getString(card.promptKey);
    return "";
  }

  return (
    <div className="leadero-homepage">
      {/* Scrollable center section */}
      <div className="leadero-homepage-scroll scrollbar">
        {/* Top spacer — pushes content to vertical center */}
        <div className="leadero-homepage-spacer" />

        {/* Globe branding */}
        <div className="leadero-globe-wrapper">
          <GlobeSpinner
            size={location === "reader" ? 100 : 180}
            animated={globeAnimated}
          />
        </div>

        {/* Tagline */}
        <div className="leadero-tagline">
          <span className="leadero-tagline-text">
            {location === "reader"
              ? getString("homepage-tagline-reader")
              : getString("homepage-tagline")}
          </span>
        </div>

        {/* Action suggestions — horizontal pills */}
        <div
          className={`leadero-action-cards${location === "reader" ? " is-reader" : ""}`}
        >
          {(location === "reader" ? READER_ACTION_CARDS : ACTION_CARDS).map(
            (card) => (
              <div
                key={card.labelKey}
                className="leadero-action-card"
                role="button"
                tabIndex={0}
                aria-label={getString(card.labelKey)}
                onClick={() => handleActionClick(getPrompt(card))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleActionClick(getPrompt(card));
                  }
                }}
              >
                {card.icon}
                <span>{getString(card.labelKey)}</span>
              </div>
            ),
          )}
        </div>

        {/* Command palette trigger — exposes all slash commands */}
        <div
          className="leadero-homepage-commands"
          role="button"
          tabIndex={0}
          onClick={() => setOpenSlash(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setOpenSlash(true);
            }
          }}
        >
          <SearchIcon size={ICON.sm} />
          <span>
            {getString("homepage-command-panel") || "View all commands"}
          </span>
          <kbd>/</kbd>
        </div>
      </div>

      {/* Fixed bottom: Unified input area */}
      <div className="leadero-input-area">
        <Toolbar onSendMessage={onSendMessage} />
        <ChatInput
          onSend={onSendMessage}
          onCancel={onCancel ?? (() => {})}
          conversationLength={0}
          openSlashMenu={openSlash}
          onSlashMenuOpened={() => setOpenSlash(false)}
        />
      </div>
    </div>
  );
};

export default HomePage;
