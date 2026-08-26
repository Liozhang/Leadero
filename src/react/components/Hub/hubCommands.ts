/**
 * hubCommands — Hub 命令注册表（导航 + 命令面板共享的唯一数据源）。
 *
 * 把原 HubSideNav 内联的 GROUPS 提升为共享模块：它本就是 mode→func 映射表，
 * 提升"近乎免费"，但解锁了两个消费方：
 *   - HubSideNav：渲染左侧导航（navGroups()）
 *   - CommandPalette：渲染 ⌘K 浮层（paletteCommands()）
 *
 * search 是文献检索的核心能力（本地库语义检索 + 外部库导入 + 期刊指标），
 * 与 graph/brain 同列探索组，同时出现在左侧导航和命令面板。
 *
 * @module react/components/Hub/hubCommands
 */

import type React from "react";
import type { HubFunc } from "./hubTypes";
import type { FluentMessageId } from "../../../../typings/i10n";
import { ALL_NAV_ITEMS } from "./settings/settingsRegistry";
import {
  HomeIconSvg,
  ShareNetworkIconSvg,
  BrainIconSvg,
  SearchIconSvg,
  FlaskIconSvg,
  RssIconSvg,
  BarChartIconSvg,
  SettingsIconSvg,
  SparklesIconSvg,
  PaletteIconSvg,
  DiscussionIconSvg,
  FunnelIconSvg,
} from "../../utils/icons";

type IconType = React.ComponentType<React.SVGProps<SVGSVGElement>>;

/** 分组 key：对应导航的 3 个语义模式 + 设置分区组 + 顶部无标题（settings 总入口） */
export type HubCommandGroupKey =
  | "hub-nav-mode-review"
  | "hub-nav-mode-discover"
  | "hub-nav-mode-work"
  | "hub-tab-settings";

export interface HubCommand {
  func: HubFunc;
  labelKey: FluentMessageId;
  icon: IconType;
  /** 所属模式分组；undefined = 无分组标题（settings） */
  groupKey?: HubCommandGroupKey;
  /** true = 仅 palette 可达，不进左侧导航（search） */
  hideFromNav?: boolean;
  /**
   * 设置分区深链 id（func === 'settings' 时附带）：palette 选中后除切换到
   * settings 外，还会激活对应分区（修 UX-M20——26 个设置分区一个搜不到）。
   */
  settingsSectionId?: string;
  /**
   * palette 动作指令（不导航，仅在当前 pane 内触发动作）。
   * 当前支持：graph-filter = 打开图谱筛选弹窗。
   */
  action?: string;
}

/**
 * 设置分区命令（UX-M20）：把 SettingsPane 的全部分区（NAV_GROUPS 扁平化）
 * 注册为 palette 命令。全部 func='settings' + settingsSectionId 深链。
 *
 * 注意：这些命令【只】进 paletteCommands()，不并入 HUB_COMMANDS——
 * HubShellV2 用 Object.fromEntries(HUB_COMMANDS.map(c => [c.func, c.labelKey]))
 * 派生面包屑 func→label 映射（后者覆盖前者），26 个 func='settings' 的
 * 分区命令会把 settings 的面包屑标签覆盖成最后一个分区的名字。
 */
const SETTINGS_SECTION_COMMANDS: HubCommand[] = ALL_NAV_ITEMS.map((item) => ({
  func: "settings" as const,
  labelKey: item.labelKey as FluentMessageId,
  icon: item.icon as IconType,
  groupKey: "hub-tab-settings" as const,
  hideFromNav: true,
  settingsSectionId: item.id,
}));

