/**
 * SessionItem — Single session row in sidebar.
 * Supports pinning, hover actions, inline title editing.
 */

import React, { useState, useRef, useEffect } from "react";
import type { ChatSession } from "../../../types/chat";
import { CloseIcon, PinIcon, CheckIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { formatRelativeTime, getString } from "../../utils/locale";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/input";

export interface SessionItemProps {
  session: ChatSession;
  isActive: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onPin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onExport?: (id: string) => void;
  batchMode?: boolean;
  selected?: boolean;
  onBatchSelect?: (id: string) => void;
}

export function SessionItemImpl({
  session,
  isActive,
  onSelect,
  onDelete,
  onRename,
  batchMode,
  selected,
  onBatchSelect,
}: SessionItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(session.title);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  function handleClick() {
    if (isEditing) return;
    if (batchMode && onBatchSelect) {
      onBatchSelect(session.id);
    } else {
      onSelect(session.id);
    }
  }

  function handleDoubleClick(e: React.MouseEvent) {
    e.stopPropagation();
    setIsEditing(true);
    setEditTitle(session.title);
  }

  function handleSave() {
    const trimmed = editTitle.trim();
    if (trimmed && trimmed !== session.title) {
      onRename(session.id, trimmed);
    }
    setIsEditing(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave();
    } else if (e.key === "Escape") {
      setIsEditing(false);
    }
  }

  return (
    <div
      className={`session-item${isActive ? " active" : ""}${session.pinned ? " pinned" : ""}${selected ? " batch-selected" : ""}`}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      onDoubleClick={batchMode ? undefined : handleDoubleClick}
    >
      {batchMode && (
        <span
          className={`batch-checkbox${selected ? " checked" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onBatchSelect?.(session.id);
          }}
        >
          {selected && <CheckIcon size={12} />}
        </span>
      )}

      {session.pinned && (
        <span className="session-pin-icon">
          <PinIcon size={ICON.xs} />
        </span>
      )}

      {isEditing ? (
        <Input
          ref={inputRef}
          className="session-title-input"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleSave}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <span className="session-title">{session.title}</span>
      )}

      <span className="session-meta">
        {formatRelativeTime(session.updatedAt)}
      </span>

      <div className="session-actions">
        <span
          className="session-action-btn delete-btn"
          role="button"
          tabIndex={0}
          aria-label={getString("btn-delete")}
          onClick={(e) => {
            e.stopPropagation();
            // Fire-and-forget the modal promise — onClick handlers should not
            // be async to avoid swallowing unhandled rejections in some AT.
            confirm({
              message: getString("cd-session-delete-confirm"),
              danger: true,
            }).then((ok) => {
              if (ok) onDelete(session.id);
            });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              // Same pattern as onClick — sync handler, async confirm via .then.
              confirm({
                message: getString("cd-session-delete-confirm"),
                danger: true,
              }).then((ok) => {
                if (ok) onDelete(session.id);
              });
            }
          }}
          title={getString("btn-delete")}
        >
          <CloseIcon size={ICON.sm} />
        </span>
      </div>
    </div>
  );
}

/**
 * Memoized SessionItem — skips re-render when props are shallow-equal.
 * Relies on upstream callers keeping callback props referentially stable
 * (see useSessionActions ref-stabilization pattern).
 */
export const SessionItem = React.memo(SessionItemImpl);
