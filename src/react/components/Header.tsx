/**
 * Header — Top bar with icon+text buttons.
 * Uses Button component (variant="ghost") for consistent styling.
 *
 * Left: close (window only), chat history, new session.
 * Right: search, export, settings.
 */

import React, { useCallback, useEffect } from "react";
import {
  CloseIcon,
  ClockIcon,
  PlusIcon,
  SearchIcon,
  ArrowLeftIcon,
  FileDownIcon,
  SettingsIcon,
} from "../utils/icons";
import { ICON } from "../utils/iconSizes";
import { getString } from "../utils/locale";
import { messagesAtom, activeSessionIdAtom, addToastAtom } from "../atoms/chat";
import Button from "./ui/Button";
import { exportToMarkdown, downloadMarkdown } from "../utils/exportChat";
import { useLeaderoAPI } from "../hooks/useLeaderoAPI";
import { ModelQuickSwitch } from "./Input/ModelQuickSwitch";
import { useAtomValue, useSetAtom } from "jotai";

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

const Header: React.FC<HeaderProps> = ({
  onClose,
  onNewSession,
  onToggleSearch,
  onToggleHistory,
  backButton,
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
    } catch {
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
    <div className="leadero-header">
      {/* Left section */}
      <div className="leadero-header-left">
        {onClose && (
          <Button
            variant="ghost"
            className="header-btn"
            icon={
              backButton ? (
                <ArrowLeftIcon size={ICON.lg} />
              ) : (
                <CloseIcon size={ICON.lg} />
              )
            }
            ariaLabel={
              backButton ? getString("btn-back") : getString("btn-close")
            }
            title={backButton ? getString("btn-back") : getString("btn-close")}
            onClick={onClose}
          />
        )}
        {!backButton && (
          <Button
            variant="ghost"
            className="header-btn"
            icon={<ClockIcon size={ICON.lg} />}
            title={getString("header-chat-history")}
            ariaLabel={getString("header-chat-history")}
            onClick={onToggleHistory}
          >
            <span className="header-btn-label">
              {getString("header-history")}
            </span>
          </Button>
        )}
        <Button
          variant="ghost"
          className="header-btn"
          icon={<PlusIcon size={ICON.lg} />}
          title={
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
          <span className="header-btn-label">{getString("header-new")}</span>
        </Button>
      </div>

      {/* Right section */}
      <div className="leadero-header-right">
        {onToggleSearch && (
          <Button
            variant="ghost"
            className="header-btn"
            icon={<SearchIcon size={ICON.lg} />}
            title={getString("common-search")}
            ariaLabel={getString("common-search")}
            onClick={onToggleSearch}
          />
        )}
        {messages.length > 0 && (
          <Button
            variant="ghost"
            className="header-btn"
            icon={<FileDownIcon size={ICON.lg} />}
            title={getString("header-export-chat")}
            ariaLabel={getString("header-export-chat")}
            onClick={handleExport}
          />
        )}
        {/* Model quick switch — mirrors the one in the input toolbar so users
            can switch models from the header without scrolling to the input. */}
        <ModelQuickSwitch />
        <Button
          variant="ghost"
          className="header-btn"
          icon={<SettingsIcon size={ICON.lg} />}
          title={getString("header-settings")}
          ariaLabel={getString("header-settings")}
          onClick={() => {
            try {
              api?.config?.openPreferences?.();
            } catch {
              /* best-effort */
            }
          }}
        />
      </div>
    </div>
  );
};

export default Header;
