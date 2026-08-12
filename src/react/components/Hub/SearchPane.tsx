/**
 * SearchPane — Hub 搜索功能区，2 个平级 tab。
 *
 * Tabs: 语义检索（UnifiedSearchPanel，内含 search/similar/duplicates 三种
 * mode 的切换）/ 文献搜索（LiteratureSearchDashboard）。
 *
 * Onboarding card 与 error banner 仍在此处根据 hook 状态统一渲染，
 * UnifiedSearchPanel 仅负责检索交互本身。
 */
import React, { useState } from "react";
import { getString } from "../../utils/locale";
import ErrorBanner from "@/components/ui/ErrorBanner";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { TabBar } from "@/components/ui/tabs";
import { UnifiedSearchPanel } from "../Semantic/UnifiedSearchPanel";
import { useSemanticSearchState } from "../Semantic/useSemanticSearchState";
import { LiteratureSearchDashboard } from "../LiteratureSearch/LiteratureSearchDashboard";
import { useKeepAlive } from "../../hooks/useKeepAlive";
import { JournalSearchDashboard } from "../JournalSearch/JournalSearchDashboard";
import Button from "@/components/ui/button";
import {
  SearchIconSvg,
  FileTextIconSvg,
  NewspaperIconSvg,
} from "../../utils/icons";

type SearchPaneTabId = "semantic" | "literature" | "journal";

const SEARCH_PANE_TABS: {
  id: SearchPaneTabId;
  labelKey: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}[] = [
  { id: "semantic", labelKey: "semantic-tab-search", icon: SearchIconSvg },
  {
    id: "literature",
    labelKey: "hub-search-mode-literature",
    icon: FileTextIconSvg,
  },
  {
    id: "journal",
    labelKey: "hub-search-mode-journal",
    icon: NewspaperIconSvg,
  },
];

export function SearchPane({
  isActive = true,
}: {
  isActive?: boolean;
}): React.ReactElement {
  const [activeTab, setActiveTab] = useState<SearchPaneTabId>("semantic");
  const s = useSemanticSearchState(isActive);

  // keep-alive：子 tab lazy mount + display 切换，避免切换 tab 丢失状态
  // （尤其 LiteratureSearchDashboard 的搜索结果/选中项/导入进度等本地 state）
  // mounted Set + effect 由 useKeepAlive hook 统一提供。
  const { mounted } = useKeepAlive<SearchPaneTabId>(activeTab);

  const isSemanticTab = activeTab === "semantic";

  // slot: keep-alive wrapper. selfScroll=true for sub-tabs that manage their own
  // scroll skeleton (literature) — clears the default slot padding/overflow.
  const slot = (
    active: boolean,
    children: React.ReactNode,
    selfScroll = false,
  ) => (
    <div
      className={`hub-search-slot${selfScroll ? " is-self-scroll" : ""}${active ? "" : " hidden"}`}
    >
      {children}
    </div>
  );

  return (
    <ErrorBoundary>
      <div className="hub-search-pane">
        <TabBar
          variant="underline"
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as SearchPaneTabId)}
          tabs={SEARCH_PANE_TABS.map((t) => ({
            id: t.id,
            label: getString(t.labelKey),
            icon: t.icon,
          }))}
          className="hub-search-tabs"
          ariaLabel={getString("semantic-tab-search")}
        />

        {/* Error banner — only for the semantic tab */}
        {isSemanticTab && s.error && (
          <ErrorBanner message={s.error} onDismiss={() => s.setError(null)} />
        )}

        {/* Onboarding card — only for the semantic tab when index is empty */}
        {isSemanticTab &&
          s.indexStatus &&
          s.indexStatus.metadataCount === 0 &&
          s.indexStatus.chunkCount === 0 &&
          !s.isBuilding &&
          !s.isScanning && (
            <div className="semantic-onboarding-card">
              <div className="semantic-onboarding-title">
                {getString("semantic-onboarding-title")}
              </div>
              <div className="semantic-onboarding-desc">
                {getString("semantic-onboarding-desc")}
              </div>
              <Button
                variant="default"
                size="default"
                onClick={() => {
                  s.handleBuildIndex();
                }}
              >
                {getString("semantic-build-index")}
              </Button>
            </div>
          )}

        {/* Tab content — keep-alive（lazy mount + display 切换）保留各 tab 状态 */}
        {mounted.has("semantic") &&
          slot(activeTab === "semantic", <UnifiedSearchPanel state={s} />)}
        {mounted.has("literature") &&
          slot(activeTab === "literature", <LiteratureSearchDashboard />, true)}
        {mounted.has("journal") &&
          slot(activeTab === "journal", <JournalSearchDashboard />, true)}
      </div>
    </ErrorBoundary>
  );
}
