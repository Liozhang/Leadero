/**
 * Hub 类型 + 各功能区配置（左栏自适应）。
 *
 * workspace 是 AI 驱动的全功能工作台（对话 + 可视化 Dashboard），可调用 Hub
 * 的所有工具并在右侧 DashboardPanel 呈现图谱/卡片/图表。它不持久化对话历史
 * （仅内存，支持自动 compact），与 library/reader chat（持久化）是独立模式。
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
  | "tokens";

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
};
