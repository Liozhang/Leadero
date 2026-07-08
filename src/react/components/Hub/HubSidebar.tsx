import { getString } from '../../utils/locale';
import type { SidebarPane } from './hubTypes';

export function HubSidebar({ pane }: { pane: SidebarPane }): React.ReactElement | null {
  if (pane === null) return null;

  const titleKey: Record<Exclude<SidebarPane, null>, string> = {
    topic: 'hub-sidebar-topic',
    task: 'hub-sidebar-task',
    chat: 'hub-sidebar-chat',
    track: 'hub-tab-tracking',
    settings: 'hub-sidebar-settings',
  };

  return (
    <aside className={`hub-sidebar hub-sidebar-pane-${pane}`}>
      <div className="sb-head"><h3>{getString(titleKey[pane])}</h3></div>
      <div className="sb-list hub-sidebar-placeholder">
        <p className="hub-sidebar-todo">{getString('hub-placeholder-pending', { args: { name: getString(titleKey[pane]) } })}</p>
      </div>
    </aside>
  );
}
