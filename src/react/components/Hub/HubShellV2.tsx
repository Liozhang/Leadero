/**
 * HubShellV2 — shadcn Base UI sidebar Hub 布局。
 * @module react/components/Hub/HubShellV2
 */
import React from "react";
import { useSetAtom } from "jotai";
import type { HubFunc } from "./hubTypes";
import { HUB_FUNCS } from "./hubTypes";
import { getString } from "../../utils/locale";
import { navGroups, type HubCommand } from "./hubCommands";
import { HubSidebar } from "./HubSidebar";
import { HubMainArea } from "./HubMainArea";
import { useCommandPalette } from "./CommandPalette";
import { getBridge } from "../../utils/bridge";
import { focusSettingsSection } from "./settingsNavigation";
import { discussSeedAtom } from "../../atoms/discussion";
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
import { unifiedTrack } from "../../utils/trackingBridge";

/** 命令面板键帽文案（原型 §侧栏 footer ⌘K 条款；Windows/Linux 显示 Ctrl+K）。 */
const IS_MAC =
  typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform);
const PALETTE_KBD = IS_MAC ? "⌘K" : "Ctrl+K";
import { ThemeScope } from "@/components/ui/ThemeScope";
import appStateManager from "../../../core/state/AppStateManager";
import { Badge } from "@/components/ui/Badge";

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
  discuss: "ux3-misc-tab-desc-discuss",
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
  const palette = useCommandPalette();

  // ⌘K / Ctrl+K 唤起命令面板（v1.53 自 HubRoot 内嵌 HubShell 迁入，壳层扁平化）。
  // 平台感知：Mac 用 metaKey，Win/Linux 用 ctrlKey。
  // 冲突核实：ShortcutManager 的 chat.search（control,k）只在 mainWindow 上监听，
  // 不触及 Hub iframe（chrome:// iframe 有独立 window），故无冲突。
  // onSwitchFunc 每次渲染是新引用（非 useCallback），用 ref 避免事件订阅反复重建。
  const onSwitchFuncRef = React.useRef(onSwitchFunc);
  onSwitchFuncRef.current = onSwitchFunc;
  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const isCmd = e.metaKey || e.ctrlKey;
      if (isCmd && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        palette.open();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [palette]);

  // 外部深链（如 ShortcutManager / preferences）：hub.setActiveTab notify。
  // payload.tab → 切到指定功能区；payload.openPalette=true → 唤起命令面板；
  // payload.section → 进入 settings 后聚焦到具体分区（如 ai-models 的向导）；
  // payload.seedSessionId → discuss 深链 seed（融合 Stage 2：chat→discussion
  // 升级流经 hub.open 落到指定会话，DiscussPane 激活时消费）。
  const setDiscussSeed = useSetAtom(discussSeedAtom);
  React.useEffect(() => {
    const br = getBridge();
    if (!br) return;
    const unsub = br.on('hub.setActiveTab', (payload: { tab?: string; openPalette?: boolean; section?: string; seedSessionId?: string }) => {
      if (payload?.openPalette) {
        palette.open();
        return;
      }
      if (payload?.tab && payload.tab in HUB_FUNCS) {
        onSwitchFuncRef.current(payload.tab as HubFunc);
        if (payload.tab === 'settings' && payload.section) {
          focusSettingsSection(payload.section);
        }
        if (payload.tab === 'discuss' && payload.seedSessionId) {
          setDiscussSeed(payload.seedSessionId);
        }
      }
    });
    return unsub;
  }, [palette, setDiscussSeed]);

  // Hub 使用暖色调表面体系（--hub-bg-page / --hub-bg-elev）。
  // 注意两点（详见 leadero-hub.css 的 hub-surface-scope 规则）：
  // 1. tw-source.css 的 @theme inline 让工具类直接内联底层变量
  //    （.bg-background → var(--material-sidepane)），覆盖 --color-* 无效；
  //    必须覆盖底层变量 --material-sidepane。
  // 2. portal 层（.leadero-portal-layer）是本组件的兄弟节点，子树内联
  //    style 到不了 Dialog/Select/DropdownMenu 等浮层。因此这里给 iframe
  //    内所有 .leadero-root（应用根 + portal 层）挂 scope 类，由 CSS
  //    统一重定义，浮层与应用同用暖色表面。
  //（v1.41：方案 B 灰页表面开关退役——localStorage 实验标志曾把用户
  //  环境切成灰页三天，方案 A 全白边框制已立法（§19.2），开关整路删除。）
  React.useEffect(() => {
    const els = document.querySelectorAll(".leadero-root");
    els.forEach((el: Element) => {
      el.classList.add("hub-surface-scope");
      el.removeAttribute("data-hub-surface");
    });
    return () => {
      els.forEach((el: Element) => {
        el.classList.remove("hub-surface-scope");
      });
    };
  }, []);

  return (
    <ThemeScope className="leadero-root flex h-full w-full overflow-hidden bg-background">
      <SidebarProvider
        className="h-full"
        style={
          {
            "--sidebar-width": "var(--dash-nav-width)",
          } as React.CSSProperties
        }
      >
        <HubAppSidebar active={func} onChange={onSwitchFunc} />
        <SidebarInset>
          <div className="flex flex-1 min-w-0 min-h-0 overflow-hidden">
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


/**
 * nav-badge 数据源（原型 §8 nav-badge 立法的真机落地）：
 * 关注未读事件数。挂载时与每次 func 切换后重取（轻量 RPC，5000ms 超时）——
 * 从关注页标记已读返回时计数自然回落。失败静默为 0（徽章是增强，不是承诺）。
 */
function useFollowingUnreadBadge(active: HubFunc): number {
  const [count, setCount] = React.useState(0);
  const fetchCount = React.useCallback(() => {
    unifiedTrack
      .unreadCount()
      .then((r) => setCount(r?.count ?? 0))
      .catch(() => setCount(0));
  }, []);
  React.useEffect(() => {
    fetchCount();
  }, [fetchCount, active]);
  return count;
}

function HubAppSidebar({
  active,
  onChange,
}: {
  active: HubFunc;
  onChange: (f: HubFunc) => void;
}): React.ReactElement {
  const palette = useCommandPalette();
  const followingUnread = useFollowingUnreadBadge(active);
  return (
    <Sidebar collapsible="icon">
      {/* 品牌区 + 折叠 trigger：折叠态文字隐藏，logo 居中于 48px 轨道。 */}
      <SidebarHeader className="gap-0 border-b border-sidebar-border p-0">
        <div className="flex h-14 items-center justify-between pl-[var(--space-4-5)] pr-[var(--space-3)] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <div className="flex items-center gap-2 group-data-[collapsible=icon]:hidden">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-[length:var(--text-sm)] font-semibold text-primary-foreground">
              L
            </div>
            <div className="grid leading-tight">
              <span className="[font:var(--ui-font-heading)]">LeadeRo</span>
              <span className="[font:var(--ui-font-caption)] text-muted-foreground">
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
              <SidebarGroupLabel className="hub-overline h-auto px-2.5 pb-1.5 group-data-[collapsible=icon]:hidden">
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
                            <span className="text-[length:var(--text-xs)] leading-snug opacity-75">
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
                        {item.func === "following" && followingUnread > 0 && (
                          <span
                            className="hub-section-count is-unread ml-auto shrink-0 group-data-[collapsible=icon]:hidden"
                            aria-label={getString("tracking-events-filter-unread")}
                          >
                            {followingUnread > 99 ? "99+" : followingUnread}
                          </span>
                        )}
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
        <HealthIndicator />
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
              <kbd className="ml-auto inline-flex items-center justify-center min-w-[var(--space-5)] h-[var(--space-5)] px-[var(--space-1)] rounded-[var(--radius-sm)] border border-[var(--fill-quinary)] font-[family-name:var(--font-mono)] text-[length:var(--text-3xs)] font-semibold text-[color:var(--fill-secondary)] group-data-[collapsible=icon]:hidden">
                {PALETTE_KBD}
              </kbd>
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

function HealthIndicator(): React.ReactElement | null {
  const [health, setHealth] = React.useState<{
    ready: boolean;
    failed: string[];
  } | null>(null);

  React.useEffect(() => {
    let alive = true;
    function read() {
      try {
        const ready = appStateManager.isCriticalReady();
        const failed = appStateManager.getFailedServices();
        if (alive) setHealth({ ready, failed });
      } catch {
        if (alive) setHealth(null);
      }
    }
    read();
    const timer = setInterval(read, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (!health || (health.ready && health.failed.length === 0)) return null;

  const dotColor = !health.ready
    ? "var(--accent-red)"
    : "var(--accent-yellow)";
  const tooltipKey = !health.ready
    ? "hub-health-tooltip-error"
    : "hub-health-tooltip-warning";
  const tooltipText = health.failed.length > 0
    ? getString(tooltipKey, { args: { services: health.failed.join(", ") } })
    : getString(tooltipKey);

  return (
    <div className="flex justify-center px-1 py-1.5">
      <div
        className="size-[var(--hub-dot-size)] rounded-full"
        style={{ backgroundColor: dotColor }}
        title={tooltipText}
        role="status"
        aria-label={tooltipText}
      />
    </div>
  );
}
