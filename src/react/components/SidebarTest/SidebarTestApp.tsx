/**
 * SidebarTestApp — 独立的 sidebar 布局测试组件。
 *
 * 在独立窗口里渲染，不影响现有 Hub/Chat。
 * 通过 chrome://leadero/content/sidebar-test/sidebar-test.html 打开。
 *
 * 使用完整的 shadcn sidebar 组件（Sidebar / SidebarProvider / SidebarHeader /
 * SidebarContent / SidebarFooter / SidebarMenu / SidebarMenuButton /
 * SidebarMenuItem / SidebarInset / SidebarTrigger），不再手写。
 *
 * @module react/components/SidebarTest/SidebarTestApp
 */

import React from "react";
import { createRoot } from "react-dom/client";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "../ui/sidebar";
import { Separator } from "../ui/separator";
import { Button } from "../ui/_button-shadcn";
import { HomeIcon, SearchIcon, SettingsIcon, BarChartIcon, BrainIcon, FolderIcon } from "lucide-react";

const navItems = [
  { title: "Home", icon: HomeIcon },
  { title: "Search", icon: SearchIcon },
  { title: "Graph", icon: FolderIcon },
  { title: "Brain", icon: BrainIcon },
  { title: "Stats", icon: BarChartIcon },
];

function TestApp() {
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <div className="flex items-center gap-2 px-2 py-1.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-caramel)] text-white flex items-center justify-center font-bold text-sm">
              L
            </div>
            <div className="flex-1 min-w-0 overflow-hidden">
              <div className="truncate text-sm font-semibold text-[color:var(--fill-primary)]">
                Leadero
              </div>
              <div className="truncate text-xs text-[color:var(--fill-secondary)]">
                Academic Agent
              </div>
            </div>
          </div>
          <Separator />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton>
                        <Icon />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton>
                <SettingsIcon />
                <span>Settings</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-[48px] items-center gap-2 border-b border-[color:var(--fill-quinary)] px-4 flex-shrink-0">
          <SidebarTrigger />
          <h1 className="text-base font-medium text-[color:var(--fill-primary)]">
            Sidebar Test (shadcn)
          </h1>
          <Button variant="outline" size="sm" className="ml-auto">
            <SearchIcon className="size-4" />
            <kbd className="ml-2 text-xs">⌘K</kbd>
          </Button>
        </header>
        <div className="flex-1 overflow-auto p-6">
          <h2 className="text-xl font-bold text-[color:var(--fill-primary)] mb-4">Layout Test</h2>
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-[var(--radius-lg)] border border-[color:var(--fill-quinary)] p-4"
              >
                <div className="text-2xl font-bold text-[var(--accent-caramel)]">{i * 42}</div>
                <div className="text-sm text-[color:var(--fill-secondary)]">Stat {i}</div>
              </div>
            ))}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

/**
 * 渲染 sidebar 测试到指定 DOM 节点。
 * 由 sidebar-test.html 通过 LeaderoReact.renderSidebarTest(container) 调用。
 */
export function renderSidebarTest(container: HTMLElement) {
  // 确保 CSS 已注入（reactBundle.js 加载时 index.tsx 的 injectStyles 应已执行，
  // 但测试窗口的加载时序可能不同，这里做防御性检查）
  if (!container.classList.contains('leadero-root')) {
    container.classList.add('leadero-root');
  }
  const root = createRoot(container);
  root.render(<TestApp />);
}
