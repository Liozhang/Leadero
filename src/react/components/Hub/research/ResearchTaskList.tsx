/**
 * ResearchTaskList — Hub Sidebar task pane content.
 *
 * Left-nav of the Hub Research pane. Renders header (+ button) and the
 * TaskCard list. All data/handlers come from useResearchHubContext
 * (the store lives at HubRoot via ResearchHubProvider, shared with ResearchPane).
 *
 * Structure reused from ResearchDashboard.tsx:406-445, but classes renamed to
 * the Hub sidebar namespace (sb-head / hub-research-* / sb-list). The sb-head
 * and sb-list classes are shared with other Hub sidebar panes (P1 Hub CSS);
 * hub-research-* classes are added in Task 7.
 */

import { getString } from "../../../utils/locale";
import { useResearchHubContext } from "./ResearchHubContext";
import { TaskCard } from "../../Research/TaskCard";
import Button from "@/components/ui/button";
import { PlusIconSvg } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";

export function ResearchTaskList(): React.ReactElement {
  const {
    sessions,
    selectedId,
    handleTaskClick,
    handleDelete,
    handleNewResearch,
    loading,
  } = useResearchHubContext();

  return (
    <>
      <div className="sb-head">
        <h3>{getString("hub-sidebar-task")}</h3>
        <Button
          variant="secondary"
          size="icon"
          onClick={handleNewResearch}
          tooltip={getString("research-start-new")}
          aria-label={getString("research-start-new")}
        >
          <PlusIconSvg size={ICON.md} />
        </Button>
      </div>
      <div className="sb-list hub-research-tasks">
        {loading ? (
          /* D18: 骨架占位条替代裸 spinner，更贴近最终列表形态、减少布局跳动 */
          <>
            <div className="hub-skeleton-row" />
            <div className="hub-skeleton-row" />
            <div className="hub-skeleton-row" />
          </>
        ) : sessions.length ===
          0 /* 空状态不渲染 EmptyState：主区的 EmptyResearchState 已是唯一引导，
           * 这里只保留 sb-head 的 + 按钮作为入口，避免双空状态冗余。 */ ? null : (
          sessions.map((s) => (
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
