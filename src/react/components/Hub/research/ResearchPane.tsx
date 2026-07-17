/**
 * ResearchPane — Hub Research func 主区（view 路由）。
 *
 * 与 ResearchDashboard:447-487 的内容路由等价，但：
 * - 消费 useResearchHubContext（而非直接持有 state）
 * - view === 'new' 渲染 MethodSelector（Task 6）而非 NewResearchForm
 * - 不渲染 <main>（HubMainArea 已提供 hub-main + hub-content），用
 *   <div className="hub-research-pane"> 作样式 hook
 *
 * loading 早返回 spinner；notification 横幅 + dismissNotification。
 *
 * @module react/components/Hub/research
 */

import { useResearchHubContext } from './ResearchHubContext';
import { ActiveResearchView } from '../../Research/ActiveResearchView';
import { CompletedResearchView } from '../../Research/CompletedResearchView';
import { EmptyResearchState } from '../../Research/EmptyResearchState';
import { MethodSelector } from './MethodSelector';
import { getString } from '../../../utils/locale';
import { Icon } from '../../../utils/icons';

export function ResearchPane({ isActive = true }: { isActive?: boolean }): React.ReactElement {
  const {
    view,
    selectedId,
    selectedSession,
    progress,
    loading,
    notification,
    handleCancel,
    handleResume,
    handleDelete,
    handleRetry,
    handleCopy,
    handleExport,
    handleNewResearch,
    dismissNotification,
  } = useResearchHubContext();

  if (loading) {
    return <div className="leadero-spinner" style={{ margin: 'var(--space-4) auto' }} />;
  }

  return (
    <div className="hub-research-pane">
      {notification && (
        <div className={`hub-research-notification hub-research-notification-${notification.type}`}>
          <span>{notification.message}</span>
          <button
            type="button"
            className="hub-research-notification-close"
            onClick={dismissNotification}
            aria-label={getString('research-dash-notification-close')}
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      {view === 'empty' ? (
        <EmptyResearchState onStartNew={handleNewResearch} />
      ) : view === 'new' ? (
        <MethodSelector />
      ) : view === 'active' && selectedSession ? (
        <ActiveResearchView
          key={selectedSession.sessionId}
          session={selectedSession}
          isPaused={selectedSession.status === 'paused'}
          isActive={isActive}
          progress={progress}
          warnings={progress.warnings}
          onCancel={handleCancel}
          onResume={handleResume}
        />
      ) : view === 'active' && selectedId ? (
        // 刚 start，session 尚未持久化（research.start 是 fire-and-forget，
        // 首个 progress 事件要等 afterInit 的 pre-search 完成）。
        // 不能兜底到 EmptyResearchState —— 否则用户以为没启动。
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-4)' }}>
          <div className="leadero-spinner" />
          <span style={{ opacity: 0.65 }}>{getString('research-starting')}</span>
        </div>
      ) : view === 'completed' && selectedSession ? (
        <CompletedResearchView
          session={selectedSession}
          onCopy={handleCopy}
          onExport={handleExport}
          onDelete={() => handleDelete(selectedSession.sessionId)}
          onRetry={handleRetry}
        />
      ) : (
        <EmptyResearchState onStartNew={handleNewResearch} />
      )}
    </div>
  );
}
