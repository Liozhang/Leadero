/**
 * HubTopBar — 主区顶部栏（面包屑 + 搜索占位）。
 *
 * P0 阶段搜索框为纯视觉占位：点击后跳转到 search 视图（复用
 * onSwitchFunc），不实现真正的命令面板（⌘K 留待后续迭代）。
 *
 * 毛玻璃：背景用 --hub-backdrop-frost（克制使用，仅此处），叠在
 * --hub-bg-elev 半透明底色上，营造顶栏悬浮感。
 *
 * 注：不放置通知按钮——通知无后端，避免成为空头支票。设置入口由左导航
 * 的 settings 功能区承载（Phase 1 起迁移自 Zotero 偏好面板）。
 *
 * @module react/components/Hub/HubTopBar
 */

import React from 'react';
import type { HubFunc } from './hubTypes';
import { getString } from '../../utils/locale';
import { SearchIconSvg } from '../../utils/icons';
import type { FluentMessageId } from '../../../../typings/i10n';

const CRUMB_LABEL: Record<HubFunc, FluentMessageId> = {
  home: 'hub-tab-home',
  graph: 'hub-tab-graph',
  brain: 'hub-tab-brain',
  search: 'hub-tab-search',
  research: 'hub-tab-research',
  following: 'hub-tab-following',
  stats: 'hub-tab-stats',
  settings: 'hub-tab-settings',
};

export interface HubTopBarProps {
  /** 当前 func，用于渲染面包屑 */
  func: HubFunc;
  /** 搜索占位点击时跳转到的 func（P0：直接进 search） */
  onSearchClick: (f: HubFunc) => void;
}

export function HubTopBar({ func, onSearchClick }: HubTopBarProps): React.ReactElement {
  return (
    <header className="hub-topbar">
      <div className="hub-topbar-breadcrumb" aria-label={getString('hub-title')}>
        <span className="hub-topbar-crumb-root">{getString('hub-title')}</span>
        <span className="hub-topbar-crumb-sep" aria-hidden="true">/</span>
        <span className="hub-topbar-crumb-current">{getString(CRUMB_LABEL[func])}</span>
      </div>

      <button
        type="button"
        className="hub-topbar-search"
        onClick={() => onSearchClick('search')}
        aria-label={getString('hub-topbar-search-placeholder')}
      >
        <SearchIconSvg className="hub-topbar-search-icon" />
        <span className="hub-topbar-search-text">{getString('hub-topbar-search-placeholder')}</span>
      </button>
    </header>
  );
}
