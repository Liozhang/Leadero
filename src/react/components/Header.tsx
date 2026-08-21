/**
 * Header — Top bar with icon+text buttons.
 * Uses Button component (variant="ghost") for consistent styling.
 *
 * Left: chat history, new session.
 * Right: search, export, settings.
 */

import React, { useCallback, useEffect } from "react";
import {
  ClockIcon,
  PlusIcon,
  SearchIcon,
  FileDownIcon,
  SettingsIcon,
} from "../utils/icons";
import { ICON } from "../utils/iconSizes";
import { getString } from "../utils/locale";
import { messagesAtom, activeSessionIdAtom, addToastAtom } from "../atoms/chat";
import Button from "@/components/ui/button";
import { exportToMarkdown, downloadMarkdown } from "../utils/exportChat";
import { useLeaderoAPI } from "../hooks/useLeaderoAPI";
import { useAtomValue, useSetAtom } from "jotai";

interface HeaderProps {
  onNewSession?: () => void;
  onToggleSearch?: () => void;
  onToggleHistory?: () => void;
  /** Whether a new session is currently being created */
  creating?: boolean;
}

const Header: React.FC<HeaderProps> = ({
  onNewSession,
  onToggleSearch,
  onToggleHistory,
  creating,
}) => {
  const messages = useAtomValue(messagesAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const addToast = useSetAtom(addToastAtom);
  const api = useLeaderoAPI();

  const handleExport = useCallback(() => {
    try {
      if (messages.length === 0) return;
      const date = new Date().toISOString().slice(0, 10);
      const filename = getString("export-filename", { date });
      const title =
        getString("chat-session-title-prefix") + " " + sessionId.slice(0, 8);
      const md = exportToMarkdown({ messages, sessionTitle: title });
      downloadMarkdown(md, filename.replace(/"/g, ""));
      addToast({
        message: getString("export-success"),
        severity: "success",
        duration: 3000,
      });
    } catch (e) {
      Zotero.debug("[Leadero] src\react\components\Header: " + e);
      addToast({
        message: getString("export-error"),
        severity: "error",
        duration: 4000,
      });
    }
  }, [messages, sessionId, addToast]);
  // Cmd/Ctrl+N: new session (disabled while creating)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "n") {
        e.preventDefault();
        if (!creating) onNewSession?.();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onNewSession, creating]);

  return (
    <div className="flex flex-row items-center py-[var(--space-2)] px-[var(--space-3)] shrink-0 bg-transparent">
      {/* Left section */}
      <div className="flex-1 min-w-0 flex flex-wrap column-gap-[var(--space-4)] row-gap-[var(--space-3)] items-center max-sm:column-gap-[var(--space-1)]">
        <Button
          variant="ghost"
          className="py-[var(--space-1)] px-[var(--space-2)]"
          icon={<ClockIcon size={ICON.lg} />}
          tooltip={getString("header-chat-history")}
          ariaLabel={getString("header-chat-history")}
          onClick={onToggleHistory}
          data-dismiss-ignore=""
        >
          <span className="whitespace-nowrap overflow-hidden text-ellipsis max-w-full max-sm:hidden">
            {getString("header-history")}
          </span>
        </Button>
        <Button
          variant="ghost"
          className="py-[var(--space-1)] px-[var(--space-2)]"
          icon={<PlusIcon size={ICON.lg} />}
          tooltip={
            creating
              ? getString("progress-creating")
              : getString("header-new-session")
          }
          ariaLabel={
            creating
              ? getString("progress-creating")
              : getString("header-new-session")
          }
          onClick={() => onNewSession?.()}
          disabled={creating}
          loading={creating}
          loadingText={getString("progress-creating")}
        >
          <span className="whitespace-nowrap overflow-hidden text-ellipsis max-w-full max-sm:hidden">
            {getString("header-new")}
          </span>
        </Button>
      </div>

      {/* Right section */}
      <div className="flex flex-wrap justify-end column-gap-[var(--space-4)] row-gap-[var(--space-3)] items-center max-sm:column-gap-[var(--space-1)]">
        {onToggleSearch && (
          <Button
            variant="ghost"
            className="py-[var(--space-1)] px-[var(--space-2)]"
            icon={<SearchIcon size={ICON.lg} />}
            tooltip={getString("common-search")}
            ariaLabel={getString("common-search")}
            onClick={onToggleSearch}
          />
        )}
        {messages.length > 0 && (
          <Button
            variant="ghost"
            className="py-[var(--space-1)] px-[var(--space-2)]"
            icon={<FileDownIcon size={ICON.lg} />}
            tooltip={getString("header-export-chat")}
            ariaLabel={getString("header-export-chat")}
            onClick={handleExport}
          />
        )}
        {/* Model quick switch lives only in the input toolbar — removed from
            header to avoid a duplicate, state-divergent switcher on screen. */}
        <Button
          variant="ghost"
          className="py-[var(--space-1)] px-[var(--space-2)]"
          icon={<SettingsIcon size={ICON.lg} />}
          tooltip={getString("header-settings")}
          ariaLabel={getString("header-settings")}
          onClick={() => {
            try {
              api?.config?.openPreferences?.();
            } catch (e) {
              Zotero.debug("[Leadero] src\react\components\Header: " + e);
              /* best-effort */
            }
          }}
        />
      </div>
    </div>
  );
};

export default Header;
