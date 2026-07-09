import { getString } from '../../utils/locale';
import type { SidebarPane } from './hubTypes';
import { ResearchTaskList } from './research/ResearchTaskList';
import { DomainSidebar } from './DomainSidebar';

export function HubSidebar({
  pane,
  selectedDomainId,
  onSelectDomain,
}: {
  pane: SidebarPane;
  selectedDomainId: string | null;
  onSelectDomain: (id: string) => void;
}): React.ReactElement | null {
  if (pane === null) return null;
  if (pane === 'task') {
    return (
      <aside className="hub-sidebar hub-sidebar-pane-task">
        <ResearchTaskList />
      </aside>
    );
  }
  if (pane === 'topic') {
    return (
      <aside className="hub-sidebar hub-sidebar-pane-topic">
        <DomainSidebar selectedDomainId={selectedDomainId} onSelect={onSelectDomain} />
      </aside>
    );
  }
  // pane === 'track'：tracking 侧栏，保留占位（P5 未涉及）。
  return (
    <aside className="hub-sidebar hub-sidebar-pane-track">
      <div className="sb-head"><h3>{getString('hub-tab-tracking')}</h3></div>
      <div className="sb-list hub-sidebar-placeholder">
        <p className="hub-sidebar-todo">{getString('hub-placeholder-pending', { args: { name: getString('hub-tab-tracking') } })}</p>
      </div>
    </aside>
  );
}
