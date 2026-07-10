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
  return null;
}
