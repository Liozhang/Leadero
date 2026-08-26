/**
 * useConceptBrowser — Brain Concepts Tab 的状态与动作 hook。
 *
 * 承载：检索（300ms 防抖 + 分页）、筛选数据源（已处理条目/集合）、
 * 选择集、显示隐藏切换、批量删除/导出、概念详情（历史栈回溯）。
 * 视图组装留在 BrainConceptsTab.tsx。
 * 从 BrainConceptsTab.tsx 拆出（2026-08-22 组件复杂度整理批），逻辑逐字保留。
 *
 * @module react/components/Brain/tabs/useConceptBrowser
 */

import { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { toErrorMessage } from "../../../utils/error";
import { useBrainDomains } from "../../../atoms/brain";
import { brainRequest } from "../shared";
import { useToast } from "@/components/ui/toast";

export const PAGE_SIZE = 12;

export function useConceptBrowser() {
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("");
  const [filterItemId, setFilterItemId] = useState<number | undefined>(
    undefined,
  );
  const [filterCollectionId, setFilterCollectionId] = useState<
    number | undefined
  >(undefined);
  // v1.53 2026-08-24：KT/LEVEL 色点 chip 筛选（复用 Graph graphFilterConstants + filter ToggleGroup）
  const [filterTypes, setFilterTypes] = useState<string[]>([]);
  const [filterLevels, setFilterLevels] = useState<string[]>([]);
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
    async (opts: {
      q: string;
      d: string;
      p: number;
      fItemId?: number;
      fColId?: number;
      hidden?: boolean;
      types?: string[];
      levels?: string[];
    }) => {
      const { q, d, p, fItemId, fColId, hidden, types, levels } = opts;
      setLoading(true);
      try {
        const filters: Record<string, any> = {};
        if (d) filters.domain = d;
        if (fItemId != null) filters.itemId = fItemId;
        if (fColId != null) filters.collectionId = fColId;
        if (hidden) filters.showHidden = true;
        if (types && types.length > 0) filters.knowledgeTypes = types;
        if (levels && levels.length > 0) filters.levels = levels;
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
        } else {
          setItems([]);
          setTotal(0);
        }
      } catch (e: any) {
        setItems([]);
        setTotal(0);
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
      search({
        q: query,
        d: domain,
        p: page,
        fItemId: filterItemId,
        fColId: filterCollectionId,
        hidden: showHidden,
        types: filterTypes,
        levels: filterLevels,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [
    query,
    domain,
    page,
    filterItemId,
    filterCollectionId,
    filterTypes,
    filterLevels,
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

  const closeDetail = () => {
    setDetailTarget(null);
    setDetailData(null);
    setDetailHistory([]);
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
        setPage(1);
        await search({
          q: query,
          d: domain,
          p: 1,
          fItemId: filterItemId,
          fColId: filterCollectionId,
          hidden: showHidden,
          types: filterTypes,
          levels: filterLevels,
        });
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

  return {
    // 筛选与数据
    query, setQuery,
    domain, setDomain,
    filterItemId, setFilterItemId,
    filterCollectionId, setFilterCollectionId,
    filterTypes, setFilterTypes,
    filterLevels, setFilterLevels,
    page, setPage,
    total, totalPages,
    items,
    domains,
    processedItems,
    collections,
    loading,
    showHidden, setShowHidden,
    // 选择与批量动作
    selected,
    toggleSelect,
    toggleAll,
    deleteSelected,
    exportSelected,
    actionLoading,
    actionError,
    setActionError,
    handleToggleHidden,
    // 详情
    detailTarget,
    detailData,
    detailHistory,
    detailLoading,
    openDetail,
    goBack,
    closeDetail,
  };
}
