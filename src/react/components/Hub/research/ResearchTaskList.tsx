/**
 * ResearchTaskList — Hub Sidebar task pane content.
 *
 * Left-nav of the Hub Research pane. Renders header (+ button), filter tabs,
 * and the TaskCard list. All data/handlers come from useResearchHubContext
 * (the store lives at HubRoot via ResearchHubProvider, shared with ResearchPane).
 *
 * Structure reused from ResearchDashboard.tsx:406-445, but classes renamed to
 * the Hub sidebar namespace (sb-head / hub-research-* / sb-list). The sb-head
 * and sb-list classes are shared with other Hub sidebar panes (P1 Hub CSS);
 * hub-research-* classes are added in Task 7.
 */

import { getString } from '../../../utils/locale';
import { useResearchHubContext } from './ResearchHubContext';
import { TaskCard } from '../../Research/TaskCard';
import EmptyState from '../../ui/EmptyState';
import Button from '../../ui/Button';

const FILTER_TABS = [
  { id: 'all', labelKey: 'common-all' },
  { id: 'running', labelKey: 'research-filter-running' },
  { id: 'paused', labelKey: 'status-paused' },
  { id: 'completed', labelKey: 'status-completed' },
] as const;

export function ResearchTaskList(): React.ReactElement {
  const {
    filteredSessions,
    filter,
    setFilter,
    selectedId,
    handleTaskClick,
    handleDelete,
    handleNewResearch,
    loading,
  } = useResearchHubContext();

  return (
    <>
      <div className="sb-head">
        <h3>{getString('hub-sidebar-task')}</h3>
        <Button variant="solid" size="md" onClick={handleNewResearch} title={getString('research-start-new')}>
          +
        </Button>
      </div>
      <div className="hub-research-filters">
        {FILTER_TABS.map(tab => (
          <button
            key={tab.id}
            className={`hub-research-filter${filter === tab.id ? ' active' : ''}`}
            onClick={() => setFilter(tab.id)}
          >
            {getString(tab.labelKey)}
          </button>
        ))}
      </div>
      <div className="sb-list hub-research-tasks">
        {loading ? (
          <div className="leadero-spinner" style={{ margin: 'var(--space-4) auto' }} />
        ) : filteredSessions.length === 0 ? (
          <EmptyState desc={getString('research-no-sessions')} />
        ) : (
          filteredSessions.map(s => (
            <TaskCard
              key={s.sessionId}
              session={s}
              isSelected={selectedId === s.sessionId}
              onClick={() => handleTaskClick(s)}
              onDelete={() => handleDelete(s.sessionId)}
            />
          ))
        )}
      </div>
    </>
  );
}
