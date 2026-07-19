/**
 * HomePane — Hub 落地仪表盘。
 *
 * 阶段 2（当前）：最小占位骨架，仅渲染欢迎语 + 快捷操作（跳转各视图）。
 * 不显示任何统计数据——统计卡需 hub.getHomeStats RPC（阶段 4 接入），
 * 在数据就绪前不造假数字。
 *
 * 阶段 4 将接入：统计卡（论文/概念/运行/token）、Today's focus（逾期域、
 * 活跃运行、新概念）等有真实 RPC 支撑的内容。
 *
 * @module react/components/Hub/HomePane
 */

import React from 'react';
import type { HubFunc } from './hubTypes';
import { getString } from '../../utils/locale';
import {
  ShareNetworkIconSvg,
  SearchIconSvg,
  FlaskIconSvg,
  RssIconSvg,
} from '../../utils/icons';
import type { FluentMessageId } from '../../../../typings/i10n';

interface QuickAction {
  func: HubFunc;
  labelKey: FluentMessageId;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

const QUICK_ACTIONS: QuickAction[] = [
  { func: 'graph', labelKey: 'hub-tab-graph', icon: ShareNetworkIconSvg },
  { func: 'search', labelKey: 'hub-tab-search', icon: SearchIconSvg },
  { func: 'research', labelKey: 'hub-tab-research', icon: FlaskIconSvg },
  { func: 'following', labelKey: 'hub-tab-following', icon: RssIconSvg },
];

export interface HomePaneProps {
  isActive?: boolean;
  onSwitchFunc?: (func: HubFunc) => void;
}

export function HomePane({ onSwitchFunc }: HomePaneProps): React.ReactElement {
  return (
    <div className="hub-home-pane">
      <section className="hub-home-hero">
        <div className="hub-home-hero-glow" aria-hidden="true" />
        <h1 className="hub-home-title">{getString('hub-home-welcome')}</h1>
        <p className="hub-home-sub">{getString('hub-home-welcome-sub')}</p>
      </section>

      <section className="hub-home-section">
        <h2 className="hub-home-section-title">{getString('hub-home-quick-actions')}</h2>
        <div className="hub-home-quickactions">
          {QUICK_ACTIONS.map(qa => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.func}
                type="button"
                className="hub-home-qa"
                onClick={() => onSwitchFunc?.(qa.func)}
              >
                <span className="hub-home-qa-icon">
                  <Icon className="hub-home-qa-icon-svg" />
                </span>
                <span className="hub-home-qa-label">{getString(qa.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
