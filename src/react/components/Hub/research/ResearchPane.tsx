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

import { useEffect } from "react";
import { useResearchHubContext } from "./ResearchHubContext";
import { ActiveResearchView } from "../../Research/ActiveResearchView";
import { CompletedResearchView } from "../../Research/CompletedResearchView";
import { EmptyResearchState } from "../../Research/EmptyResearchState";
import { MethodSelector } from "./MethodSelector";
import { getString } from "../../../utils/locale";
import { PlusIconSvg } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import Banner from "@/components/ui/Banner";
import Button from "@/components/ui/button";
import { Spinner } from "@/components/ui/Spinner";
import EmptyState from "@/components/ui/EmptyState";

export function ResearchPane({
  isActive = true,
  seed,
  onConsumeSeed,
}: {
  isActive?: boolean;
  /** 跨 func 跳转携带的预填 seed（如 graph 节点 label），仅 view='new' 时消费 */
  seed?: string | null;
  onConsumeSeed?: () => void;
}): React.ReactElement {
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
    reload,
  } = useResearchHubContext();

  // seed 消费：跨 func 跳转（如 graph 节点 → research）携带的 seed。
  // 修复：原条件 `view === 'new'` 过严——用户若处于 active/completed 视图，seed 被静默
  // 丢弃。改为：seed 到来时若不在 new 视图，先 handleNewResearch() 切到 new（清 selectedId），
  // 待 view 变为 'new' 后下一轮 effect 再预填表单并清空 seed。
  useEffect(() => {
    if (!seed) return;
    if (view !== "new") {
      handleNewResearch();
      return;
    }
    if (onConsumeSeed) onConsumeSeed();
  }, [seed, view, onConsumeSeed, handleNewResearch]);

  if (loading) {
    return <EmptyState busy icon={<Spinner size={16} />} />;
  }

  return (
    <div className="hub-research-pane">
      {notification && (
        <Banner
          tone={notification.type}
          onDismiss={dismissNotification}
          onRetry={notification.type === "error" ? reload : undefined}
        >
          {notification.message}
        </Banner>
      )}

      {/* 常驻"新建研究"入口：active/completed/starting 视图下主区无新建入口，
          且窄屏（<768px）侧栏被隐藏（leadero-hub.css:95），唯一 + 按钮不可达。
          empty/new 视图已有各自入口，此处不重复渲染。 */}
      {view !== "empty" && view !== "new" && (
        <div className="hub-research-newbar">
          <Button
            variant="outline"
            size="sm"
            onClick={handleNewResearch}
            tooltip={getString("research-start-new")}
          >
            <PlusIconSvg size={ICON.sm} />
            {getString("research-start-new")}
          </Button>
        </div>
      )}

      {view === "empty" ? (
        <EmptyResearchState onStartNew={handleNewResearch} />
      ) : view === "new" ? (
        <MethodSelector initialQuestion={seed ?? undefined} />
      ) : view === "active" && selectedSession ? (
        <ActiveResearchView
          key={selectedSession.sessionId}
          session={selectedSession}
          isPaused={selectedSession.status === "paused"}
          isActive={isActive}
          progress={progress}
          warnings={progress.warnings}
          onCancel={handleCancel}
          onResume={handleResume}
        />
      ) : view === "active" && selectedId ? (
        // 刚 start，session 尚未持久化（research.start 是 fire-and-forget，
        // 首个 progress 事件要等 afterInit 的 pre-search 完成）。
        // 不能兜底到 EmptyResearchState —— 否则用户以为没启动。
        <div className="hub-research-starting">
          <Spinner size={16} />
          <span className="hub-research-starting-text">
            {getString("research-starting")}
          </span>
        </div>
      ) : view === "completed" && selectedSession ? (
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
