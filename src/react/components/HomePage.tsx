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
import Button from "@/components/ui/button";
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
  } catch (e) {
    Zotero.debug("[Leadero] src\react\components\HomePage: " + e);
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
    <div className="flex flex-col flex-1 min-h-0 bg-transparent">
      {/* Scrollable center section */}
      <div className="flex flex-col flex-1 overflow-y-auto py-[var(--space-4)] px-[var(--space-3)] gap-[var(--space-3)] scrollbar">
        {/* Top spacer — pushes content to vertical center */}
        <div className="flex-1 min-h-0" />

        {/* Globe branding */}
        <div className="leadero-globe-wrapper">
          <GlobeSpinner
            size={location === "reader" ? 100 : 180}
            animated={globeAnimated}
          />
        </div>

        {/* Tagline */}
        <div className="text-center pt-[var(--space-1)] pb-[var(--space-3)]">
          <span className="text-[length:var(--text-base)] font-medium text-[color:var(--fill-secondary)] tracking-[var(--tracking-wide)]">
            {location === "reader"
              ? getString("homepage-tagline-reader")
              : getString("homepage-tagline")}
          </span>
        </div>

        {/* Action suggestions — horizontal pills */}
        {/* Reader 模式 4 个 pill 在 ≤480px 改 2 列 grid（原 .is-reader 媒体查询） */}
        <div
          className={`flex flex-wrap gap-[var(--space-2)] justify-center max-w-[30rem] mx-auto${location === "reader" ? " max-[480px]:grid max-[480px]:grid-cols-[repeat(2,1fr)]" : ""}`}
        >
          {(location === "reader" ? READER_ACTION_CARDS : ACTION_CARDS).map(
            (card) => (
              <Button
                key={card.labelKey}
                variant="ghost"
                className="flex items-center gap-[var(--space-1-5)] py-[var(--space-1-5)] px-[var(--space-3)] bg-[var(--fill-senary)] rounded-[var(--radius-md)] cursor-pointer text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] transition-[background-color,color] duration-[0.12s] hover:bg-[var(--fill-quinary)] hover:text-[color:var(--fill-primary)] active:bg-[var(--fill-quarternary)]"
                onClick={() => handleActionClick(card)}
              >
                {card.icon}
                <span>{getString(card.labelKey)}</span>
              </Button>
            ),
          )}
        </div>

        {/* 分隔线：原相邻兄弟 ::before 转实体元素（hairline 居中 2rem） */}
        <div className="relative mt-[var(--space-1)] pt-[var(--space-3)] mx-auto">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[2rem] h-px bg-[var(--fill-quinary)]" />
          {/* Command palette trigger — exposes all slash commands */}
          <Button
            variant="ghost"
            className="flex items-center justify-center gap-[var(--space-1-5)] py-[var(--space-2)] px-[var(--space-3)] rounded-[var(--radius-md)] border border-dashed border-[var(--fill-quinary)] text-[color:var(--fill-tertiary)] text-[length:var(--text-xs)] cursor-pointer transition-[background-color,color,border-color] duration-[0.12s] mx-auto hover:bg-[var(--fill-quinary)] hover:text-[color:var(--fill-secondary)] hover:border-[var(--fill-quarternary)] active:bg-[var(--fill-quarternary)] [&_kbd]:font-sans [&_kbd]:text-[length:var(--text-2xs)] [&_kbd]:py-px [&_kbd]:px-[var(--space-1-5)] [&_kbd]:rounded-[var(--radius-sm)] [&_kbd]:bg-[var(--fill-quinary)] [&_kbd]:border [&_kbd]:border-[var(--fill-quarternary)] [&_kbd]:text-[color:var(--fill-secondary)] [&_kbd]:leading-[1.4]"
            onClick={() => setOpenSlash(true)}
          >
            <SearchIcon size={ICON.sm} />
            <span>{getString("homepage-command-panel")}</span>
            <kbd>/</kbd>
          </Button>
        </div>

        {/* UX-M39: 侧栏（library/reader）不渲染 AgentRail，角色切换入口只在输入框
            工具栏的下拉里，可发现性差 —— 加一行提示指向该入口。独立窗口有
            AgentRail（location 为 undefined），不显示。 */}
        {location && (
          <div
            className="text-center pt-[var(--space-1)] pb-[var(--space-3)]"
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
