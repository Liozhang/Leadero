/**
 * Hub 类型 + 各功能区配置（左栏自适应）。
 *
 * 注：对话（chat）由独立的 Chat 窗口（leadero:chat）承载，设置归 Zotero
 * preferences，因此 Hub 不再包含 chat/settings 功能区。
 *
 * 重设计后顶部 tab 被 HubSideNav（全局左导航）取代；HUB_TAB_ORDER 仍保留导出
 * 以兼容历史 import，不再驱动 UI。
 */

export type HubFunc =
  | 'home' | 'graph' | 'search' | 'research' | 'following' | 'stats' | 'brain';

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
};

/**
 * @deprecated 重设计后顶部 tab 由 HubSideNav 取代。本数组仅为兼容历史 import
 * 保留，不再驱动 UI。新代码请勿依赖顺序。
 */
export const HUB_TAB_ORDER: HubFunc[] = ['home', 'graph', 'brain', 'search', 'research', 'following', 'stats'];
