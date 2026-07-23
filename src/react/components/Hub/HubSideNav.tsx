/**
 * HubSideNav — 全局左导航（重设计后取代 HubTopTabs）。
 *
 * 垂直导航，按工作流分 4 组：Workspace(Home) / Discover(Graph+Brain+Search)
 * / Work(Research+Following) / Library(Stats)。每项含图标 + 文本 + 可选 badge。
 *
 * 可达性：role=navigation，每项 button + aria-current="page"。点击后不主动
 * steal focus——HubMainArea 的焦点管理会在 func 切换后把焦点移进 pane，
 * 这里若抢焦会破坏该机制（见 HubMainArea.tsx activeSlotRef 逻辑）。
 *
 * 窄窗口 (<768px) 由 CSS 折叠为 56px 图标条（leadero-hub-sidenav.css）。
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
  /** 分组标题 i18n key；undefined = 顶部分组无标题（如 Workspace） */
  labelKey?: FluentMessageId;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    items: [
      { func: 'home', labelKey: 'hub-tab-home', icon: HomeIconSvg },
    ],
  },
  {
    labelKey: 'hub-nav-section-discover',
    items: [
      { func: 'graph', labelKey: 'hub-tab-graph', icon: ShareNetworkIconSvg },
      { func: 'brain', labelKey: 'hub-tab-brain', icon: BrainIconSvg },
      { func: 'search', labelKey: 'hub-tab-search', icon: SearchIconSvg },
    ],
  },
  {
    labelKey: 'hub-nav-section-work',
    items: [
      { func: 'research', labelKey: 'hub-tab-research', icon: FlaskIconSvg },
      { func: 'following', labelKey: 'hub-tab-following', icon: RssIconSvg },
    ],
  },
  {
    labelKey: 'hub-nav-section-library',
    items: [
      { func: 'stats', labelKey: 'hub-tab-stats', icon: BarChartIconSvg },
    ],
  },
  {
    // Settings 独立分组（无标题），作为最后一级入口。原生偏好面板作 fallback 保留。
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
