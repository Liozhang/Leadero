/**
 * HubTopBar — 主区顶部栏（面包屑 + ⌘K 命令面板触发器）。
 *
 * 搜索触发器唤起 CommandPalette（全局 overlay），不再是跳转到 search 视图的
 * 占位。⌘K 快捷键提示标注在触发器上。
 *
 * 顶栏使用不透明背景色（--hub-bg-elev），不再使用毛玻璃效果，避免后方内容被
 * 模糊导致整体视觉清晰度下降。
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
  workspace: 'hub-tab-workspace',
  automation: 'hub-tab-automation',
};

export interface HubTopBarProps {
  /** 当前 func，用于渲染面包屑 */
  func: HubFunc;
  /** 点击搜索触发器时唤起命令面板 */
  onOpenPalette: () => void;
  /** 是否显示面包屑（Workspace 等场景可隐藏以减少顶部冗余） */
  breadcrumb?: boolean;
}

export function HubTopBar({ func, onOpenPalette, breadcrumb = true }: HubTopBarProps): React.ReactElement {
  return (
    <header className="hub-topbar">
      {breadcrumb && (
        <div className="hub-topbar-breadcrumb" aria-label={getString('hub-title')}>
          <span className="hub-topbar-crumb-root">{getString('hub-title')}</span>
          <span className="hub-topbar-crumb-sep" aria-hidden="true">/</span>
          <span className="hub-topbar-crumb-current">{getString(CRUMB_LABEL[func])}</span>
        </div>
      )}

      <button
        type="button"
        className="hub-topbar-search"
        onClick={onOpenPalette}
        aria-label={getString('hub-palette-aria-label')}
      >
        <SearchIconSvg className="hub-topbar-search-icon" />
        <span className="hub-topbar-search-text">{getString('hub-topbar-search-placeholder')}</span>
        <kbd className="hub-topbar-search-kbd">{getString('hub-palette-shortcut-hint')}</kbd>
      </button>
    </header>
  );
}
