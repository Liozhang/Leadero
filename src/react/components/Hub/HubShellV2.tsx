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
import { SettingsIcon, SearchIcon, XIcon } from "lucide-react";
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
  return (
    <ThemeScope
      className="leadero-root flex h-full w-full overflow-hidden bg-background"
      // Hub 使用暖色调表面体系（--hub-bg-page / --hub-bg-elev），
      // 覆盖 shadcn 默认 --color-background（=灰色 --material-sidepane），
      // 让 Hub 内所有 bg-background / bg-card / bg-popover 组件统一解析到暖色 token。
      tokens={{
        "--color-background": "var(--hub-bg-page)",
        "--color-card": "var(--hub-bg-elev)",
        "--color-popover": "var(--hub-bg-elev)",
      }}
    >
      <SettingsSearchProvider>
        <SidebarProvider
          className="h-full"
          style={
            {
              "--sidebar-width": "calc(var(--spacing) * 48)",
              "--header-height": "calc(var(--spacing) * 12)",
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
                    <SearchIcon className="size-4" />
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
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="flex flex-1 min-h-0">
                <HubSidebar pane={cfg.sidebar} />
                <HubMainArea
                  func={func}
                  onSwitchFunc={onSwitchFunc}
                  researchSeed={func === "research" ? researchSeed : null}
                  onConsumeSeed={onConsumeSeed}
                />
              </div>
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
      <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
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
          <XIcon className="size-3.5" />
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
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="font-semibold"
              onClick={() => onChange("home")}
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                L
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">Leadero</span>
                <span className="truncate text-xs text-muted-foreground">
                  {getString("hub-brand-sub")}
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {GROUPS.map((group, gi) => (
          <SidebarGroup key={gi}>
            {group.labelKey && (
              <SidebarGroupLabel className="group-data-[collapsible=icon]:hidden">
                {getString(group.labelKey)}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item: HubCommand) => {
                  const Icon = item.icon;
                  const isActive = item.func === active;
                  const labelText = getString(item.labelKey);
                  return (
                    <SidebarMenuItem key={item.func}>
                      <SidebarMenuButton
                        tooltip={labelText}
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
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={getString("hub-nav-settings")}
              isActive={active === "settings"}
              onClick={() => onChange("settings")}
            >
              <SettingsIcon className="size-4" />
              <span>{getString("hub-nav-settings")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
