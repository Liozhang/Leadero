/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * - i18n-aware fuzzy search (matches label + description)
 * - Keyboard navigation (up/down/enter/esc) via window capture listener
 *
 * 不使用 Base UI Menu：焦点始终留在 textarea（无 Trigger 焦点接力），
 * 且 Menu.Popup 在 v1.7.0 硬依赖 Menu.Positioner context，脱离
 * Positioner 渲染即抛错；手动 caret 定位 + 捕获键盘与该交互模型不匹配。
 */

import React, { useState, useEffect, useRef, useMemo } from "react";
import { getString } from "../../utils/locale";
import { Icon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getMenuCommands, type SlashCommandDef } from "./slashCommands";

interface SlashMenuProps {
  isOpen: boolean;
  position: { bottom: number; left: number };
  query: string;
  onSelect: (command: string) => void;
  onDismiss: () => void;
}

/** Resolve a command def into a renderable menu item (labels localized). */
function toMenuItem(def: SlashCommandDef) {
  return {
    label: getString(def.labelKey),
    description: getString(def.descKey),
    command: def.command,
    icon: def.icon,
  };
}

function getCommands() {
  return getMenuCommands().map(toMenuItem);
}

/** i18n-aware fuzzy match: searches label, description, and command */
function commandMatches(
  cmd: ReturnType<typeof getCommands>[number],
  q: string,
): boolean {
  const ql = q.toLowerCase();
  return (
    cmd.label.toLowerCase().includes(ql) ||
    (cmd.description?.toLowerCase().includes(ql) ?? false) ||
    cmd.command.toLowerCase().includes(ql)
  );
}

export const SlashMenu: React.FC<SlashMenuProps> = ({
  isOpen,
  position,
  query,
  onSelect,
  onDismiss,
}) => {
  const [focusedIndex, setFocusedIndex] = useState(0);
  const focusedRef = useRef(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const flatItemsRef = useRef<ReturnType<typeof getCommands>>([]);
  const onSelectRef = useRef(onSelect);
  const onDismissRef = useRef(onDismiss);
  onSelectRef.current = onSelect;
  onDismissRef.current = onDismiss;

  const flatItems = useMemo(() => {
    const all = getCommands();
    return query ? all.filter((cmd) => commandMatches(cmd, query)) : all;
  }, [query]);

  flatItemsRef.current = flatItems;

  useEffect(() => {
    focusedRef.current = 0;
    setFocusedIndex(0);
  }, [query]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!isOpen) return;
      const items = flatItemsRef.current;
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          e.stopPropagation();
          focusedRef.current = Math.min(
            focusedRef.current + 1,
            items.length - 1,
          );
          setFocusedIndex(focusedRef.current);
          break;
        case "ArrowUp":
          e.preventDefault();
          e.stopPropagation();
          focusedRef.current = Math.max(focusedRef.current - 1, 0);
          setFocusedIndex(focusedRef.current);
          break;
        case "Enter":
          e.preventDefault();
          e.stopPropagation();
          if (items[focusedRef.current]) {
            onSelectRef.current(items[focusedRef.current].command);
          }
          break;
        case "Escape":
          e.preventDefault();
          e.stopPropagation();
          onDismissRef.current();
          break;
      }
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen]);

  useEffect(() => {
    // ="true" 限定：非焦点项渲染 data-focused="false"，裸选择器恒命中第 0 项
    const el = menuRef.current?.querySelector('[data-focused="true"]');
    el?.scrollIntoView({ block: "nearest" });
  }, [focusedIndex]);

  if (!isOpen || flatItems.length === 0) return null;

  return (
    <div
      className="slash-menu"
      ref={menuRef}
      style={{ bottom: position.bottom, left: position.left }}
    >
      {flatItems.map((cmd, i) => (
        <div
          key={cmd.command}
          className={`slash-menu-item${i === focusedIndex ? " focused" : ""}`}
          data-focused={i === focusedIndex}
          onClick={() => onSelect(cmd.command)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
          onMouseEnter={() => {
            focusedRef.current = i;
            setFocusedIndex(i);
          }}
        >
          <span className="slash-menu-item-icon">
            <Icon name={cmd.icon ?? "message"} size={ICON.base} />
          </span>
          <span className="slash-menu-item-label">{cmd.label}</span>
          {cmd.description && (
            <span className="slash-menu-item-desc">{cmd.description}</span>
          )}
        </div>
      ))}
    </div>
  );
};
