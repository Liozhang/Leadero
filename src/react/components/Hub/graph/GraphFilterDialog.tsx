/**
 * GraphFilterDialog — 图谱过滤弹窗（数据范围 + 显示过滤）。
 *
 * 复用 discovery-form-dialog 三段式骨架（sticky header / scroll body / footer）。
 * 弹窗 body 分两区（各自独立组件）：
 * - 「数据范围」（GraphScope，GraphFilterScopeGroup）：Level 1 过滤，字段变化
 *   触发 fetchData 重新拉取。scope 即时生效（无草稿态）。
 * - 「显示过滤」（GraphFilterState，GraphFilterDisplayGroup）：Level 2 过滤，
 *   纯客户端 dim，不碰网络。
 *
 * 过滤逻辑见 graphFilter.ts（纯函数），选项常量见 graphFilterConstants.ts。
 * 本组件只负责弹窗骨架：异步选项加载（集合/标签）、keyword 300ms 防抖、
 * Cancel 快照还原、footer 计数。
 *
 * @module react/components/Hub/graph/GraphFilterDialog
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { CloseIcon } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { Dialog, DialogContent, DialogClose } from "@/components/ui/dialog";
import { hubRequest } from "../../../utils/hubBridge";
import Button from "@/components/ui/button";
import type { GraphLayer, UnifiedGraphData } from "./unifiedGraphTypes";
import {
  applyGraphFilter,
  DEFAULT_FILTER,
  DEFAULT_SCOPE,
  isDefaultFilter,
  isDefaultScope,
  type GraphFilterState,
  type GraphScope,
} from "./graphFilter";
import { Separator } from "@base-ui/react/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Toolbar } from "@base-ui/react/toolbar";
import { GraphFilterScopeGroup } from "./GraphFilterScopeGroup";
import { GraphFilterDisplayGroup } from "./GraphFilterDisplayGroup";

interface Props {
  open: boolean;
  data: UnifiedGraphData;
  activeLayers: Set<GraphLayer>;
  filter: GraphFilterState;
  onFilterChange: (next: GraphFilterState) => void;
  /** 数据范围（Level 1）：变化触发 fetchData 重新拉取 */
  scope: GraphScope;
  onScopeChange: (next: GraphScope) => void;
  /** 数据加载中（scope 控件 disabled 态） */
  loading?: boolean;
  onClose: () => void;
}

