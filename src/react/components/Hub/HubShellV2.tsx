/**
 * HubShellV2 — shadcn Base UI sidebar Hub 布局。
 * @module react/components/Hub/HubShellV2
 */
import React from "react";
import type { HubFunc } from "./hubTypes";
import { HUB_FUNCS } from "./hubTypes";
import { getString } from "../../utils/locale";
import { navGroups, HUB_COMMANDS, type HubCommand } from "./hubCommands";
import { HubSidebar } from "./HubSidebar";
import { HubMainArea } from "./HubMainArea";
import { useCommandPalette } from "./CommandPalette";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { SettingsIconSvg, SearchIconSvg, XIconSvg } from "../../utils/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeScope } from "@/components/ui/ThemeScope";
import {
  SettingsSearchProvider,
  useSettingsSearchInput,
} from "./settings/SettingsSearch";

const GROUPS = navGroups();
// Breadcrumb 标签 key：复用 hubCommands 的 func→labelKey（已校验存在的 hub-tab-*），
// 而非维护独立映射——原 FUNC_LABELS 引用了不存在的 hub-nav-* key，导致面包屑
// 渲染裸 key（如 "hub-nav-graph"）。从 HUB_COMMANDS 派生，消除重复与漂移。
const FUNC_LABEL_KEY: Record<HubFunc, string> = Object.fromEntries(
  HUB_COMMANDS.map((c) => [c.func, c.labelKey]),
) as Record<HubFunc, string>;
// 平台感知修饰键提示：⌘K 监听实际是 metaKey||ctrlKey（见 HubRoot），提示须与平台
// 一致，否则 Win/Linux 用户看到误导性的 ⌘。
const MOD_KEY_LABEL =
  typeof navigator !== "undefined" &&
  /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "")
    ? "⌘K"
    : "Ctrl+K";

// UX-L24: 侧栏折叠态的描述性 tooltip（标签 + 功能说明）。此前 tooltip 只是重复
// 标签本身，单标签项（Brain/Workspace/Following 等）没有任何语义说明。
const FUNC_DESC_KEY: Partial<Record<HubFunc, string>> = {
  home: "ux3-misc-tab-desc-home",
  stats: "ux3-misc-tab-desc-stats",
  graph: "ux3-misc-tab-desc-graph",
  brain: "ux3-misc-tab-desc-brain",
  search: "ux3-misc-tab-desc-search",
  research: "ux3-misc-tab-desc-research",
  following: "ux3-misc-tab-desc-following",
  workspace: "ux3-misc-tab-desc-workspace",
  automation: "ux3-misc-tab-desc-automation",
};

export function HubShellV2({
  func,
  researchSeed,
  onSwitchFunc,
  onConsumeSeed,
}: {
  func: HubFunc;
  researchSeed: string | null;
  onSwitchFunc: (next: HubFunc, seed?: string) => void;
  onConsumeSeed: () => void;
}): React.ReactElement {
  const palette = useCommandPalette();
  const cfg = HUB_FUNCS[func];

  // Hub 使用暖色调表面体系（--hub-bg-page / --hub-bg-elev）。
  // 注意两点（详见 leadero-hub.css 的 hub-surface-scope 规则）：
  // 1. tw-source.css 的 @theme inline 让工具类直接内联底层变量
  //    （.bg-background → var(--material-sidepane)），覆盖 --color-* 无效；
  //    必须覆盖底层变量 --material-sidepane。
  // 2. portal 层（.leadero-portal-layer）是本组件的兄弟节点，子树内联
  //    style 到不了 Dialog/Select/DropdownMenu 等浮层。因此这里给 iframe
  //    内所有 .leadero-root（应用根 + portal 层）挂 scope 类，由 CSS
  //    统一重定义，浮层与应用同用暖色表面。
  React.useEffect(() => {
    const els = document.querySelectorAll(".leadero-root");
    els.forEach((el: Element) => el.classList.add("hub-surface-scope"));
    return () => {
      els.forEach((el: Element) => el.classList.remove("hub-surface-scope"));
    };
  }, []);

  return (
    <ThemeScope className="leadero-root flex h-full w-full overflow-hidden bg-background">
      <SettingsSearchProvider>
        <SidebarProvider
          className="h-full"
              style={
                {
                  "--sidebar-width": "calc(var(--spacing) * 52)",
                  // h-14(56px)：与品牌块同高——两条 border-b 在同一水平线（预览形态）
                  "--header-height": "calc(var(--spacing) * 14)",
                } as React.CSSProperties
              }
        >
          <HubAppSidebar active={func} onChange={onSwitchFunc} />
          <SidebarInset>
            <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b border-border bg-background px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mx-2 h-4" />
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbPage className="font-semibold text-foreground">
                      {getString("hub-title")}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                  {func !== "home" && (
                    <>
                      <BreadcrumbSeparator />
                      <BreadcrumbItem>
                        <BreadcrumbPage className="text-muted-foreground">
                          {getString(FUNC_LABEL_KEY[func] ?? "hub-title")}
                        </BreadcrumbPage>
                      </BreadcrumbItem>
                    </>
                  )}
                </BreadcrumbList>
              </Breadcrumb>
              <div className="ml-auto flex items-center gap-2">
                {func === "settings" ? (
                  <HubSettingsSearchBox />
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={palette.open}
                    aria-label={getString("hub-palette-aria-label")}
                  >
                    <SearchIconSvg className="size-4" />
                    <span className="hidden md:inline">
                      {getString("hub-topbar-search-placeholder")}
                    </span>
                    <kbd className="ml-2 inline-flex h-5 items-center rounded border border-border bg-muted px-1.5 font-mono text-xs">
                      {MOD_KEY_LABEL}
                    </kbd>
                  </Button>
                )}
              </div>
            </header>
            <div className="flex flex-1 min-h-0 overflow-hidden">
              <HubSidebar pane={cfg.sidebar} />
              <HubMainArea
                func={func}
                onSwitchFunc={onSwitchFunc}
                researchSeed={func === "research" ? researchSeed : null}
                onConsumeSeed={onConsumeSeed}
              />
            </div>
          </SidebarInset>
        </SidebarProvider>
      </SettingsSearchProvider>
    </ThemeScope>
  );
}

