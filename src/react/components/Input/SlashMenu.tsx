/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * - i18n-aware fuzzy search (matches label + description)
 * - Keyboard navigation (up/down/enter/esc) via Base UI Menu
 * - Positioning: absolute relative to .chat-input-body (no Portal, no Trigger)
 */

import React, { useMemo } from "react";
import { getString } from "../../utils/locale";
import { Icon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getMenuCommands, type SlashCommandDef } from "./slashCommands";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";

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
  const flatItems = useMemo(() => {
    const all = getCommands();
    return query ? all.filter((cmd) => commandMatches(cmd, query)) : all;
  }, [query]);

  if (!isOpen || flatItems.length === 0) return null;

  return (
    <MenuPrimitive.Root
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <MenuPrimitive.Popup
        style={{
          position: "absolute",
          top: "auto",
          right: "auto",
          bottom: position.bottom,
          left: position.left,
        }}
        className="slash-menu"
      >
        {flatItems.map((cmd) => (
          <MenuPrimitive.Item
            key={cmd.command}
            className="slash-menu-item"
            onClick={() => onSelect(cmd.command)}
          >
            <span className="slash-menu-item-icon">
              <Icon name={cmd.icon ?? "message"} size={ICON.base} />
            </span>
            <span className="slash-menu-item-label">{cmd.label}</span>
            {cmd.description && (
              <span className="slash-menu-item-desc">{cmd.description}</span>
            )}
          </MenuPrimitive.Item>
        ))}
      </MenuPrimitive.Popup>
    </MenuPrimitive.Root>
  );
};