export function GraphFilterDialog({
  open,
  data,
  activeLayers,
  filter,
  onFilterChange,
  scope,
  onScopeChange,
  loading = false,
  onClose,
}: Props): React.ReactElement | null {
  // keyword 本地 state + 300ms debounce 上抛
  const [keywordInput, setKeywordInput] = useState(filter.keyword);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  // ── scope 异步选项：集合/标签（弹窗打开时加载）──
  const [collectionOptions, setCollectionOptions] = useState<
    Array<{ id: string; label: string }>
  >([]);
  const [tagOptions, setTagOptions] = useState<
    Array<{ id: string; label: string }>
  >([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    async function loadOptions() {
      try {
        const [collections, tags] = await Promise.allSettled([
          hubRequest<{ id: number; name: string }[]>("zotero.getCollections"),
          hubRequest<{ name: string; count: number }[]>("zotero.getTags"),
        ]);
        if (!cancelled && collections.status === "fulfilled") {
          setCollectionOptions(
            (collections.value ?? []).map((c) => ({
              id: String(c.id),
              label: c.name,
            })),
          );
        }
        if (!cancelled && tags.status === "fulfilled") {
          setTagOptions(
            (tags.value ?? []).map((t) => ({
              id: t.name,
              label: `${t.name} (${t.count})`,
            })),
          );
        }
      } catch (e) {
        Zotero.debug("[Leadero] GraphFilterDialog loadOptions: " + e);
        // 降级：空列表
      }
    }
    void loadOptions();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // 焦点管理由 Base UI Dialog modal 接管（focus trap + restore + scroll lock）。

  // 快照：弹窗打开时保存当前 filter，Cancel 按钮还原到该快照
  //（scope 即时生效不回滚——scope 是数据范围选择，改了即时加载）
  const snapshotRef = useRef<GraphFilterState>(filter);
  useEffect(() => {
    if (open) snapshotRef.current = { ...filter };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 外部 filter.keyword 变化（如 Reset）同步到本地输入
  useEffect(() => {
    setKeywordInput(filter.keyword);
  }, [filter.keyword]);

  useEffect(() => {
    // 与当前已上抛值相同则不重复触发
    if (keywordInput === filterRef.current.keyword) return;
    const t = setTimeout(() => {
      onFilterChange({ ...filterRef.current, keyword: keywordInput });
    }, 300);
    return () => clearTimeout(t);
  }, [keywordInput, onFilterChange]);

  // Escape 关闭由 Base UI Dialog modal 接管（自动触发 onOpenChange(false)→onClose）。
  // 注意：本 Dialog 内嵌 Select/Slider 等浮层控件，需关注 Base UI #5408
  //（嵌套弹层 outside-press 误关父 Dialog）——实测时重点验证。

  // 显示计数（N / M nodes shown）
  const shownCount = useMemo(() => {
    const { dimmedNodeIds } = applyGraphFilter(data, filter);
    return data.nodes.length - dimmedNodeIds.size;
  }, [data, filter]);

  if (!open) return null;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      modal
    >
      <DialogContent
        className="w-[var(--form-dialog-width)] max-w-[90vw] max-h-[80vh] flex flex-col p-0 gap-0 hub-graph-filter-dialog"
        ariaLabel={getString("hub-graph-filter-title")}
        showCloseButton={false}
      >
        {/* Header */}
        <Toolbar.Root className="py-[var(--space-3-5)] px-[var(--space-4-5)] flex justify-between items-center">
          <span className="[font:var(--ui-font-heading)] text-[color:var(--fill-primary)] m-0">
            {getString("hub-graph-filter-title")}
          </span>
          <DialogClose
            className="bg-transparent border-none cursor-pointer [font:var(--ui-font-display)] text-[color:var(--fill-secondary)] py-[var(--space-0-5)] px-[var(--space-1-5)] leading-[var(--leading-none)] transition-colors duration-[0.12s] hover:text-[color:var(--fill-primary)]"
            aria-label={getString("hub-graph-info-close")}
          >
            <CloseIcon size={ICON.md} />
          </DialogClose>
        </Toolbar.Root>

        {/* Body */}
        <ScrollArea className="hub-graph-filter-body">
          <div className="hub-graph-filter-body-content">
            {/* ═══ 数据范围（Level 1：修改后重新加载）═══ */}
            <GraphFilterScopeGroup
              scope={scope}
              onScopeChange={onScopeChange}
              loading={loading}
              collectionOptions={collectionOptions}
              tagOptions={tagOptions}
              relationshipActive={activeLayers.has("relationship")}
            />

            <Separator className="hub-graph-filter-divider" />

            {/* ═══ 显示过滤（Level 2：即时生效，纯客户端 dim）═══ */}
            <GraphFilterDisplayGroup
              data={data}
              activeLayers={activeLayers}
              filter={filter}
              onFilterChange={onFilterChange}
              keywordInput={keywordInput}
              onKeywordInput={setKeywordInput}
            />
          </div>
        </ScrollArea>

        {/* Footer */}
        <Toolbar.Root className="hub-graph-filter-footer">
          <Toolbar.Group>
            <Button
              type="button"
              variant="ghost"
              size="default"
              onClick={() => {
                onFilterChange({ ...snapshotRef.current });
                onClose();
              }}
            >
              {getString("btn-cancel")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="default"
              disabled={isDefaultFilter(filter) && isDefaultScope(scope)}
              onClick={() => {
                onFilterChange({ ...DEFAULT_FILTER });
                onScopeChange({ ...DEFAULT_SCOPE });
              }}
            >
              {getString("hub-graph-filter-reset")}
            </Button>
          </Toolbar.Group>
          <span className="hub-graph-filter-count">
            {getString("hub-graph-filter-count", {
              shown: shownCount,
              total: data.nodes.length,
            })}
          </span>
        </Toolbar.Root>
      </DialogContent>
    </Dialog>
  );
}