/** 全量命令注册表（顺序 = 分组内顺序）。 */
export const HUB_COMMANDS: HubCommand[] = [
  // 概览组：全局扫视（主页 + 统计）
  {
    func: "home",
    labelKey: "hub-tab-home",
    icon: HomeIconSvg,
    groupKey: "hub-nav-mode-review",
  },
  {
    func: "stats",
    labelKey: "hub-tab-stats",
    icon: BarChartIconSvg,
    groupKey: "hub-nav-mode-review",
  },
  // 知识组：知识资产与检索（图谱 / 学术脑 / 搜索）
  {
    func: "graph",
    labelKey: "hub-tab-graph",
    icon: ShareNetworkIconSvg,
    groupKey: "hub-nav-mode-discover",
  },
  // palette-only：当前图谱页内打开筛选弹窗（不导航，仅动作）
  {
    func: "graph",
    labelKey: "hub-graph-filter-title",
    icon: FunnelIconSvg,
    groupKey: "hub-nav-mode-discover",
    action: "graph-filter",
    hideFromNav: true,
  },
  {
    func: "brain",
    labelKey: "hub-tab-brain",
    icon: BrainIconSvg,
    groupKey: "hub-nav-mode-discover",
  },
  {
    func: "search",
    labelKey: "hub-tab-search",
    icon: SearchIconSvg,
    groupKey: "hub-nav-mode-discover",
  },
  // 工作组：产出与追踪（深度研究 / 关注 / 工作区 / 自动化）
  {
    func: "research",
    labelKey: "hub-tab-research",
    icon: FlaskIconSvg,
    groupKey: "hub-nav-mode-work",
  },
  {
    func: "following",
    labelKey: "hub-tab-following",
    icon: RssIconSvg,
    groupKey: "hub-nav-mode-work",
  },
  {
    func: "workspace",
    labelKey: "hub-tab-workspace",
    icon: SparklesIconSvg,
    groupKey: "hub-nav-mode-work",
  },
  // 讨论室：多角色围绕一篇论文的结构化讨论（2026-08-21 批次 1）
  {
    func: "discuss",
    labelKey: "hub-tab-discuss",
    icon: DiscussionIconSvg,
    groupKey: "hub-nav-mode-work",
  },
  // 开发者：设计令牌浏览（palette-only，不进侧栏——hideFromNav 同 search）
  {
    func: "tokens",
    labelKey: "hub-tab-tokens",
    icon: PaletteIconSvg,
    hideFromNav: true,
  },
  // 开发者：真机组件画廊（2026-08-26 侧栏直达：palette 滚动 lock 问题使
  // palette-only 不可达，用户裁决给直接入口；零漂移终审面，见 HubGalleryPane 头注）
  {
    func: "gallery",
    labelKey: "hub-tab-gallery",
    icon: PaletteIconSvg,
  },
  // 设置：总入口（palette 中归入「设置」分组，排在各分区深链命令之前）
  {
    func: "settings",
    labelKey: "hub-tab-settings",
    icon: SettingsIconSvg,
    groupKey: "hub-tab-settings",
  },
];

/** 导航分组：按 groupKey 聚合（无 groupKey 项归末尾独立组）。 */
export interface NavGroup {
  labelKey?: HubCommandGroupKey;
  items: HubCommand[];
}

export function navGroups(): NavGroup[] {
  // settings 在 SidebarFooter 有专属槽位（见 HubShellV2 HubAppSidebar），
  // 故侧栏内容区不重复渲染——否则用户看到两个 Settings 入口。
  // palette 仍含 settings（⌘K 需可达），见 paletteCommands。
  const visible = HUB_COMMANDS.filter(
    (c) => !c.hideFromNav && c.func !== "settings",
  );
  const groups: NavGroup[] = [];
  const byKey = new Map<HubCommandGroupKey, HubCommand[]>();
  const tail: HubCommand[] = [];
  for (const cmd of visible) {
    if (cmd.groupKey) {
      let arr = byKey.get(cmd.groupKey);
      if (!arr) {
        arr = [];
        byKey.set(cmd.groupKey, arr);
      }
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

/** palette 命令：全量（含 settings + 26 个设置分区深链），按分组顺序。
 * settings 在侧栏 nav 被排除（footer 专属槽位），但 ⌘K 仍需可达；
 * 其余命令与 nav 一致。设置分区命令仅 palette 可达（UX-M20）。 */
export function paletteCommands(): NavGroup[] {
  const groups: NavGroup[] = [];
  const byKey = new Map<HubCommandGroupKey, HubCommand[]>();
  const tail: HubCommand[] = [];
  // settings 分区命令追加在总入口之后（同组内顺序 = HUB_COMMANDS 顺序 + 扁平分区顺序）
  const all = [...HUB_COMMANDS, ...SETTINGS_SECTION_COMMANDS];
  for (const cmd of all) {
    if (cmd.groupKey) {
      let arr = byKey.get(cmd.groupKey);
      if (!arr) {
        arr = [];
        byKey.set(cmd.groupKey, arr);
      }
      arr.push(cmd);
    } else {
      tail.push(cmd);
    }
  }
  const seen = new Set<HubCommandGroupKey>();
  for (const cmd of all) {
    if (cmd.groupKey && !seen.has(cmd.groupKey) && byKey.has(cmd.groupKey)) {
      seen.add(cmd.groupKey);
      groups.push({ labelKey: cmd.groupKey, items: byKey.get(cmd.groupKey)! });
    }
  }
  if (tail.length) groups.push({ items: tail });
  return groups;
}
