/**
 * SessionItem — Single session row in sidebar.
 * Supports pinning, hover actions, inline title editing.
 */

import React, { useState, useRef, useEffect } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import type { ChatSession } from "../../../types/chat";
import { CloseIcon, PinIcon, CheckIcon, EditIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { formatRelativeTime, getString } from "../../utils/locale";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/input";
import Button from "@/components/ui/button";
import { Badge } from "@/components/ui/Badge";

/** Session IDs with completions the user hasn't seen yet (UX-M8).
 *  Marked by useSessionManager when execution_end arrives for a non-active
 *  session; cleared when the session is opened (isActive). */
export const unreadSessionIdsAtom = atom<Set<string>>(new Set<string>());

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

  // UX-M8: unread dot — reading the shared atom here re-renders only the rows
  // whose dot state matters; opening the session (isActive) clears it.
  const unreadIds = useAtomValue(unreadSessionIdsAtom);
  const setUnreadIds = useSetAtom(unreadSessionIdsAtom);
  const isUnread = !isActive && unreadIds.has(session.id);
  useEffect(() => {
    if (!isActive) return;
    setUnreadIds((prev) => {
      if (!prev.has(session.id)) return prev;
      const next = new Set(prev);
      next.delete(session.id);
      return next;
    });
  }, [isActive, session.id, setUnreadIds]);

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

  function startEditing(e: React.SyntheticEvent) {
    e.stopPropagation();
    setIsEditing(true);
    setEditTitle(session.title);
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
      role="button"
      tabIndex={0}
      onClick={(e) => {
        // 内层 rename/delete 按钮（含编辑态 Input）动作不同且已自行
        // stopPropagation；再按选择器忽略内层交互控件冒泡的点击，防误触。
        if (
          (e.target as HTMLElement).closest(
            "button,input,[role='menuitem'],a,select,textarea",
          )
        )
          return;
        handleClick();
      }}
      onKeyDown={(e) => {
        // 焦点在内层控件（如重命名/删除按钮）时，Enter/Space 归内层处理
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      onDoubleClick={batchMode ? undefined : handleDoubleClick}
    >
      {batchMode && (
        /* 勾选语义补全（2026-08-25 审计批 C）：视觉是 checkbox，行为也要
           有 checkbox 的角色/状态/键盘路径；span 因外层 role=button 不能嵌
           表单控件。 */
        <span
          className={`batch-checkbox${selected ? " checked" : ""}`}
          role="checkbox"
          aria-checked={selected}
          tabIndex={0}
          aria-label={session.title || session.id}
          onClick={(e) => {
            e.stopPropagation();
            onBatchSelect?.(session.id);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              onBatchSelect?.(session.id);
            }
          }}
        >
          {selected && <CheckIcon size={ICON.sm} />}
        </span>
      )}

      {session.pinned && (
        <span className="session-pin-icon">
          <PinIcon size={ICON.xs} />
        </span>
      )}

      {isUnread && (
        <>
          <span
            className="session-unread-dot"
            title={getString("ux3-chat-unread-messages")}
            aria-label={getString("ux3-chat-unread-messages")}
            role="status"
            style={{
              width: 7,
              height: 7,
              borderRadius: 9999,
              backgroundColor: "var(--data-blue)",
              flexShrink: 0,
            }}
          />
          <Badge tone="info" size="sm" className="session-unread-badge">
            {getString("ux3-chat-unread-badge")}
          </Badge>
        </>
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
        {/* UX-M7: hover rename entry — double-click stays as a shortcut */}
        <Button
          variant="ghost"
          size="icon"
          className="session-action-btn rename-btn"
          ariaLabel={getString("chat-sidebar-action-rename")}
          tooltip={getString("chat-sidebar-action-rename")}
          onClick={(e) => {
            e.stopPropagation();
            startEditing(e);
          }}
        >
          <EditIcon size={ICON.sm} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="session-action-btn delete-btn"
          ariaLabel={getString("btn-delete")}
          tooltip={getString("btn-delete")}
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
        >
          <CloseIcon size={ICON.sm} />
        </Button>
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
