import { getString } from '../../utils/locale';
import type { SidebarPane } from './hubTypes';
import { ResearchTaskList } from './research/ResearchTaskList';

export function HubSidebar({ pane }: { pane: SidebarPane }): React.ReactElement | null {
  if (pane === null) return null;

  const titleKey: Record<Exclude<SidebarPane, null>, string> = {
    topic: 'hub-sidebar-topic',
    task: 'hub-sidebar-task',
    track: 'hub-tab-tracking',
  };

  return (
    <aside className={`hub-sidebar hub-sidebar-pane-${pane}`}>
      {pane === 'task' ? (
        <ResearchTaskList />
      ) : (
        <>
          <div className="sb-head"><h3>{getString(titleKey[pane])}</h3></div>
          <div className="sb-list hub-sidebar-placeholder">
            <p className="hub-sidebar-todo">{getString('hub-placeholder-pending', { args: { name: getString(titleKey[pane]) } })}</p>
          </div>
        </>
      )}
    </aside>
  );
}
