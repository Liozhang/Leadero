/**
 * Hub 类型 + 各功能区配置（左栏自适应）。
 *
 * workspace 是 AI 驱动的全功能工作台（对话 + 可视化 Dashboard），可调用 Hub
 * 的所有工具并在右侧 DashboardPanel 呈现图谱/卡片/图表。会话按需落库并出现
 * 在 Chat 历史列表（对话跨窗口连续为特性，2026-08-21 裁决）；UI 侧为单会话
 * 态：挂载即新会话、关闭即换新，无会话列表。
 * 设置（settings）作为 Hub 功能区承载——Phase 1 起逐步将 Zotero 原生偏好
 * 面板的内容迁入；原生面板作为 fallback 保留（详见 SettingsPane 文档）。
 */

export type HubFunc =
  | "home"
  | "graph"
  | "search"
  | "research"
  | "following"
  | "stats"
  | "brain"
  | "settings"
  | "workspace"
  | "discuss"
  | "tokens"
  | "gallery";

/** 左栏 pane 类型；null = 该功能区无左栏（搜索/统计），主窗全宽 */
export type SidebarPane = "task" | null;

export interface FuncConfig {
  /** 左栏 pane；null = 无左栏 */
  sidebar: SidebarPane;
}

export const HUB_FUNCS: Record<HubFunc, FuncConfig> = {
  home: { sidebar: null },
  graph: { sidebar: null },
  research: { sidebar: "task" },
  following: { sidebar: null },
  search: { sidebar: null },
  stats: { sidebar: null },
  brain: { sidebar: null },
  settings: { sidebar: null },
  workspace: { sidebar: null },
  discuss: { sidebar: null },
  tokens: { sidebar: null },
  gallery: { sidebar: null },
};
