import { Card } from "@/components/ui/card";
import React, { useState } from "react";
import { getString } from "../../../utils/locale";
import type { HubFunc } from "../../Hub/hubTypes";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Toggle } from "@/components/ui/switch";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { SearchInput } from "@/components/ui/SearchInput";
import Button from "@/components/ui/button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { TabBar } from "@/components/ui/tabs";
import {
  GridViewIconSvg,
  ListViewIconSvg,
} from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import {
  DEFAULT_LEVEL,
  DEFAULT_TYPE,
  LEVEL_TOOLTIPS,
} from "../shared";
import { CoverageHeatmap } from "./CoverageHeatmap";
import { useTypeName } from "../hooks/useTypeName";
import EmptyState from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { Spinner } from "@/components/ui/Spinner";
import { ModalityBadge, UncertaintyIndicator } from "../ModalityBadge";
import { useConceptBrowser } from "./useConceptBrowser";
import { ConceptDetailDialog } from "./ConceptDetailDialog";

/** Concepts Tab (merged Concept Browser + Content Manager): search, filter,
 *  browse (card / table), select, hide, export, and inspect concept detail.
 *
 *  状态与动作在 useConceptBrowser；详情弹窗在 ConceptDetailDialog；
 *  本文件只做筛选区/批量工具栏/卡片与表格视图/分页组装。 */
