/**
 * Hub 类型 + 各功能区配置（左栏自适应）。
 *
 * 注：对话（chat）由独立的 Chat 窗口（leadero:chat）承载。设置（settings）
 * 作为 Hub 功能区承载——Phase 1 起逐步将 Zotero 原生偏好面板的内容迁入；
 * 原生面板作为 fallback 保留（详见 SettingsPane 文档）。
 */

export type HubFunc =
  | 'home' | 'graph' | 'search' | 'research' | 'following' | 'stats' | 'brain' | 'settings' | 'chat';

/** 左栏 pane 类型；null = 该功能区无左栏（搜索/统计），主窗全宽 */
export type SidebarPane = 'task' | null;

export interface FuncConfig {
  /** 左栏 pane；null = 无左栏 */
  sidebar: SidebarPane;
}

export const HUB_FUNCS: Record<HubFunc, FuncConfig> = {
  home:     { sidebar: null     },
  graph:    { sidebar: null     },
  research: { sidebar: 'task'   },
  following: { sidebar: null     },
  search:   { sidebar: null     },
  stats:    { sidebar: null     },
  brain:    { sidebar: null     },
  settings: { sidebar: null     },
  chat:     { sidebar: null     },
};
