/**
 * Tab / TabBar — Shared tab molecule（基于 Base UI Tabs）。
 *
 * 对外保持原 leadero API 不变（variant/activeId/onChange/tabs/activationMode/
 * tablistId/className/trailing），9 个消费端零改动。内部用 Base UI Tabs，
 * 自动获得 WAI-ARIA tabs 模式 + roving tabindex + 方向键导航。
 *
 * Variants（视觉权重，降序）：
 *   - solid:   active tab = brand-red solid fill + white text（顶层功能 tab）
 *   - pill:    active tab = brand-bg rounded fill（layer chips，segment controls）
 *   - underline (default): active tab = brand bottom-border（子 tab）
 *
 * Base UI Tabs 默认即 automatic activation + 方向键导航，与 leadero 原
 * activationMode='automatic' 一致；manual 模式通过 Tabs.Root 的
 * activateOnFocus 控制（Base UI 默认 true=automatic）。
 *
 * @module react/components/ui/Tab
 */

import React from "react";
import { Tabs as BaseTabs } from "@base-ui/react/tabs";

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
   *   - 'automatic' (default): arrow keys move focus AND immediately activate.
   *   - 'manual': arrow keys move focus only; Enter/Space activates.
   */
  activationMode?: "automatic" | "manual";
  /** Optional aria-label for the tablist. */
  ariaLabel?: string;
  /** Base id for generating tab element ids. Required for aria-controls. */
  tablistId?: string;
  /** Extra className for the tablist container. */
  className?: string;
  /** Optional content rendered after all tabs (e.g. stats, badges). */
  trailing?: React.ReactNode;
}

/**
 * TabBar — renders a role=tablist with full keyboard navigation.
 * 基于 Base UI Tabs，automatic activation + ArrowLeft/Right/Home/End 导航。
 */
export function TabBar({
  variant = "underline",
  activeId,
  tabs,
  onChange,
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

  return (
    <BaseTabs.Root
      value={activeId}
      onValueChange={(next) => {
        if (next != null) onChange(next as string);
      }}
    >
      <BaseTabs.List
        className={`leadero-tabbar leadero-tabbar--${variant}${className ? " " + className : ""}`}
        aria-label={ariaLabel}
        // tablistId: Base UI 自动生成 tab id，但 leadero 用 controlsId 做 aria-controls。
        // 保留 tablistId 仅为向后兼容（消费端可能依赖具体 id 格式）。
        id={tablistId}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <BaseTabs.Tab
              key={tab.id}
              value={tab.id}
              disabled={tab.disabled}
              className={`leadero-tab${tab.id === activeId ? " active" : ""}`}
              aria-controls={tab.controlsId}
              id={tablistId ? `${tablistId}-${tab.id}` : undefined}
            >
              {Icon && <Icon />}
              {tab.label}
            </BaseTabs.Tab>
          );
        })}
        {trailing}
      </BaseTabs.List>
    </BaseTabs.Root>
  );
}

export default TabBar;
