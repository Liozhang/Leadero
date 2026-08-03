/**
 * ChatDashboard — Chat func 的 Dashboard 布局。
 *
 * 左侧 ChatSidebar（library 模式对话），右侧 DashboardPanel（根据 AI
 * 工具调用结果实时切换可视化）。两者共享同一 Hub iframe 的 bridge/
 * store/provider。
 *
 * 布局：左右可拖拽分隔（未来），当前固定 40/60。
 */
import React from 'react';
import { ChatSidebar } from '../Sidebar/ChatSidebar';
import { DashboardPanel } from './DashboardPanel';
import { getString } from '../../utils/locale';

export function ChatDashboard(): React.ReactElement {
  return (
    <div className="hub-chat-dashboard">
      {/* 左侧：对话 */}
      <div className="hub-chat-dashboard-left">
        <ChatSidebar location="library" />
      </div>
      {/* 右侧：可视化 Dashboard */}
      <div className="hub-chat-dashboard-right">
        <DashboardPanel />
      </div>
    </div>
  );
}
