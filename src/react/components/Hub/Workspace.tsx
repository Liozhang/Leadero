/**
 * Workspace — Hub 的 AI 全功能工作台。
 *
 * 左侧 ChatSidebar（library 模式对话输入），右侧 DashboardPanel（根据 AI
 * 工具调用结果实时切换可视化）。两者共享同一 Hub iframe 的 bridge/
 * 核心：对话区固定 40%，DashboardPanel 通过自身 CSS 类控制 60% / 48px 折叠态。
 *
 * 定位：Workspace 是 AI 驱动的工作空间——可调用 Hub 的所有工具（图谱/搜索/
 * 概念/统计），在右侧 Dashboard 呈现可视化结果。会话按需落库（首条消息触发
 * MessageRepo 自动建行）并出现在 Chat 历史列表中——对话跨窗口连续是特性
 * 而非缺陷（2026-08-21 裁决，见 docs/discussion-workspace-fusion-plan）；
 * 空会话不落库。UI 侧为单会话态：挂载即新会话、关闭即换新，无会话列表。
 *
 * 不接 isActive prop：与其它 pane 不同，Workspace 无"切回刷新数据"需求——
 * 左侧 ChatSidebar 为单会话对话态、右侧 DashboardPanel 由 dashboardFocusAtom
 * 驱动，均不依赖 keep-alive 激活信号触发数据刷新。
 */
import React from 'react';
import { ChatSidebar } from '../Sidebar/ChatSidebar';
import { DashboardPanel } from './DashboardPanel';

export function Workspace(): React.ReactElement {
  return (
    <div className="hub-workspace">
      {/* 左侧：对话（固定 40%） */}
      <div className="hub-workspace-left">
        <ChatSidebar location="library" workspaceMode />
      </div>
      {/* 右侧：可视化 Dashboard（DashboardPanel 自身管理展开/折叠宽度） */}
      <DashboardPanel forceExpanded />
    </div>
  );
}
