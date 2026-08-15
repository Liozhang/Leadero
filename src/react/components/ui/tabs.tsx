/**
 * tabs.tsx — Base UI Tabs（保留 leadero TabBar 数组驱动 API）。
 *
 * 基于 @base-ui/react/tabs，对外保持 leadero 原 TabBar API 不变
 * （variant/activeId/onChange/tabs/trailing），消费端零改动。内部用
 * Base UI Tabs，自动获得 WAI-ARIA tabs 模式 + roving tabindex + 方向键导航。
 *
 * 激活模式：Base UI TabsList 默认 activateOnFocus=false（manual activation）。
 * 方向键移动焦点但不激活，需 Enter/Space 才切换 tab。
 *
 * 由原 Tab.tsx 迁移而来（已在 Base UI Tabs 之上，仅移动文件到小写命名）。
 * 导出保留 TabBar/TabConfig 别名以兼容现有 import。
 *
 * Variants（视觉权重，降序）：
 *   - solid:   active tab = brand-red solid fill + white text（顶层功能 tab）
 *   - pill:    active tab = brand-bg rounded fill（layer chips，segment controls）
 *   - underline (default): active tab = brand bottom-border（子 tab）
 *
 * @module react/components/ui/tabs
 */

import * as React from "react";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "@/lib/utils";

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
  /** Called when user selects a tab (click or Enter/Space on a focused tab). */
  onChange: (id: string) => void;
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
 * 基于 Base UI Tabs，manual activation（方向键移动焦点，Enter/Space 激活）
 * + ArrowLeft/Right/Home/End 导航 + roving tabindex。
 */
function TabBar({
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

  // Tailwind class strings per variant. Base UI Tabs（1.7.0）在选中项上设置
  // data-active（不是 data-selected，后者仅用于 Select/Combobox），
  // 因此激活态用 data-[active]: 变体，无需手动的 active 类。
  const listClass = {
    underline: "inline-flex items-center gap-1 border-b border-border",
    solid: "inline-flex items-center gap-1.5",
    pill: "inline-flex items-center gap-1 rounded-lg bg-muted p-1",
  }[variant];

  const tabClass = {
    underline:
      "inline-flex items-center gap-1.5 border-b-2 border-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[active]:border-primary data-[active]:text-foreground",
    solid:
      "inline-flex items-center gap-1.5 rounded-t-md px-4 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[active]:bg-primary data-[active]:text-primary-foreground",
    pill:
      "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[active]:bg-[var(--leadero-brand-bg)] data-[active]:text-[var(--leadero-brand)] data-[active]:font-semibold data-[active]:shadow-sm",
  }[variant];

  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      value={activeId}
      onValueChange={(next) => {
        if (next != null) onChange(next as string);
      }}
    >
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(listClass, className)}
        aria-label={ariaLabel}
        id={tablistId}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <TabsPrimitive.Tab
              key={tab.id}
              value={tab.id}
              disabled={tab.disabled}
              data-slot="tab"
              className={tabClass}
              aria-controls={tab.controlsId}
              id={tablistId ? `${tablistId}-${tab.id}` : undefined}
            >
              {Icon && <Icon className="size-[var(--icon-base)] shrink-0" />}
              {tab.label}
            </TabsPrimitive.Tab>
          );
        })}
        {trailing}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}

export { TabBar };
export default TabBar;
