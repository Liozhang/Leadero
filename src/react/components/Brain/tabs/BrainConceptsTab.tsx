import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { formatDate } from "../../../utils/format";
import { toErrorMessage } from "../../../utils/error";
import { useBrainDomains } from "../../../atoms/brain";
import type { HubFunc } from "../../Hub/hubTypes";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { Input } from "@/components/ui/input";
import Button from "@/components/ui/button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { TabBar } from "@/components/ui/tabs";
import {
  GridViewIconSvg,
  ListViewIconSvg,
  XIconSvg,
} from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import {
  brainRequest,
  DEFAULT_LEVEL,
  DEFAULT_TYPE,
  LEVEL_NAMES,
  LEVEL_TOOLTIPS,
} from "../shared";
import { CoverageHeatmap } from "./CoverageHeatmap";
import { useTypeName } from "../hooks/useTypeName";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import {
  ModalityBadge,
  EvidenceStrengthBar,
  UncertaintyIndicator,
} from "../ModalityBadge";

const PAGE_SIZE = 12;

/** Concepts Tab (merged Concept Browser + Content Manager): search, filter,
 *  browse (card / table), select, hide, export, and inspect concept detail. */
export function BrainConceptsTab({
  onSwitchFunc,
}: {
  onSwitchFunc?: (func: HubFunc, seed?: string) => void;
}): React.ReactElement {
  const getTypeName = useTypeName();
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("");
  const [filterItemId, setFilterItemId] = useState<number | undefined>(
    undefined,
  );
  const [filterCollectionId, setFilterCollectionId] = useState<
    number | undefined
  >(undefined);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<any[]>([]);
  const { domains } = useBrainDomains();
  const [processedItems, setProcessedItems] = useState<
    Array<{ id: number; title: string }>
  >([]);
  const [collections, setCollections] = useState<
    Array<{ id: number; name: string }>
  >([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [viewMode, setViewMode] = useState<"card" | "table">("card");
  const [showHidden, setShowHidden] = useState(false);
  const [detailTarget, setDetailTarget] = useState<any>(null);
  // 详情历史栈：relation 跳转 push 当前，后退 pop（旧 openDetail 直接覆盖无回溯）
  const [detailHistory, setDetailHistory] = useState<any[]>([]);
  const [detailData, setDetailData] = useState<any>(null);
  // 详情弹窗焦点管理由 Base UI Dialog modal 接管（focus trap + restore + Escape）。
  const [detailLoading, setDetailLoading] = useState(false);
  // 批量操作 loading + 错误反馈（原本静默吞错，用户不知道失败）
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const toast = useToast();

  const [loading, setLoading] = useState(false);

  const search = useCallback(
    async (
      q: string,
      d: string,
      p: number,
      fItemId?: number,
      fColId?: number,
      hidden?: boolean,
    ) => {
      setLoading(true);
      try {
        const filters: Record<string, any> = {};
        if (d) filters.domain = d;
        if (fItemId != null) filters.itemId = fItemId;
        if (fColId != null) filters.collectionId = fColId;
        if (hidden) filters.showHidden = true;
        const result = await brainRequest<{ items: any[]; total: number }>(
          "brain.searchKnowledge",
          {
            query: q,
            filters,
            page: p,
            pageSize: PAGE_SIZE,
          },
        );
        if (result) {
          setItems(result.items || []);
          setTotal(result.total || 0);
        }
      } catch (e: any) {
        toast.error(
          toErrorMessage(e) || getString("brain-insights-load-failed"),
        );
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    (async () => {
      // 三组筛选数据源并发拉取，各自独立 catch：单组失败只让对应下拉为空，
      // 不拖垮其他组。失败时 toast 提示用户筛选数据可能不全。
      try {
        const pi = await brainRequest<Array<{ id: number; title: string }>>(
          "brain.getProcessedItems",
        );
        if (Array.isArray(pi)) setProcessedItems(pi);
      } catch (e: any) {
        toast.error(toErrorMessage(e) || getString("brain-stats-load-failed"));
      }
      try {
        const c = await brainRequest<Array<{ id: number; name: string }>>(
          "brain.getCollections",
        );
        if (Array.isArray(c)) setCollections(c);
      } catch (e: any) {
        toast.error(toErrorMessage(e) || getString("brain-stats-load-failed"));
      }
    })();
  }, [toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      search(query, domain, page, filterItemId, filterCollectionId, showHidden);
    }, 300);
    return () => clearTimeout(timer);
  }, [
    query,
    domain,
    page,
    filterItemId,
    filterCollectionId,
    showHidden,
    search,
  ]);

  const totalPages = Math.ceil(total / PAGE_SIZE);

  const handleToggleHidden = async (id: number, hidden: boolean) => {
    try {
      const res = await brainRequest<{ success: boolean }>("brain.setHidden", {
        id,
        hidden,
      });
      if (res) {
        setItems((prev) =>
          prev.map((c) => (c.id === id ? { ...c, isHidden: hidden } : c)),
        );
      }
    } catch (e: any) {
      toast.error(toErrorMessage(e) || getString("brain-stats-load-failed"));
    }
  };

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const fetchDetail = async (concept: any) => {
    setDetailData(null);
    setDetailLoading(true);
    try {
      const result = await brainRequest<any>("brain.getConceptDetail", {
        id: concept.id,
      });
      if (result) setDetailData(result);
    } catch (e: any) {
      toast.error(toErrorMessage(e) || getString("brain-stats-load-failed"));
    }
    setDetailLoading(false);
  };

  const openDetail = async (concept: any) => {
    // push 当前到历史栈（relation 跳转时可后退回溯）
    if (detailTarget) setDetailHistory((h) => [...h, detailTarget]);
    setDetailTarget(concept);
    await fetchDetail(concept);
  };

  // 后退到上一个详情（relation 遍历回溯）
  const goBack = () => {
    if (detailHistory.length === 0) return;
    const prev = detailHistory[detailHistory.length - 1];
    setDetailHistory((h) => h.slice(0, -1));
    setDetailTarget(prev);
    void fetchDetail(prev);
  };

  const toggleAll = () => {
    if (selected.size === items.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((i) => i.id)));
    }
  };

  const deleteSelected = async () => {
    if (selected.size === 0) return;
    if (actionLoading) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await brainRequest<{ success: boolean }>(
        "brain.deleteKnowledge",
        { ids: Array.from(selected) },
      );
      if (res) {
        setSelected(new Set());
        search(
          query,
          domain,
          page,
          filterItemId,
          filterCollectionId,
          showHidden,
        );
      }
    } catch (e: any) {
      setActionError(toErrorMessage(e) || getString("brain-stats-load-failed"));
    } finally {
      setActionLoading(false);
    }
  };

  const exportSelected = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const ids = selected.size > 0 ? Array.from(selected) : undefined;
      const result = await brainRequest<any>("brain.exportKnowledge", {
        ids,
        format: "json",
      });
      if (result) {
        const dataStr =
          typeof result === "string" ? result : JSON.stringify(result, null, 2);
        const blob = new Blob([dataStr], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `brain-export-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (e: any) {
      setActionError(toErrorMessage(e) || getString("brain-stats-load-failed"));
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <>
      <div className="leadero-brain-content-header">
        <h2>{getString("brain-concepts-title")}</h2>
        <p>{getString("brain-concepts-desc")}</p>
      </div>

      <CoverageHeatmap />

      <div className="leadero-brain-search-bar">
        <Input
          className="leadero-brain-search-input"
          placeholder={getString("common-search-placeholder")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
        <Select
          className="leadero-brain-filter-select"
          value={domain}
          onChange={(v) => {
            setDomain(v);
            setPage(1);
          }}
          options={[
            { value: "", label: getString("brain-all-domains") },
            ...domains.map((d) => ({ value: d, label: d })),
          ]}
        />
        <SearchableSelect
          options={processedItems.map((item) => ({
            id: item.id,
            label: item.title,
          }))}
          value={filterItemId}
          onChange={(v) => {
            setFilterItemId(v as number | undefined);
            setFilterCollectionId(undefined);
            setPage(1);
          }}
          placeholder={getString("brain-filter-item")}
        />
        <SearchableSelect
          options={collections.map((c) => ({ id: c.id, label: c.name }))}
          value={filterCollectionId}
          onChange={(v) => {
            setFilterCollectionId(v as number | undefined);
            setFilterItemId(undefined);
            setPage(1);
          }}
          placeholder={getString("brain-filter-collection")}
        />
        <TabBar
          variant="pill"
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
          <Checkbox
            checked={showHidden}
            onChange={(v) => {
              setShowHidden(v);
              setPage(1);
            }}
          />
          {getString("brain-show-hidden")}
        </label>
      </div>
      {selected.size > 0 && (
        <div className="leadero-brain-cm-toolbar">
          <label className="leadero-brain-checkbox-label">
            <Checkbox
              checked={selected.size === items.length && items.length > 0}
              onChange={toggleAll}
            />
            {getString("brain-selected-count", { count: selected.size })}
          </label>
          <ConfirmButton
            variant="outline"
            size="md"
            className="danger"
            disabled={actionLoading}
            confirmMessage={getString("brain-remove-selected-confirm", {
              count: selected.size,
            })}
            confirmLabel={getString("brain-remove-selected")}
            cancelLabel={getString("btn-cancel")}
            onConfirm={deleteSelected}
          >
            {getString("brain-remove-selected")}
          </ConfirmButton>
          <Button
            size="default"
            variant="outline"
            disabled={actionLoading}
            onClick={exportSelected}
          >
            {getString("brain-export", { count: selected.size })}
          </Button>
          <span className="leadero-brain-flex-1" />
          <span className="leadero-brain-total-count">
            {getString("brain-total-count", { count: total })}
          </span>
        </div>
      )}
      {actionError && (
        <ErrorBanner
          message={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {loading ? (
        <EmptyState icon={<Spinner size={16} />} busy />
      ) : items.length === 0 ? (
        <EmptyState
          title={getString("brain-no-concepts")}
          desc={getString("brain-no-concepts-desc")}
        />
      ) : viewMode === "card" ? (
        /* ── Card View ── */
        <div className="leadero-brain-concept-grid">
          {items.map((c) => (
            <div
              key={c.id}
              className={`leadero-brain-concept-card ${c.isHidden ? "leadero-brain-concept-hidden" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => openDetail(c)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openDetail(c);
                }
              }}
            >
              <div
                className="leadero-brain-insights-close"
                onClick={(e) => e.stopPropagation()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
              >
                <Checkbox
                  checked={selected.has(c.id)}
                  onChange={() => toggleSelect(c.id)}
                />
              </div>
              <div className="leadero-brain-concept-header">
                <span className="leadero-brain-concept-name">{c.concept}</span>
                {c.confidence != null && (
                  <span
                    className="leadero-brain-concept-weight"
                    title={getString("brain-confidence")}
                  >
                    {c.confidence.toFixed(2)}
                  </span>
                )}
              </div>
              <div className="leadero-brain-concept-tags">
                <span
                  className={`leadero-brain-concept-level ${c.level || DEFAULT_LEVEL}`}
                  title={LEVEL_TOOLTIPS[c.level || DEFAULT_LEVEL] || c.level}
                >
                  {c.level || DEFAULT_LEVEL}
                </span>
                {(c as any).knowledgeType && (
                  <span
                    className={`leadero-brain-concept-type type-${(c as any).knowledgeType}`}
                    title={getTypeName((c as any).knowledgeType)}
                  >
                    {getTypeName((c as any).knowledgeType)}
                  </span>
                )}
                <ModalityBadge modality={(c as any).modality} />
                <UncertaintyIndicator score={(c as any).uncertaintyScore} />
              </div>
              {c.description && (
                <div className="leadero-brain-concept-desc">
                  {c.description}
                </div>
              )}
              <div className="leadero-brain-concept-meta">
                {c.domain && (
                  <span className="leadero-brain-concept-domain">
                    {c.domain}
                  </span>
                )}
                {c.sourceTitle && (
                  <span className="leadero-brain-concept-source">
                    {getString("common-source")}: {c.sourceTitle}
                  </span>
                )}
              </div>
              <div
                className="leadero-brain-concept-actions"
                onClick={(e) => e.stopPropagation()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
              >
                <Button
                  size="default"
                  variant="outline"
                  onClick={() => handleToggleHidden(c.id, !c.isHidden)}
                >
                  {c.isHidden
                    ? getString("brain-unhide")
                    : getString("common-hide")}
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* ── Table View ── */
        <>
          <div className="leadero-brain-cm-header">
            <span className="cmh-check">
              <Checkbox
                checked={selected.size === items.length && items.length > 0}
                onChange={toggleAll}
              />
            </span>
            <span className="cmh-name">{getString("brain-col-concept")}</span>
            <span className="cmh-domain">{getString("brain-col-domain")}</span>
            <span className="cmh-level">{getString("brain-col-level")}</span>
            <span className="cmh-type">{getString("brain-col-type")}</span>
          </div>
          <div className="leadero-brain-cm-list">
            {items.map((c) => (
              <div
                key={c.id}
                className={`leadero-brain-cm-row ${selected.has(c.id) ? "selected" : ""} ${c.isHidden ? "leadero-brain-concept-hidden" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => openDetail(c)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openDetail(c);
                  }
                }}
              >
                <Checkbox
                  checked={selected.has(c.id)}
                  onChange={() => toggleSelect(c.id)}
                  onClick={(e) => e.stopPropagation()}
                />
                <span className="cm-name">{c.concept}</span>
                <span className="cm-domain">{c.domain || "—"}</span>
                <span
                  className="cm-level"
                  title={LEVEL_TOOLTIPS[c.level || DEFAULT_LEVEL] || c.level}
                >
                  {c.level || DEFAULT_LEVEL}
                </span>
                <span
                  className={`cm-type type-${(c as any).knowledgeType || DEFAULT_TYPE}`}
                  title={getTypeName((c as any).knowledgeType || DEFAULT_TYPE)}
                >
                  {getTypeName((c as any).knowledgeType || DEFAULT_TYPE)}
                </span>
                <ModalityBadge modality={(c as any).modality} />
                <UncertaintyIndicator score={(c as any).uncertaintyScore} />
              </div>
            ))}
          </div>
        </>
      )}

      {totalPages > 1 && (
        <div className="leadero-pagination">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {getString("brain-prev-page")}
          </Button>
          <span className="leadero-pagination-info">
            {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            {getString("brain-next-page")}
          </Button>
        </div>
      )}

      {/* ── Concept Detail Dialog ── */}
      {detailTarget && (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) {
              setDetailTarget(null);
              setDetailData(null);
              setDetailHistory([]);
            }
          }}
          modal
        >
          <DialogContent
            className="leadero-brain-detail-dialog"
            ariaLabel={detailTarget.concept}
          >
            <div className="leadero-brain-row-between">
              <div className="flex flex-1 items-center gap-2">
                {detailHistory.length > 0 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={goBack}
                    tooltip={getString("common-back")}
                    aria-label={getString("common-back")}
                  >
                    ←
                  </Button>
                )}
                <h3>{detailTarget.concept}</h3>
              </div>
              <div className="flex items-center gap-2">
                {onSwitchFunc && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onSwitchFunc("research", detailTarget.concept)
                    }
                    tooltip={getString("hub-flow-open-in-research")}
                  >
                    {getString("hub-flow-open-in-research")}
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="leadero-brain-insights-tab"
                  onClick={() => {
                    setDetailTarget(null);
                    setDetailData(null);
                    setDetailHistory([]);
                  }}
                  tooltip={getString("btn-close")}
                >
                  <XIconSvg size={ICON.sm} />
                </Button>
              </div>
            </div>
            <div className="leadero-brain-concept-stats">
              <span
                className={`leadero-brain-concept-level ${detailTarget.level || DEFAULT_LEVEL}`}
              >
                {LEVEL_NAMES(detailTarget.level || DEFAULT_LEVEL)}
              </span>
              {(detailTarget as any).knowledgeType && (
                <span
                  className={`leadero-brain-concept-type type-${(detailTarget as any).knowledgeType}`}
                >
                  {getTypeName((detailTarget as any).knowledgeType)}
                </span>
              )}
              {detailTarget.domain && (
                <span className="leadero-brain-concept-domain">
                  {detailTarget.domain}
                </span>
              )}
              {detailTarget.confidence != null && (
                <span className="leadero-brain-concept-confidence">
                  {getString("brain-confidence")}{" "}
                  {(detailTarget.confidence * 100).toFixed(0)}%
                </span>
              )}
            </div>
            {detailTarget.description && (
              <p className="leadero-brain-detail-desc">
                {detailTarget.description}
              </p>
            )}
            {detailTarget.keywords?.length > 0 && (
              <div className="leadero-brain-detail-keywords-section">
                <span className="leadero-brain-label-secondary">
                  {getString("brain-detail-keywords")}:
                </span>
                {detailTarget.keywords.map((k: string) => (
                  <span
                    key={k}
                    className="leadero-brain-seed-chip leadero-brain-domain-tag"
                  >
                    {k}
                  </span>
                ))}
              </div>
            )}
            {detailTarget.createdAt && (
              <div className="leadero-brain-detail-date">
                {getString("brain-detail-created")}:{" "}
                {formatDate(detailTarget.createdAt)}
              </div>
            )}
            {detailLoading ? (
              <div className="leadero-brain-concept-center">
                <Spinner size={16} />
              </div>
            ) : detailData?.relations?.length > 0 ? (
              <div>
                <div className="leadero-brain-section-title">
                  {getString("brain-detail-relations")} (
                  {detailData.relations.length})
                </div>
                <div className="leadero-brain-relation-list">
                  {detailData.relations.map((r: any) => (
                    <div
                      key={r.id}
                      className="leadero-brain-relation-item"
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        openDetail({
                          id:
                            r.sourceId === detailTarget.id
                              ? r.targetId
                              : r.sourceId,
                          concept: r.conceptName,
                          level: r.conceptLevel,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openDetail({
                            id:
                              r.sourceId === detailTarget.id
                                ? r.targetId
                                : r.sourceId,
                            concept: r.conceptName,
                            level: r.conceptLevel,
                          });
                        }
                      }}
                    >
                      <span className="leadero-brain-relation-type">
                        {r.relationType?.replace(/_/g, " ")}
                      </span>
                      <span className="leadero-brain-relation-name">
                        {r.conceptName}
                      </span>
                      {r.conceptLevel && (
                        <span
                          className={`leadero-brain-concept-level ${r.conceptLevel} leadero-brain-text-2xs`}
                        >
                          {LEVEL_NAMES(r.conceptLevel)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              !detailLoading && (
                <EmptyState desc={getString("brain-detail-no-relations")} />
              )
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
