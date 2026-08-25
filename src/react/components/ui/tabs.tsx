/**
 * tabs.tsx — shadcn/ui Tabs 官方形态（Base UI 底座，保留 leadero TabBar API）。
 *
 * 基于 @base-ui/react/tabs，对外保持 leadero TabBar API 不变
 * （variant/activeId/onChange/tabs/trailing），消费端零改动。内部自动获得
 * WAI-ARIA tabs 模式 + roving tabindex + 方向键导航（manual activation：
 * 方向键移动焦点，Enter/Space 激活）。
 *
 * 视觉对齐官方 v4：pill = 官方 default 变体（bg-muted 列表 + active 白底
 * 阴影），underline = 官方 line 变体（after: 底部指示条），solid = leadero
 * 品牌实心（官方无对应，保留）。Base UI 在选中项上设置 data-active。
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

  // 官方 TabsList 形态：pill=官方 default（bg-muted 容器），underline=官方 line。
  // v1.56：容器内距 p-[3px] → --space-0-75（同值 token 化，§18.2 裸 px 收口；official port 偏离登记）
  const listClass = {
    underline:
      "inline-flex w-fit items-center gap-1 rounded-none bg-transparent p-[var(--space-0-75)] text-muted-foreground",
    solid: "inline-flex items-center gap-1.5",
    pill: "inline-flex w-fit items-center justify-center gap-1 rounded-[var(--radius-btn)] bg-muted p-[var(--space-0-75)] text-muted-foreground",
  }[variant];

  // 官方 TabsTrigger 基线（data-[state=active] → Base UI data-[active]）：
  // after: 指示条服务 underline；pill active 描边制（v1.38 §19.2 裁决：
  // 静态控件禁 shadow，官方 shadow-sm 换 border-input）。
  const tabBase =
    "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

  const tabClass = {
    underline: cn(
      tabBase,
      "after:absolute after:inset-x-0 after:bottom-[-5px] after:h-0.5 after:bg-foreground after:opacity-0 after:transition-opacity",
      "data-[active]:bg-transparent data-[active]:text-foreground data-[active]:after:opacity-100",
    ),
    solid: cn(
      tabBase,
      "rounded-t-md px-4 py-1.5 hover:bg-primary/10 hover:text-primary",
      "data-[active]:bg-primary data-[active]:text-primary-foreground",
    ),
    pill: cn(
      tabBase,
      "h-full px-3 py-1",
      "data-[active]:border-input data-[active]:bg-background data-[active]:text-foreground dark:data-[active]:bg-input/30",
    ),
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
