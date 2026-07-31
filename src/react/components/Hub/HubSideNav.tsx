/**
 * HubSideNav — 全局左导航。
 *
 * 阶段 3 信息架构重设计：导航从 8 个散乱入口重组为 3 个语义"模式"分组，
 * 映射研究者的心智状态而非代码模块：
 *   - 回顾(Review)：Home + Stats → "最近发生了什么？"
 *   - 探索(Discover)：Graph + Brain + Search → "我的知识库里有什么？"
 *   - 行动(Work)：Research + Following → "我要产出什么？"
 * Settings 降级为底部独立区（齿轮），不占一级模式入口。
 *
 * 底层 HubFunc 类型不变（仍 8 值），保持所有 onSwitchFunc / deep-link 兼容。
 * 视觉分组是导航层的重组，零路由破坏。
 *
 * 可达性：role=navigation，每项 button + aria-current="page"。
 * 窄窗口 (<768px) 由 CSS 折叠为 56px 图标条。
 *
 * @module react/components/Hub/HubSideNav
 */

import React from 'react';
import type { HubFunc } from './hubTypes';
import { getString } from '../../utils/locale';
import { Badge } from '../ui/Badge';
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
import type { FluentMessageId } from '../../../../typings/i10n';

type IconType = React.ComponentType<React.SVGProps<SVGSVGElement>>;

interface NavItem {
  func: HubFunc;
  labelKey: FluentMessageId;
  icon: IconType;
  /** 可选右侧 badge 文本（如未读计数）；undefined 则不渲染 */
  badge?: string;
  /** badge 语义色调：brand=品牌实色，muted=灰 */
  badgeTone?: 'brand' | 'muted';
}

interface NavGroup {
  /** 分组标题 i18n key；undefined = 顶部分组无标题 */
  labelKey?: FluentMessageId;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    // 回顾模式：3 秒扫视全局（Home 概览 + Stats 用量）
    labelKey: 'hub-nav-mode-review',
    items: [
      { func: 'home', labelKey: 'hub-tab-home', icon: HomeIconSvg },
      { func: 'stats', labelKey: 'hub-tab-stats', icon: BarChartIconSvg },
    ],
  },
  {
    // 探索模式：可视化知识网络（Graph 图谱 + Brain 概念 + Search 检索）
    labelKey: 'hub-nav-mode-discover',
    items: [
      { func: 'graph', labelKey: 'hub-tab-graph', icon: ShareNetworkIconSvg },
      { func: 'brain', labelKey: 'hub-tab-brain', icon: BrainIconSvg },
      { func: 'search', labelKey: 'hub-tab-search', icon: SearchIconSvg },
    ],
  },
  {
    // 行动模式：产出与追踪（Research 深度研究 + Following 追踪）
    labelKey: 'hub-nav-mode-work',
    items: [
      { func: 'research', labelKey: 'hub-tab-research', icon: FlaskIconSvg },
      { func: 'following', labelKey: 'hub-tab-following', icon: RssIconSvg },
    ],
  },
  {
    // Settings 降级为底部独立区（无分组标题，视觉权重最低）
    items: [
      { func: 'settings', labelKey: 'hub-tab-settings', icon: SettingsIconSvg },
    ],
  },
];

export interface HubSideNavProps {
  active: HubFunc;
  onChange: (f: HubFunc) => void;
}

export function HubSideNav({ active, onChange }: HubSideNavProps): React.ReactElement {
  return (
    <nav className="hub-sidenav" role="navigation" aria-label={getString('hub-title')}>
      <div className="hub-sidenav-brand">
        <span className="hub-sidenav-brand-mark" aria-hidden="true">L</span>
        <span className="hub-sidenav-brand-text">
          <span className="hub-sidenav-brand-name">Leadero</span>
          <span className="hub-sidenav-brand-sub">{getString('hub-brand-sub')}</span>
        </span>
      </div>

      {GROUPS.map((group, gi) => (
        <div className="hub-sidenav-group" key={gi}>
          {group.labelKey && (
            <div className="hub-sidenav-group-label">{getString(group.labelKey)}</div>
          )}
          {group.items.map(item => {
            const Icon = item.icon;
            const isActive = item.func === active;
            return (
              <button
                key={item.func}
                type="button"
                className={`hub-sidenav-item${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onChange(item.func)}
              >
                <Icon className="hub-sidenav-item-icon" />
                <span className="hub-sidenav-item-label">{getString(item.labelKey)}</span>
                {item.badge && (
                  <Badge tone={item.badgeTone === 'muted' ? 'neutral' : 'brand'}>
                    {item.badge}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
