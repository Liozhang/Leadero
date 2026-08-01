/**
 * hubCommands — Hub 命令注册表（导航 + 命令面板共享的唯一数据源）。
 *
 * 把原 HubSideNav 内联的 GROUPS 提升为共享模块：它本就是 mode→func 映射表，
 * 提升"近乎免费"，但解锁了两个消费方：
 *   - HubSideNav：渲染左侧导航（过滤掉 hideFromNav 项）
 *   - CommandPalette：渲染 ⌘K 浮层（含全部项）
 *
 * 设计决策：search 标记 hideFromNav=true。
 *   Search 面板壳着 3 个仍活跃的子面板（semantic 本地库 / literature 外部库 /
 *   journal 期刊指标），各走各的 RPC。从导航移除以减少一级入口冗余，但保留为
 *   palette 可达的深度面板——HubFunc/SearchPane/ShortcutManager 深链全部不动，
 *   零路由破坏。
 *
 * @module react/components/Hub/hubCommands
 */

import type React from 'react';
import type { HubFunc } from './hubTypes';
import type { FluentMessageId } from '../../../../typings/i10n';
import {
  HomeIconSvg,
  ShareNetworkIconSvg,
  BrainIconSvg,
  SearchIconSvg,
  FlaskIconSvg,
  RssIconSvg,
  BarChartIconSvg,
  SettingsIconSvg,
} from '../../utils/icons';

type IconType = React.ComponentType<React.SVGProps<SVGSVGElement>>;

/** 分组 key：对应导航的 3 个语义模式 + 顶部无标题（settings） */
export type HubCommandGroupKey =
  | 'hub-nav-mode-review'
  | 'hub-nav-mode-discover'
  | 'hub-nav-mode-work';

export interface HubCommand {
  func: HubFunc;
  labelKey: FluentMessageId;
  icon: IconType;
  /** 所属模式分组；undefined = 无分组标题（settings） */
  groupKey?: HubCommandGroupKey;
  /** true = 仅 palette 可达，不进左侧导航（search） */
  hideFromNav?: boolean;
}

/** 全量命令注册表（顺序 = 分组内顺序）。 */
export const HUB_COMMANDS: HubCommand[] = [
  // 回顾模式：3 秒扫视全局
  { func: 'home', labelKey: 'hub-tab-home', icon: HomeIconSvg, groupKey: 'hub-nav-mode-review' },
  { func: 'stats', labelKey: 'hub-tab-stats', icon: BarChartIconSvg, groupKey: 'hub-nav-mode-review' },
  // 探索模式：可视化知识网络
  { func: 'graph', labelKey: 'hub-tab-graph', icon: ShareNetworkIconSvg, groupKey: 'hub-nav-mode-discover' },
  { func: 'brain', labelKey: 'hub-tab-brain', icon: BrainIconSvg, groupKey: 'hub-nav-mode-discover' },
  { func: 'search', labelKey: 'hub-tab-search', icon: SearchIconSvg, groupKey: 'hub-nav-mode-discover', hideFromNav: true },
  // 行动模式：产出与追踪
  { func: 'research', labelKey: 'hub-tab-research', icon: FlaskIconSvg, groupKey: 'hub-nav-mode-work' },
  { func: 'following', labelKey: 'hub-tab-following', icon: RssIconSvg, groupKey: 'hub-nav-mode-work' },
  // 设置：底部独立区（无分组标题）
  { func: 'settings', labelKey: 'hub-tab-settings', icon: SettingsIconSvg },
];

/** 导航分组：过滤 hideFromNav 项，按 groupKey 聚合（无 groupKey 项归末尾独立组）。 */
export interface NavGroup {
  labelKey?: HubCommandGroupKey;
  items: HubCommand[];
}

export function navGroups(): NavGroup[] {
  const visible = HUB_COMMANDS.filter((c) => !c.hideFromNav);
  const groups: NavGroup[] = [];
  const byKey = new Map<HubCommandGroupKey, HubCommand[]>();
  const tail: HubCommand[] = [];
  for (const cmd of visible) {
    if (cmd.groupKey) {
      let arr = byKey.get(cmd.groupKey);
      if (!arr) { arr = []; byKey.set(cmd.groupKey, arr); }
      arr.push(cmd);
    } else {
      tail.push(cmd);
    }
  }
  // 按 HUB_COMMANDS 中 groupKey 首次出现的顺序保持分组顺序
  const seen = new Set<HubCommandGroupKey>();
  for (const cmd of HUB_COMMANDS) {
    if (cmd.groupKey && !seen.has(cmd.groupKey) && byKey.has(cmd.groupKey)) {
      seen.add(cmd.groupKey);
      groups.push({ labelKey: cmd.groupKey, items: byKey.get(cmd.groupKey)! });
    }
  }
  if (tail.length) groups.push({ items: tail });
  return groups;
}

/** palette 命令：全部（含 hideFromNav 项如 search），按分组顺序。 */
export function paletteCommands(): NavGroup[] {
  const groups: NavGroup[] = [];
  const byKey = new Map<HubCommandGroupKey, HubCommand[]>();
  const tail: HubCommand[] = [];
  for (const cmd of HUB_COMMANDS) {
    if (cmd.groupKey) {
      let arr = byKey.get(cmd.groupKey);
      if (!arr) { arr = []; byKey.set(cmd.groupKey, arr); }
      arr.push(cmd);
    } else {
      tail.push(cmd);
    }
  }
  const seen = new Set<HubCommandGroupKey>();
  for (const cmd of HUB_COMMANDS) {
    if (cmd.groupKey && !seen.has(cmd.groupKey) && byKey.has(cmd.groupKey)) {
      seen.add(cmd.groupKey);
      groups.push({ labelKey: cmd.groupKey, items: byKey.get(cmd.groupKey)! });
    }
  }
  if (tail.length) groups.push({ items: tail });
  return groups;
}
