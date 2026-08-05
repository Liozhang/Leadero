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
 * 命令数据源：hubCommands.navGroups()（与 CommandPalette 共享）。
 *
 * 底层 HubFunc 类型不变（仍 8 值），保持所有 onSwitchFunc / deep-link 兼容。
 * 视觉分组是导航层的重组，零路由破坏。
 *
 * 可达性：role=navigation，每项 button + aria-current="page" + aria-label。
 * nav 固定 44px 图标条，文字通过 Tooltip 提示（复用 baseui/Tooltip 组件）。
 *
 * @module react/components/Hub/HubSideNav
 */

import React from 'react';
import type { HubFunc } from './hubTypes';
import { getString } from '../../utils/locale';
import { navGroups } from './hubCommands';
import { Tooltip } from '../ui/baseui/Tooltip';

const GROUPS = navGroups();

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
            {group.items.map(item => {
              const Icon = item.icon;
              const isActive = item.func === active;
              const labelText = getString(item.labelKey);
              return (
                <React.Fragment key={item.func}>
                  <Tooltip content={labelText}>
                    <button
                      type="button"
                      className={`hub-sidenav-item${isActive ? ' is-active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={labelText}
                      onClick={() => onChange(item.func)}
                    >
                      <Icon className="hub-sidenav-item-icon" />
                      <span className="hub-sidenav-item-label">{labelText}</span>
                      {/* badge 预留：当 HubCommand 增加 badge 字段时恢复渲染。
                          当前无项设置 badge，故不渲染以保持 DOM 精简。 */}
                    </button>
                  </Tooltip>
                </React.Fragment>
              );
            })}
          </div>
        ))}
      </nav>
    );
  }
