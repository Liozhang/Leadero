/**
 * Tab / TabBar — Shared tab molecule + container with WAI-ARIA keyboard nav.
 *
 * TabBar manages a tablist with roving tabindex + arrow/Home/End navigation
 * (extracted from HubTopTabs to serve all sub-tabs uniformly).
 *
 * Variants (visual weight, descending):
 *   - solid:   active tab = brand-red solid fill + white text (top-level functab)
 *   - pill:    active tab = brand-bg rounded fill (layer chips, segment controls)
 *   - underline (default): active tab = brand bottom-border (sub-tabs)
 *
 * WAI-ARIA compliance:
 *   - Each tab gets id=`${tablistId}-${tab.id}` (auto-generated from tablistId prop).
 *   - If tab.controlsId is set, aria-controls links tab→tabpanel.
 *   - Arrow keys move focus + selection (automatic activation). After onChange,
 *     the newly active tab is programmatically focused (true roving tabindex).
 *
 * Usage:
 *   <TabBar variant="underline" activeId={tab} onChange={setTab}
 *     tablistId="research-tabs"
 *     tabs={[{ id: 'a', label: 'Alpha', controlsId: 'panel-a' }, ...]} />
 *
 * @module react/components/ui/Tab
 */

import React, { useCallback, useEffect, useRef, useState } from "react";

export type TabVariant = "solid" | "underline" | "pill";

export interface TabConfig {
  id: string;
  /** Label text (ReactNode allows icons). */
  label: React.ReactNode;
  /** Optional leading icon component. */
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  disabled?: boolean;
  /** Optional id of the tabpanel this tab controls (for aria-controls). */
  controlsId?: string;
}

interface TabBarProps {
  /** Visual weight variant. underline=sub-tab, solid=top, pill=segment. */
  variant?: TabVariant;
  /** Currently active tab id. */
  activeId: string;
  /** Tab configs in display order. */
  tabs: TabConfig[];
  /** Called when user selects a tab (click or keyboard nav in automatic mode). */
  onChange: (id: string) => void;
  /**
   * Activation mode (WAI-ARIA tabs pattern):
   *   - 'automatic' (default): arrow keys move focus AND immediately activate the tab.
   *   - 'manual': arrow keys move focus only; Enter/Space activates (calls onChange).
   */
  activationMode?: "automatic" | "manual";
  /** Optional aria-label for the tablist. */
  ariaLabel?: string;
  /** Base id for generating tab element ids (`${tablistId}-${tab.id}`). Required for aria-controls. */
  tablistId?: string;
  /** Extra className for the tablist container. */
  className?: string;
  /** Optional content rendered after all tabs (e.g. stats, badges). */
  trailing?: React.ReactNode;
}

/**
 * TabBar — renders a role=tablist with full keyboard navigation.
 * ArrowLeft/Right cycle, Home/End jump to first/last. Roving tabindex
 * (only active tab has tabIndex=0, others -1). Focus follows selection.
 */
export function TabBar({
  variant = "underline",
  activeId,
  tabs,
  onChange,
  activationMode = "automatic",
  ariaLabel,
  tablistId,
  className = "",
  trailing,
}: TabBarProps): React.ReactElement {
  // Dev guard: activeId must correspond to an existing tab.
  if (
    process.env.NODE_ENV !== "production" &&
    !tabs.some((t) => t.id === activeId)
  ) {
    console.warn(`[TabBar] activeId "${activeId}" does not match any tab id.`);
  }
  const tablistRef = useRef<HTMLDivElement>(null);
  // In manual mode, track the focused tab id separately from the active tab.
  const [focusedId, setFocusedId] = useState<string | null>(null);

  // After activeId changes (via keyboard or click), focus the newly active tab
  // to complete the roving tabindex pattern (focus must follow selection).
  // In manual mode, focus follows the focusedId (arrow keys move focus only).
  useEffect(() => {
    if (!tablistRef.current) return;
    const targetId =
      activationMode === "manual" ? (focusedId ?? activeId) : activeId;
    const activeBtn = tablistRef.current.querySelector<HTMLButtonElement>(
      `[data-tab-id="${targetId}"]`,
    );
    activeBtn?.focus();
  }, [activeId, focusedId, activationMode]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const enabled = tabs.filter((t) => !t.disabled);
      if (enabled.length === 0) return;
      // In manual mode, navigate from focusedId; in automatic, from activeId.
      const currentId =
        activationMode === "manual" ? (focusedId ?? activeId) : activeId;
      const idx = enabled.findIndex((t) => t.id === currentId);
      if (idx === -1) return;

      // Enter/Space in manual mode = activate the focused tab.
      if (activationMode === "manual" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        onChange(currentId);
        return;
      }

      let nextIdx: number;
      switch (e.key) {
        case "ArrowRight":
          nextIdx = (idx + 1) % enabled.length;
          break;
        case "ArrowLeft":
          nextIdx = (idx - 1 + enabled.length) % enabled.length;
          break;
        case "Home":
          nextIdx = 0;
          break;
        case "End":
          nextIdx = enabled.length - 1;
          break;
        default:
          return;
      }
      e.preventDefault();
      const nextId = enabled[nextIdx].id;
      if (activationMode === "manual") {
        // Manual: move focus only, don't activate.
        setFocusedId(nextId);
      } else {
        // Automatic: move focus AND activate.
        onChange(nextId);
      }
    },
    [activeId, focusedId, tabs, onChange, activationMode],
  );

  return (
    <div
      ref={tablistRef}
      className={`leadero-tabbar leadero-tabbar--${variant}${className ? " " + className : ""}`}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        const Icon = tab.icon;
        const tabId = tablistId ? `${tablistId}-${tab.id}` : undefined;
        return (
          <button
            type="button"
            key={tab.id}
            id={tabId}
            data-tab-id={tab.id}
            className={`leadero-tab${isActive ? " active" : ""}`}
            role="tab"
            aria-selected={isActive}
            aria-controls={tab.controlsId}
            tabIndex={isActive ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
          >
            {Icon && <Icon />}
            {tab.label}
          </button>
        );
      })}
      {trailing}
    </div>
  );
}

export default TabBar;
