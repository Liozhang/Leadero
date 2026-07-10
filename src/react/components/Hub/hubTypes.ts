/**
 * Hub 类型 + 各功能区配置（左栏自适应）。
 *
 * 注：对话（chat）由独立的 Chat 窗口（leadero:chat）承载，设置归 Zotero
 * preferences，因此 Hub 不再包含 chat/settings 功能区。
 */

export type HubFunc =
  | 'graph' | 'search' | 'research' | 'tracking' | 'stats' | 'brain';

/** 左栏 pane 类型；null = 该功能区无左栏（搜索/统计），主窗全宽 */
export type SidebarPane = 'topic' | 'task' | 'track' | null;

export interface FuncConfig {
  /** 左栏 pane；null = 无左栏 */
  sidebar: SidebarPane;
}

export const HUB_FUNCS: Record<HubFunc, FuncConfig> = {
  graph:    { sidebar: 'topic'  },
  research: { sidebar: 'task'   },
  tracking: { sidebar: null     },
  search:   { sidebar: null     },
  stats:    { sidebar: null     },
  brain:    { sidebar: null     },
};

/** 顶部 tab 顺序（6 个：图谱/搜索/研究/追踪/统计/学术脑） */
export const HUB_TAB_ORDER: HubFunc[] = ['graph', 'search', 'research', 'tracking', 'stats', 'brain'];
