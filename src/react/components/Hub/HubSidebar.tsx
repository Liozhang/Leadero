import type { SidebarPane } from "./hubTypes";
import { ResearchTaskList } from "./research/ResearchTaskList";

export function HubSidebar({
  pane,
}: {
  pane: SidebarPane;
}): React.ReactElement | null {
  if (pane === "task") {
    return (
      <aside className="hub-sidebar hub-sidebar-pane-task w-[var(--dash-nav-width)] shrink-0 flex flex-col min-h-0">
        <ResearchTaskList />
      </aside>
    );
  }
  return null;
}
