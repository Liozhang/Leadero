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
import { SettingsIconSvg, SearchIconSvg } from "../../utils/icons";
import { ThemeScope } from "@/components/ui/ThemeScope";

const GROUPS = navGroups();
// UX-L24: 侧栏折叠态的描述性 tooltip（标签 + 功能说明）。此前 tooltip 只是重复标签
// 本身，单标签项（Brain/Workspace/Following 等）没有任何语义说明。
const FUNC_DESC_KEY: Partial<Record<HubFunc, string>> = {
  home: "ux3-misc-tab-desc-home",
  stats: "ux3-misc-tab-desc-stats",
  graph: "ux3-misc-tab-desc-graph",
  brain: "ux3-misc-tab-desc-brain",
  search: "ux3-misc-tab-desc-search",
  research: "ux3-misc-tab-desc-research",
  following: "ux3-misc-tab-desc-following",
  workspace: "ux3-misc-tab-desc-workspace",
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
  // 同时挂表面策略开关：localStorage("leadero-hub-surface") === "gray"
  // 时加 data-hub-surface="gray"（方案 B 灰页无边框白卡，覆盖块见
  // leadero-tokens.css 末尾）；缺省不挂 = 方案 A（白页边框制）。
  React.useEffect(() => {
    let surface: string | null = null;
    try {
      surface = window.localStorage.getItem("leadero-hub-surface");
    } catch (e) {
      Zotero.debug("[Leadero] src\react\components\Hub\HubShellV2: " + e);
      // localStorage 不可用（隐私模式等）→ 保持默认方案 A
    }
    const els = document.querySelectorAll(".leadero-root");
    els.forEach((el: Element) => {
      el.classList.add("hub-surface-scope");
      if (surface === "gray") el.setAttribute("data-hub-surface", "gray");
      else el.removeAttribute("data-hub-surface");
    });
    return () => {
      els.forEach((el: Element) => {
        el.classList.remove("hub-surface-scope");
        el.removeAttribute("data-hub-surface");
      });
    };
  }, []);

  return (
    <ThemeScope className="leadero-root flex h-full w-full overflow-hidden bg-background">
      <SidebarProvider
        className="h-full"
        style={
          {
            "--sidebar-width": "calc(var(--spacing) * 52)",
          } as React.CSSProperties
        }
      >
        <HubAppSidebar active={func} onChange={onSwitchFunc} />
        <SidebarInset>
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
    </ThemeScope>
  );
}


function HubAppSidebar({
  active,
  onChange,
}: {
  active: HubFunc;
  onChange: (f: HubFunc) => void;
}): React.ReactElement {
  const palette = useCommandPalette();
  return (
    <Sidebar collapsible="icon">
      {/* 品牌区 + 折叠 trigger：折叠态文字隐藏，logo 居中于 48px 轨道。 */}
      <SidebarHeader className="gap-0 border-b border-sidebar-border p-0">
        <div className="flex h-14 items-center justify-between pl-[var(--space-4-5)] pr-[var(--space-3)] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <div className="flex items-center gap-2 group-data-[collapsible=icon]:hidden">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
              L
            </div>
            <div className="grid leading-tight">
              <span className="text-sm font-semibold">LeadeRo</span>
              <span className="text-[length:var(--text-2xs)] text-muted-foreground">
                {getString("hub-brand-sub")}
              </span>
            </div>
          </div>
          <SidebarTrigger className="size-7 -mr-1 focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-4 p-2">
        {GROUPS.map((group, gi) => (
          <SidebarGroup key={gi} className="gap-0 p-0">
            {group.labelKey && (
              <SidebarGroupLabel className="h-auto px-2.5 pb-1.5 text-[length:var(--text-2xs)] font-medium text-muted-foreground/80 group-data-[collapsible=icon]:hidden">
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
      <SidebarFooter className="gap-0 border-t border-sidebar-border p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              variant="lean"
              tooltip={getString("hub-palette-aria-label")}
              isActive={false}
              onClick={() => palette.open()}
            >
              <SearchIconSvg className="size-4" />
              <span>{getString("hub-topbar-search-placeholder")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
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
