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
import { KT_CHIPS, LEVEL_CHIPS } from "../../Hub/graph/graphFilterConstants";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useConceptBrowser } from "./useConceptBrowser";
import { ConceptDetailDialog } from "./ConceptDetailDialog";

/** Brain 域 Level chip 色点：--brain-dot-L* 蓝亮度阶梯（与本页卡片 L 标签、
 *  活动流圆点同族）。LEVEL_CHIPS 自带的是 Graph 图例色 --level-L*（红橙蓝紫青），
 *  与 KT 六色相邻排布时跨组撞色（红=Problem 也是 L1、紫=Theory 也是 L4，
 *  2026-08-25 截图审计），故本页覆盖；Graph 筛选弹窗继续用原 dot 作节点图例。 */
const BRAIN_LEVEL_DOTS: Record<string, string> = {
  L1: "var(--brain-dot-L1)",
  L2: "var(--brain-dot-L2)",
  L3: "var(--brain-dot-L3)",
  L4: "var(--brain-dot-L4)",
  L5: "var(--brain-dot-L5)",
};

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

  /* 真空库判定（2026-08-25 审计）：无任何筛选生效且计数为 0 → 收起整个筛选区。
     空列表上 17 个可交互控件全是死重，让空态引导独占首屏；筛选生效时保留
     控制区（用户需要看清并清除条件）。total 是过滤后计数，故必须叠加
     「无筛选」守卫才能证明库本身为空。 */
  const noFiltersActive =
    !c.query &&
    !c.domain &&
    c.filterItemId == null &&
    c.filterCollectionId == null &&
    c.filterTypes.length === 0 &&
    c.filterLevels.length === 0;
  const libraryEmpty = noFiltersActive && c.total === 0 && !c.loading;

  return (
    <>
      {/* 搜索区两行结构：主行=搜索+条目/分类下拉；次行=领域+视图+显示隐藏。
          原单容器 flex-wrap 六控件随机断行（显示隐藏常被挤到孤行）。 */}
      {!libraryEmpty && (
        <div className="leadero-brain-search-bar">
        <div className="leadero-brain-filter-row leadero-brain-filter-row--main">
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
            inputClassName="w-full"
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
            inputClassName="w-full"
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
          {/* v1.63 批2-G2：卡/表视图切换对齐原型 .icon-btn.on 制式——
              选中 = ink 实底白图标（Button default），未选 = ghost 透明；
              原 TabBar 塞图标只有细下划线指示，截图审计「几乎分不出选中」。 */}
          <div
            className="leadero-brain-view-toggle"
            role="group"
            aria-label={getString("brain-view-card")}
          >
            <Button
              variant={viewMode === "card" ? "default" : "ghost"}
              size="icon"
              aria-pressed={viewMode === "card"}
              onClick={() => setViewMode("card")}
              ariaLabel={getString("brain-view-card")}
              icon={<GridViewIconSvg size={ICON.sm} />}
            />
            <Button
              variant={viewMode === "table" ? "default" : "ghost"}
              size="icon"
              aria-pressed={viewMode === "table"}
              onClick={() => setViewMode("table")}
              ariaLabel={getString("brain-view-table")}
              icon={<ListViewIconSvg size={ICON.sm} />}
            />
          </div>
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
        {/* v1.53 2026-08-24：KT/LEVEL 色点 chip 筛选（对齐 Graph 图层筛选语言，
            复用 graphFilterConstants + filter ToggleGroup；补齐 Concepts 同维度筛选缺口） */}
        <div className="leadero-brain-filter-row leadero-brain-filter-row--chips">
          <div className="leadero-brain-chip-group">
            <span className="leadero-brain-chip-group-label">
              {getString("brain-col-type")}
            </span>
            <ToggleGroup
              variant="filter"
              multiple
              value={c.filterTypes}
              onValueChange={(vals) => {
                c.setFilterTypes((prev) => {
                  let next = prev;
                  for (const v of vals) {
                    next = next.includes(v)
                      ? next.filter((x) => x !== v)
                      : [...next, v];
                  }
                  return next;
                });
                c.setPage(1);
              }}
            >
              {KT_CHIPS.map((k) => (
                <ToggleGroupItem key={k.value} value={k.value} dotColor={k.dot}>
                  {getString(k.labelKey)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="leadero-brain-chip-group">
            <span className="leadero-brain-chip-group-label">
              {getString("brain-col-level")}
            </span>
            <ToggleGroup
              variant="filter"
              multiple
              value={c.filterLevels}
              onValueChange={(vals) => {
                c.setFilterLevels((prev) => {
                  let next = prev;
                  for (const v of vals) {
                    next = next.includes(v)
                      ? next.filter((x) => x !== v)
                      : [...next, v];
                  }
                  return next;
                });
                c.setPage(1);
              }}
            >
              {LEVEL_CHIPS.map((k) => (
                <ToggleGroupItem
                  key={k.value}
                  value={k.value}
                  dotColor={BRAIN_LEVEL_DOTS[k.value] ?? k.dot}
                >
                  {getString(k.labelKey)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
        </div>
      )}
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
        /* 空态分两支（2026-08-25 审计）：真空库=收起筛选区+积累引导独占首屏；
           筛后为空=保留筛选区，「No Concepts Yet」在此场景是误导（库不为空）。 */
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
          {libraryEmpty ? (
            <EmptyState
              title={getString("brain-no-concepts")}
              desc={getString("brain-no-concepts-desc")}
            />
          ) : (
            <EmptyState
              title={getString("brain-no-concepts-filtered")}
              desc={getString("brain-no-concepts-filtered-desc")}
            />
          )}
        </div>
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
                    <Checkbox
                      checked={c.selected.has(item.id)}
                      onChange={() => c.toggleSelect(item.id)}
                    />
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
                  {/* stopPropagation 已随卡片 onClick 一起退役（卡不可点，v1.53 审计 P2） */}
                  <div className="leadero-brain-concept-actions">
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
