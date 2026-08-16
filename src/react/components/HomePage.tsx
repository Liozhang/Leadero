/**
 * HomePage — Landing page when session has no messages.
 * Layout:
 * - Scrollable center: greeting + action cards
 * - Fixed bottom: input
 */

import React, { useState } from "react";
import { ChatInput } from "./Input/ChatInput";
import { Toolbar } from "./Input/Toolbar";
import { GlobeSpinner } from "@/components/ui/GlobeSpinner";
import { SearchIcon, NoteIcon, CodeIcon, BoltIcon } from "../utils/icons";
import { ICON } from "../utils/iconSizes";
import { getString } from "../utils/locale";
import { getBridge, runningInIframe } from "../utils/bridge";
import { getStore } from "../store";
import { addToastAtom } from "../atoms/chat";
import { readerItemAtom } from "../atoms/reader";
import type { SendOptions } from "../../types/chat";

interface HomePageProps {
  onSendMessage: (content: string, options?: SendOptions) => void;
  onCancel?: () => void;
  /** Sidebar location context for reader-specific actions */
  location?: "library" | "reader";
  /** Whether the globe spinner should animate */
  globeAnimated?: boolean;
}

/** Where a card's target context comes from — checked before sending so the
 *  prompt doesn't silently miss its referent (UX-M9). */
type SelectionGuard = "zotero-selection" | "reader-item";

/** Available actions for the home page */

const ACTION_CARDS: {
  icon: React.ReactNode;
  labelKey: string;
  promptKey: string;
  guard: SelectionGuard;
}[] = [
  {
    icon: <SearchIcon size={ICON.base} />,
    labelKey: "action-summarize",
    promptKey: "slash-summarize-desc",
    guard: "zotero-selection",
  },
  {
    icon: <NoteIcon size={ICON.base} />,
    labelKey: "action-take-notes",
    promptKey: "slash-notes-desc",
    guard: "zotero-selection",
  },
  {
    icon: <CodeIcon size={ICON.base} />,
    labelKey: "action-explain",
    promptKey: "slash-explain-desc",
    guard: "zotero-selection",
  },
];

const READER_ACTION_CARDS: {
  icon: React.ReactNode;
  labelKey: string;
  promptKey: string;
  guard: SelectionGuard;
}[] = [
  {
    icon: <SearchIcon size={ICON.base} />,
    labelKey: "action-summarize-pdf",
    promptKey: "slash-summarize-pdf-desc",
    guard: "reader-item",
  },
  {
    icon: <NoteIcon size={ICON.base} />,
    labelKey: "action-take-notes-pdf",
    promptKey: "slash-notes-pdf-desc",
    guard: "reader-item",
  },
  {
    icon: <CodeIcon size={ICON.base} />,
    labelKey: "action-explain-pdf",
    promptKey: "slash-explain-pdf-desc",
    guard: "reader-item",
  },
  {
    icon: <BoltIcon size={ICON.base} />,
    labelKey: "action-key-arguments",
    promptKey: "slash-key-arguments-desc",
    guard: "reader-item",
  },
];

/**
 * UX-M9: suggestion cards used to fire their description text with no
 * guarantee the referenced context exists. Guard before sending:
 * - library cards act on the current Zotero selection (queried live from the
 *   host — mirrors useInputAttachments' drop handler);
 * - reader cards act on the current PDF (readerItemAtom).
 * When the context is missing, warn instead of sending a prompt whose
 * referent doesn't exist.
 */
async function hasSelectionContext(guard: SelectionGuard): Promise<boolean> {
  if (guard === "reader-item") {
    return getStore().get(readerItemAtom) != null;
  }
  try {
    if (runningInIframe()) {
      const bridge = getBridge();
      if (!bridge) return false;
      const res = await bridge.request("zotero.getSelectedItems");
      return Array.isArray(res?.data) && res.data.length > 0;
    }
    const api = (window as any).leaderoAPI;
    const items = api?.zotero?.getSelectedItems?.();
    return Array.isArray(items) && items.length > 0;
  } catch {
    return false;
  }
}

const HomePage: React.FC<HomePageProps> = ({
  onSendMessage,
  onCancel,
  location,
  globeAnimated = true,
}) => {
  const [openSlash, setOpenSlash] = useState(false);

  async function handleActionClick(card: {
    promptKey: string;
    guard: SelectionGuard;
  }) {
    const hasContext = await hasSelectionContext(card.guard);
    if (!hasContext) {
      getStore().set(addToastAtom, {
        message: getString("common-no-selection"),
        severity: "warning",
      });
      return;
    }
    onSendMessage(getString(card.promptKey));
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
                onClick={() => handleActionClick(card)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleActionClick(card);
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
          <span>{getString("homepage-command-panel")}</span>
          <kbd>/</kbd>
        </div>

        {/* UX-M39: 侧栏（library/reader）不渲染 AgentRail，角色切换入口只在输入框
            工具栏的下拉里，可发现性差 —— 加一行提示指向该入口。独立窗口有
            AgentRail（location 为 undefined），不显示。 */}
        {location && (
          <div
            className="leadero-tagline"
            style={{ padding: "var(--space-1) 0 0" }}
          >
            <span
              style={{
                fontSize: "var(--text-xs)",
                color: "var(--fill-tertiary)",
              }}
            >
              {getString("ux3-misc-sidebar-agents-hint")}
            </span>
          </div>
        )}
      </div>

      {/* Fixed bottom: Unified input area */}
      <div className="leadero-input-area">
        <div className="leadero-toolbar-row">
          <Toolbar onSendMessage={onSendMessage} />
        </div>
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