/**
 * Hub header 中的 settings 搜索框（仅 func === "settings" 时渲染）。
 * 状态来自顶层 SettingsSearchProvider，与 SettingsPane / 各子区共享，
 * 故 keep-alive 下切走 settings 再切回仍保留搜索词。Esc 清空。
 */
function HubSettingsSearchBox(): React.ReactElement {
  const { rawInput, setRawInput } = useSettingsSearchInput();
  return (
    <div className="relative">
      <SearchIconSvg className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="text"
        className="h-8 w-56 pl-8 pr-7"
        placeholder={getString("hub-settings-search-placeholder")}
        value={rawInput}
        onChange={(e) => setRawInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && rawInput) {
            e.preventDefault();
            setRawInput("");
          }
        }}
        spellCheck={false}
        aria-label={getString("hub-settings-search-placeholder")}
      />
      {rawInput && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-1 top-1/2 size-6 -translate-y-1/2 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => setRawInput("")}
          aria-label={getString("hub-settings-key-clear")}
        >
          <XIconSvg className="size-3.5" />
        </Button>
      )}
    </div>
  );
}

function HubAppSidebar({
  active,
  onChange,
}: {
  active: HubFunc;
  onChange: (f: HubFunc) => void;
}): React.ReactElement {
  return (
    <Sidebar collapsible="icon">
      {/* 品牌区：静态块（hub-redesign 形态）——非按钮，h-14 + 底部分隔线。
          折叠态（icon 模式）：文字隐藏（预览 .brand-text{display:none}），
          logo 在 48px 轨道内居中（与下方 size-8 菜单图标同轴线）。 */}
      <SidebarHeader className="gap-0 border-b border-sidebar-border/60 p-0">
        <div className="flex h-14 items-center gap-2.5 px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
            L
          </div>
          <div className="grid leading-tight group-data-[collapsible=icon]:hidden">
            <span className="text-sm font-semibold">LeadeRo</span>
            <span className="text-[11px] text-muted-foreground">
              {getString("hub-brand-sub")}
            </span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-4 p-2">
        {GROUPS.map((group, gi) => (
          <SidebarGroup key={gi} className="gap-0 p-0">
            {group.labelKey && (
              <SidebarGroupLabel className="h-auto px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground/80 group-data-[collapsible=icon]:hidden">
                {getString(group.labelKey)}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {group.items.map((item: HubCommand) => {
                  const Icon = item.icon;
                  const isActive = item.func === active;
                  const labelText = getString(item.labelKey);
                  // UX-L24: 折叠态 tooltip 显示「标签 + 描述」两行，替代重复标签
                  const descKey = FUNC_DESC_KEY[item.func];
                  const tooltipProp = descKey
                    ? {
                        children: (
                          <div className="grid gap-0.5">
                            <span className="font-medium leading-tight">
                              {labelText}
                            </span>
                            <span className="text-xs leading-snug opacity-75">
                              {getString(descKey)}
                            </span>
                          </div>
                        ),
                      }
                    : labelText;
                  return (
                    <SidebarMenuItem key={item.func}>
                      <SidebarMenuButton
                        variant="lean"
                        tooltip={tooltipProp}
                        isActive={isActive}
                        onClick={() => onChange(item.func)}
                      >
                        {Icon && <Icon className="size-4" />}
                        <span>{labelText}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="gap-0 border-t border-sidebar-border/60 p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              variant="lean"
              tooltip={getString("hub-nav-settings")}
              isActive={active === "settings"}
              onClick={() => onChange("settings")}
            >
              <SettingsIconSvg className="size-4" />
              <span>{getString("hub-nav-settings")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