export function BrainConceptsTab({
  onSwitchFunc,
}: {
  onSwitchFunc?: (func: HubFunc, seed?: string) => void;
}): React.ReactElement {
  const getTypeName = useTypeName();
  const [viewMode, setViewMode] = useState<"card" | "table">("card");
  const c = useConceptBrowser();

  return (
    <>
      {/* 搜索区两行结构：主行=搜索+条目/分类下拉；次行=领域+视图+显示隐藏。
          原单容器 flex-wrap 六控件随机断行（显示隐藏常被挤到孤行）。 */}
      <div className="leadero-brain-search-bar">
        <div className="leadero-brain-filter-row">
          <SearchInput
            className="leadero-brain-filter-search"
            placeholder={getString("common-search-placeholder")}
            value={c.query}
            onChange={(e) => {
              c.setQuery(e.target.value);
              c.setPage(1);
            }}
          />
          <SearchableSelect
            className="leadero-brain-filter-combo"
            options={c.processedItems.map((item) => ({
              id: item.id,
              label: item.title,
            }))}
            value={c.filterItemId}
            onChange={(v) => {
              c.setFilterItemId(typeof v === "number" ? v : undefined);
              c.setFilterCollectionId(undefined);
              c.setPage(1);
            }}
            placeholder={getString("brain-filter-item")}
          />
          <SearchableSelect
            className="leadero-brain-filter-combo"
            options={c.collections.map((col) => ({ id: col.id, label: col.name }))}
            value={c.filterCollectionId}
            onChange={(v) => {
              c.setFilterCollectionId(typeof v === "number" ? v : undefined);
              c.setFilterItemId(undefined);
              c.setPage(1);
            }}
            placeholder={getString("brain-filter-collection")}
          />
        </div>
        <div className="leadero-brain-filter-row">
          <Select
            className="leadero-brain-filter-domain"
            size="default"
            value={c.domain}
            onChange={(v) => {
              c.setDomain(v);
              c.setPage(1);
            }}
            options={[
              { value: "", label: getString("brain-all-domains") },
              ...c.domains.map((d) => ({ value: d, label: d })),
            ]}
          />
          <TabBar
            activeId={viewMode}
            onChange={(id) => setViewMode(id as "card" | "table")}
            tabs={[
              {
                id: "card",
                label: <GridViewIconSvg size={ICON.sm} />,
                icon: undefined,
              },
              {
                id: "table",
                label: <ListViewIconSvg size={ICON.sm} />,
                icon: undefined,
              },
            ]}
            ariaLabel={getString("brain-view-card")}
          />
          <label className="leadero-brain-checkbox-label leadero-brain-show-hidden-toggle">
            <Toggle
              checked={c.showHidden}
              onChange={(v) => {
                c.setShowHidden(v);
                c.setPage(1);
              }}
              ariaLabel={getString("brain-show-hidden")}
            />
            {getString("brain-show-hidden")}
          </label>
        </div>
      </div>
      {c.selected.size > 0 && (
        <div className="leadero-brain-cm-toolbar">
          <label className="leadero-brain-checkbox-label">
            <Checkbox
              checked={c.selected.size === c.items.length && c.items.length > 0}
              onChange={c.toggleAll}
            />
            {getString("brain-selected-count", { count: c.selected.size })}
          </label>
          <ConfirmButton
            variant="solid"
            size="md"
            tone="danger"
            disabled={c.actionLoading}
            confirmMessage={getString("brain-remove-selected-confirm", {
              count: c.selected.size,
            })}
            confirmLabel={getString("brain-remove-selected")}
            cancelLabel={getString("btn-cancel")}
            onConfirm={c.deleteSelected}
          >
            {getString("brain-remove-selected")}
          </ConfirmButton>
          <Button
            size="default"
            variant="outline"
            disabled={c.actionLoading}
            onClick={c.exportSelected}
          >
            {getString("brain-export", { count: c.selected.size })}
          </Button>
          <span className="leadero-brain-flex-1" />
          <span className="leadero-brain-total-count">
            {getString("brain-total-count", { count: c.total })}
          </span>
        </div>
      )}
      {c.actionError && (
        <ErrorBanner
          message={c.actionError}
          onDismiss={() => c.setActionError(null)}
        />
      )}

      {c.loading ? (
        <LoadingState />
      ) : c.items.length === 0 ? (
        <EmptyState
          title={getString("brain-no-concepts")}
          desc={getString("brain-no-concepts-desc")}
        />
      ) : (
        /* ── View switch wrapper (card ↔ table) ── */
        <div key={viewMode} className="leadero-brain-view-switch">
          {viewMode === "card" ? (
            /* ── Card View ── */
            <div className="leadero-brain-concept-grid">
              {c.items.map((item) => (
                <Card
                  key={item.id}
                  className={`leadero-brain-concept-card ${item.isHidden ? "leadero-brain-concept-hidden" : ""}`}
                >
                  {/* v1.52 二轮：勾选框移头行左端（原绝对右上与置信 pill 重叠——审计 P1） */}
                  <div className="leadero-brain-concept-header">
                    <span onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={c.selected.has(item.id)}
                        onChange={() => c.toggleSelect(item.id)}
                      />
                    </span>
                    <Button
                      variant="ghost"
                      className="leadero-brain-concept-name-btn"
                      onClick={() => c.openDetail(item)}
                    >
                      {item.concept}
                    </Button>
                    {item.confidence != null && (
                      <span
                        className="leadero-brain-concept-weight"
                        title={getString("brain-confidence")}
                      >
                        {item.confidence.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div className="leadero-brain-concept-tags">
                    <span
                      className={`leadero-brain-concept-level ${item.level || DEFAULT_LEVEL}`}
                      title={LEVEL_TOOLTIPS[item.level || DEFAULT_LEVEL] || item.level}
                    >
                      {item.level || DEFAULT_LEVEL}
                    </span>
                    {item.knowledgeType && (
                      <span
                        className={`leadero-brain-concept-type type-${item.knowledgeType}`}
                        title={getTypeName(item.knowledgeType)}
                      >
                        {getTypeName(item.knowledgeType)}
                      </span>
                    )}
                    <ModalityBadge modality={item.modality} />
                    <UncertaintyIndicator score={item.uncertaintyScore} />
                  </div>
                  {item.description && (
                    <div className="leadero-brain-concept-desc">
                      {item.description}
                    </div>
                  )}
                  <div className="leadero-brain-concept-meta">
                    {item.domain && (
                      <span className="leadero-brain-concept-domain">
                        {item.domain}
                      </span>
                    )}
                    {item.sourceTitle && (
                      <span className="leadero-brain-concept-source">
                        {getString("common-source")}: {item.sourceTitle}
                      </span>
                    )}
                  </div>
                  <div
                    className="leadero-brain-concept-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      size="default"
                      variant="ghost"
                      onClick={() => c.handleToggleHidden(item.id, !item.isHidden)}
                    >
                      {item.isHidden
                        ? getString("brain-unhide")
                        : getString("common-hide")}
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            /* ── Table View ── */
            <>
              <div className="leadero-brain-cm-header">
                <span className="cmh-check">
                  <Checkbox
                    checked={c.selected.size === c.items.length && c.items.length > 0}
                    onChange={c.toggleAll}
                  />
                </span>
                <span className="cmh-name">{getString("brain-col-concept")}</span>
                <span className="cmh-domain">{getString("brain-col-domain")}</span>
                <span className="cmh-level">{getString("brain-col-level")}</span>
                <span className="cmh-type">{getString("brain-col-type")}</span>
                <span className="cmh-modality">{getString("brain-col-modality")}</span>
                <span className="cmh-uncertainty">{getString("brain-col-uncertainty")}</span>
              </div>
              <div className="leadero-brain-cm-list">
                {c.items.map((item) => (
                  <div
                    key={item.id}
                    className={`leadero-brain-cm-row ${c.selected.has(item.id) ? "selected" : ""} ${item.isHidden ? "leadero-brain-concept-hidden" : ""}`}
                  >
                    <Checkbox
                      checked={c.selected.has(item.id)}
                      onChange={() => c.toggleSelect(item.id)}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <Button
                      variant="ghost"
                      className="leadero-brain-concept-name-btn cm-name-btn flex-1"
                      onClick={() => c.openDetail(item)}
                    >
                      {item.concept}
                    </Button>
                    <span className="cm-domain">{item.domain || "—"}</span>
                    <span
                      className="cm-level"
                      title={LEVEL_TOOLTIPS[item.level || DEFAULT_LEVEL] || item.level}
                    >
                      {item.level || DEFAULT_LEVEL}
                    </span>
                    <span
                      className={`cm-type type-${item.knowledgeType || DEFAULT_TYPE}`}
                      title={getTypeName(item.knowledgeType || DEFAULT_TYPE)}
                    >
                      {getTypeName(item.knowledgeType || DEFAULT_TYPE)}
                    </span>
                    <span className="cm-modality">
                      <ModalityBadge modality={item.modality} />
                    </span>
                    <span className="cm-uncertainty">
                      <UncertaintyIndicator score={item.uncertaintyScore} />
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {c.totalPages > 1 && (
        <div className="leadero-pagination">
          <Button
            variant="outline"
            size="sm"
            disabled={c.page <= 1}
            onClick={() => c.setPage((p) => p - 1)}
          >
            {getString("brain-prev-page")}
          </Button>
          <span className="leadero-pagination-info">
            {c.page} / {c.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={c.page >= c.totalPages}
            onClick={() => c.setPage((p) => p + 1)}
          >
            {getString("brain-next-page")}
          </Button>
        </div>
      )}

      {c.detailTarget && (
        <ConceptDetailDialog
          target={c.detailTarget}
          data={c.detailData}
          loading={c.detailLoading}
          hasHistory={c.detailHistory.length > 0}
          onGoBack={c.goBack}
          onClose={c.closeDetail}
          onOpenRelation={(concept) => void c.openDetail(concept)}
          onSwitchFunc={onSwitchFunc}
          getTypeName={getTypeName}
        />
      )}
    </>
  );
}
