/**
 * Hub 类型 + 各功能区配置（左栏自适应 + 当前对象 pill 显隐）。
 * 参照 mockup v7（tmp/hub-mockup.html）的 FUNCS 表。
 */

export type HubFunc =
  | 'graph' | 'search' | 'research' | 'tracking'
  | 'chat' | 'stats' | 'settings';

/** 左栏 pane 类型；null = 该功能区无左栏（搜索/统计），主窗全宽 */
export type SidebarPane = 'topic' | 'task' | 'chat' | 'track' | 'settings' | null;

export interface FuncConfig {
  /** 面包屑「当前视角」文案 key */
  crumbKey: string;
  /** 左栏 pane；null = 无左栏 */
  sidebar: SidebarPane;
  /** 是否显示面包屑「当前对象」pill（图谱/研究/对话显示，其余隐藏） */
  ctxPill: boolean;
}

export const HUB_FUNCS: Record<HubFunc, FuncConfig> = {
  graph:    { crumbKey: 'hub-tab-graph',    sidebar: 'topic',    ctxPill: true  },
  research: { crumbKey: 'hub-tab-research', sidebar: 'task',     ctxPill: true  },
  chat:     { crumbKey: 'hub-tab-chat',     sidebar: 'chat',     ctxPill: true  },
  tracking: { crumbKey: 'hub-tab-tracking', sidebar: 'track',    ctxPill: false },
  search:   { crumbKey: 'hub-tab-search',   sidebar: null,       ctxPill: false },
  stats:    { crumbKey: 'hub-tab-stats',    sidebar: null,       ctxPill: false },
  settings: { crumbKey: 'hub-tab-settings', sidebar: 'settings', ctxPill: false },
};

/** 顶部 tab 顺序（设置图标按钮单独放末尾） */
export const HUB_TAB_ORDER: HubFunc[] = ['graph', 'search', 'research', 'tracking', 'chat', 'stats'];
