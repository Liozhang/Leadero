/**
 * SearchPane — Hub 搜索功能区，单页双视图（hub-redesign 基线形态）。
 *
 * 页头（文献检索 + 副标题）之下一个 pill seg 切换两个 keep-alive 视图：
 *
 *   - 文献（默认）: LiteratureSearchPage —— 一个输入框全域并联（库内语义
 *     + 外部数据库并行，DOI 去重后混合列表），引擎状态条逐路结算；
 *   - 期刊: JournalSearchDashboard —— 期刊对象域（指标/发现/我的库），
 *     自持输入行与三模式，不并入文献混合流。
 *
 * keep-alive（lazy mount + display 切换）保留两视图各自的检索结果/勾选/
 * 导入进度等本地 state（useKeepAlive 统一提供 mounted Set + effect）。
 */
import React, { useState } from "react";
import { getString } from "../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { TabBar } from "@/components/ui/tabs";
import { useKeepAlive } from "../../hooks/useKeepAlive";
import { LiteratureSearchPage } from "./search/LiteratureSearchPage";
import { JournalSearchDashboard } from "../JournalSearch/JournalSearchDashboard";
import {
  SearchIconSvg,
  NewspaperIconSvg,
} from "../../utils/icons";

type SearchPaneViewId = "literature" | "journal";

const SEARCH_PANE_VIEWS: {
  id: SearchPaneViewId;
  labelKey: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}[] = [
  { id: "literature", labelKey: "hub-search-seg-literature", icon: SearchIconSvg },
  {
    id: "journal",
    labelKey: "hub-search-seg-journal",
    icon: NewspaperIconSvg,
  },
];

export function SearchPane({
  isActive = true,
}: {
  isActive?: boolean;
}): React.ReactElement {
  const [activeView, setActiveView] = useState<SearchPaneViewId>("literature");

  // keep-alive：子视图 lazy mount + display 切换，避免切换视图丢失状态
  // （文献页的混合结果/勾选/导入进度与期刊页的指标卡/列表均本地持有）。
  const { mounted } = useKeepAlive<SearchPaneViewId>(activeView);

  // slot: keep-alive wrapper. selfScroll=true —— 两视图均自带完整 scroll
  // 骨架（页级 flex column + 结果列表区滚动），slot 只负责显隐切换。
  const slot = (active: boolean, children: React.ReactNode) => (
    <div
      className={`hub-search-slot is-self-scroll${active ? "" : " hidden"}`}
    >
      {children}
    </div>
  );

  return (
    <ErrorBoundary>
      <div className="hub-search-pane">
        {/* 页头（基线：每页 h1 + 副标题；透明无卡片） */}
        <section className="hub-search-header">
          <h1 className="hub-search-title">
            {getString("hub-search-page-title")}
          </h1>
          <p className="hub-search-sub">{getString("hub-search-page-sub")}</p>
        </section>

        {/* 视图切换（控制面 pill） */}
        <TabBar
          variant="pill"
          activeId={activeView}
          onChange={(id) => setActiveView(id as SearchPaneViewId)}
          tabs={SEARCH_PANE_VIEWS.map((v) => ({
            id: v.id,
            label: getString(v.labelKey),
            icon: v.icon,
          }))}
          className="hub-search-seg"
          ariaLabel={getString("hub-search-page-title")}
        />

        {/* View content — keep-alive（lazy mount + display 切换）保留各视图状态 */}
        {mounted.has("literature") &&
          slot(
            activeView === "literature",
            <LiteratureSearchPage isActive={isActive} />,
          )}
        {mounted.has("journal") &&
          slot(activeView === "journal", <JournalSearchDashboard />)}
      </div>
    </ErrorBoundary>
  );
}
