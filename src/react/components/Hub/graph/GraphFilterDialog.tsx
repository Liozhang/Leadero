/**
 * GraphFilterDialog — 图谱过滤弹窗（数据范围 + 显示过滤）。
 *
 * 复用 discovery-form-dialog 三段式骨架（sticky header / scroll body / footer）。
 * 弹窗 body 分两区：
 * - 「数据范围」（GraphScope）：Level 1 过滤，字段变化触发 fetchData 重新拉取。
 *   scope 即时生效（无草稿态），改时间范围/maxNodes 等会即时发网络请求。
 * - 「显示过滤」（GraphFilterState）：Level 2 过滤，纯客户端 dim，不碰网络。
 *
 * 过滤逻辑见 graphFilter.ts（纯函数），本组件只负责 UI 交互：把 scope/filter
 * 的字段映射到 chip / slider / input，变更通过 onScopeChange / onFilterChange
 * 回调上抛。
 *
 * 字段值用小写代码值（method/L1/researcher…），显示文案通过 locale 映射；
 * concept/cross 边类型无现成 locale，用 prettify 美化原值（与 discovery 不本地化
 * relation_type 的现状一致，非裸 id）。
 *
 * @module react/components/Hub/graph/GraphFilterDialog
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { Dialog, DialogContent } from "../../ui/dialog";
import { hubRequest } from "../../../utils/hubBridge";
import Button from "../../ui/button";
import { Chip } from "../../ui/Chip";
import { Checkbox } from "../../ui/checkbox";
import { Slider } from "../../ui/slider";
import { Input } from "../../ui/input";
import { XIconSvg } from "../../../utils/icons";
import { getEntityTypeLabel } from "../../Discovery/constants";
import type { GraphLayer, UnifiedGraphData } from "./unifiedGraphTypes";
import {
  applyGraphFilter,
  getActiveEdgeTypes,
  getYearRange,
  isDefaultFilter,
  isDefaultScope,
  DEFAULT_FILTER,
  DEFAULT_SCOPE,
  type GraphFilterState,
  type GraphScope,
} from "./graphFilter";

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

// concept 层 knowledgeType chip 配置（value=小写代码值，dot=nodeRender 调色板色）
const KT_CHIPS = [
  {
    value: "method",
    labelKey: "hub-graph-filter-kt-method",
    dot: "var(--type-method)",
  },
  {
    value: "theory",
    labelKey: "hub-graph-filter-kt-theory",
    dot: "var(--type-theory)",
  },
  {
    value: "fact",
    labelKey: "hub-graph-filter-kt-fact",
    dot: "var(--type-fact)",
  },
  {
    value: "metric",
    labelKey: "hub-graph-filter-kt-metric",
    dot: "var(--type-metric)",
  },
  {
    value: "problem",
    labelKey: "hub-graph-filter-kt-problem",
    dot: "var(--type-problem)",
  },
  {
    value: "tool",
    labelKey: "hub-graph-filter-kt-tool",
    dot: "var(--type-tool)",
  },
] as const;

// concept 层 level chip 配置（value=L1-L5 代码值）
const LEVEL_CHIPS = [
  {
    value: "L1",
    labelKey: "hub-graph-filter-level-l1",
    dot: "var(--level-L1)",
  },
  {
    value: "L2",
    labelKey: "hub-graph-filter-level-l2",
    dot: "var(--level-L2)",
  },
  {
    value: "L3",
    labelKey: "hub-graph-filter-level-l3",
    dot: "var(--level-L3)",
  },
  {
    value: "L4",
    labelKey: "hub-graph-filter-level-l4",
    dot: "var(--level-L4)",
  },
  {
    value: "L5",
    labelKey: "hub-graph-filter-level-l5",
    dot: "var(--level-L5)",
  },
] as const;

// ── 数据范围常量（从 ScopeSelector.tsx 迁入）──────────────────────

/** 时间范围预设（scope.sinceDays） */
const TIME_PRESETS: Array<{ value: number | null; key: string }> = [
  { value: 7, key: "hub-graph-scope-time-7d" },
  { value: 30, key: "hub-graph-scope-time-30d" },
  { value: 90, key: "hub-graph-scope-time-90d" },
  { value: 365, key: "hub-graph-scope-time-1y" },
  { value: null, key: "hub-graph-scope-time-all" },
];

/** 文献类型选项（scope.itemTypes） */
const ITEM_TYPE_OPTIONS = [
  "journalArticle",
  "conferencePaper",
  "preprint",
  "thesis",
];

function toggleInArray(arr: string[], value: string): string[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

/** cross 层 entityType → CSS 颜色变量（下划线转 kebab，与 nodeRender/entityTypeColorVar 一致） */
function entityTypeDot(et: string): string {
  return `var(--discovery-${et.replace(/_/g, "-")})`;
}

/** concept/cross 边类型美化（无现成 locale）：related_to → "Related To" */
function prettifyEdgeType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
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

  // ── scope 异步选项：集合/标签（弹窗打开时加载，搬自 ScopeSelector）──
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
      } catch {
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

  // cross 层实际出现的 entityType（只显示数据里有的，避免一堆空 chip）
  const presentEntityTypes = useMemo(() => {
    const set = new Set<string>();
    for (const n of data.nodes) {
      if (n.layer === "cross" && n.entityType) set.add(n.entityType);
    }
    return [...set];
  }, [data]);

  // paper 层年份范围（fullRange 来自数据；filter.yearRange 为 null 时不过滤）
  const fullRange = useMemo(() => getYearRange(data), [data]);
  const range: [number, number] | null = filter.yearRange ?? fullRange;

  // 边类型（按激活层过滤，避免三层 type 混进同一组）
  const edgeTypes = useMemo(
    () => getActiveEdgeTypes(data, activeLayers),
    [data, activeLayers],
  );

  // 领域选项（从数据中提取 concept/cross 层的 domain 值，去重）
  const domainOptions = useMemo(() => {
    const set = new Set<string>();
    for (const n of data.nodes) {
      if ((n.layer === "concept" || n.layer === "cross") && n.domain) {
        set.add(n.domain);
      }
    }
    return [...set];
  }, [data]);

  // 是否有 paper 层节点（决定是否显示阅读状态/标注过滤）
  const hasPaperNodes = useMemo(
    () => data.nodes.some((n) => n.layer === "paper"),
    [data],
  );

  // 显示计数（N / M nodes shown）
  const shownCount = useMemo(() => {
    const { dimmedNodeIds } = applyGraphFilter(data, filter);
    return data.nodes.length - dimmedNodeIds.size;
  }, [data, filter]);

  if (!open) return null;

  const toggleField = (
    field:
      | "knowledgeTypes"
      | "levels"
      | "entityTypes"
      | "edgeTypes"
      | "domains"
      | "readStatus",
    value: string,
  ) => {
    onFilterChange({ ...filter, [field]: toggleInArray(filter[field], value) });
  };

  // ── scope 变更 handlers（即时触发 fetchData）──
  const updateTime = (value: number | null) =>
    onScopeChange({ ...scope, sinceDays: value });

  const toggleItemType = (itemType: string) => {
    const next = scope.itemTypes.includes(itemType)
      ? scope.itemTypes.filter((t) => t !== itemType)
      : [...scope.itemTypes, itemType];
    onScopeChange({ ...scope, itemTypes: next });
  };

  const updateMaxNodes = (value: number) => {
    const clamped = Math.max(50, Math.min(2048, value));
    onScopeChange({ ...scope, maxNodes: clamped });
  };

  // 年份双端 slider：约束 lo <= hi（抽成 handler，避免内联箭头函数块体在 TSX 中的解析歧义）
  const setYearLo = (lo: number) => {
    if (!range) return;
    onFilterChange({
      ...filter,
      yearRange: [Math.min(lo, range[1]), range[1]],
    });
  };
  const setYearHi = (hi: number) => {
    if (!range) return;
    onFilterChange({
      ...filter,
      yearRange: [range[0], Math.max(hi, range[0])],
    });
  };

  // slider fill 比例（动态 %，CSS 变量无法表达比例，故用内联计算值）
  const pct = (v: number): number =>
    !fullRange || fullRange[0] === fullRange[1]
      ? 0
      : ((v - fullRange[0]) / (fullRange[1] - fullRange[0])) * 100;
  const fillLeft = range ? pct(range[0]) : 0;
  const fillWidth = range ? pct(range[1]) - pct(range[0]) : 0;

  const conceptActive = activeLayers.has("concept");
  const crossActive = activeLayers.has("cross");
  const paperActive = activeLayers.has("paper");

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }} modal>
      <DialogContent
        className="discovery-form-dialog hub-graph-filter-dialog"
        ariaLabel={getString("hub-graph-filter-title")}
      >
        {/* Header */}
        <div className="discovery-form-header">
          <span className="discovery-form-title">
            {getString("hub-graph-filter-title")}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="discovery-form-close"
            onClick={onClose}
            aria-label={getString("hub-graph-info-close")}
          >
            <XIconSvg size={16} />
          </Button>
        </div>

        {/* Body */}
        <div className="discovery-form-body">
          {/* ═══ 数据范围（Level 1：修改后重新加载）═══ */}
          <div className="hub-graph-filter-group">
            <div className="hub-graph-filter-group-label">
              {getString("hub-graph-filter-group-scope")}
            </div>

            {/* 时间范围 */}
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-scope-time")}
              </h4>
              <div className="hub-graph-filter-time-presets">
                {TIME_PRESETS.map((preset) => (
                  <Button
                    key={preset.key}
                    variant="ghost"
                    size="sm"
                    className={`hub-graph-filter-time-preset${
                      scope.sinceDays === preset.value ? " is-active" : ""
                    }`}
                    onClick={() => updateTime(preset.value)}
                    disabled={loading}
                  >
                    {getString(preset.key)}
                  </Button>
                ))}
              </div>
            </section>

            {/* 节点数上限 */}
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-scope-maxnodes")}
              </h4>
              <div className="hub-graph-filter-slider">
                <Slider
                  min={50}
                  max={2048}
                  step={50}
                  value={scope.maxNodes}
                  onChange={(v) => updateMaxNodes(v)}
                  disabled={loading}
                  ariaLabel={getString("hub-graph-scope-maxnodes")}
                />
                <span className="hub-graph-filter-slider-value">
                  {scope.maxNodes}
                </span>
              </div>
            </section>

            {/* 文献类型 */}
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-scope-itemtypes")}
              </h4>
              <div className="hub-graph-filter-chips">
                {ITEM_TYPE_OPTIONS.map((it) => (
                  <Chip
                    key={it}
                    selected={scope.itemTypes.includes(it)}
                    onClick={() => toggleItemType(it)}
                  >
                    {getString(
                      `hub-graph-scope-itemtype-${it}` as any,
                    ) || it}
                  </Chip>
                ))}
              </div>
            </section>

            {/* 集合（异步加载） */}
            {collectionOptions.length > 0 && (
              <section className="hub-graph-filter-section">
                <h4 className="hub-graph-filter-section-title">
                  {getString("hub-graph-scope-collections")}
                </h4>
                <div className="hub-graph-filter-chips">
                  {collectionOptions.map((c) => (
                    <Chip
                      key={c.id}
                      selected={scope.collections.includes(Number(c.id))}
                      onClick={() => {
                        const id = Number(c.id);
                        const next = scope.collections.includes(id)
                          ? scope.collections.filter((x) => x !== id)
                          : [...scope.collections, id];
                        onScopeChange({ ...scope, collections: next });
                      }}
                    >
                      {c.label}
                    </Chip>
                  ))}
                </div>
              </section>
            )}

            {/* 标签（异步加载） */}
            {tagOptions.length > 0 && (
              <section className="hub-graph-filter-section">
                <h4 className="hub-graph-filter-section-title">
                  {getString("hub-graph-scope-tags")}
                </h4>
                <div className="hub-graph-filter-chips">
                  {tagOptions.map((t) => (
                    <Chip
                      key={t.id}
                      selected={scope.tags.includes(String(t.id))}
                      onClick={() => {
                        const id = String(t.id);
                        const next = scope.tags.includes(id)
                          ? scope.tags.filter((x) => x !== id)
                          : [...scope.tags, id];
                        onScopeChange({ ...scope, tags: next });
                      }}
                    >
                      {t.label}
                    </Chip>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* ═══ 显示过滤（Level 2：即时生效，纯客户端 dim）═══ */}
          <div className="hub-graph-filter-group">
            <div className="hub-graph-filter-group-label">
              {getString("hub-graph-filter-group-filter")}
            </div>

          {conceptActive && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-knowledge-type")}
              </h4>
              <div className="hub-graph-filter-chips">
                {KT_CHIPS.map((c) => (
                  <FilterChip
                    key={c.value}
                    active={filter.knowledgeTypes.includes(c.value)}
                    dot={c.dot}
                    label={getString(c.labelKey)}
                    onClick={() => toggleField("knowledgeTypes", c.value)}
                  />
                ))}
              </div>
            </section>
          )}

          {conceptActive && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-level")}
              </h4>
              <div className="hub-graph-filter-chips">
                {LEVEL_CHIPS.map((c) => (
                  <FilterChip
                    key={c.value}
                    active={filter.levels.includes(c.value)}
                    dot={c.dot}
                    label={getString(c.labelKey)}
                    onClick={() => toggleField("levels", c.value)}
                  />
                ))}
              </div>
            </section>
          )}

          {crossActive && presentEntityTypes.length > 0 && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-entity-type")}
              </h4>
              <div className="hub-graph-filter-chips">
                {presentEntityTypes.map((et) => (
                  <FilterChip
                    key={et}
                    active={filter.entityTypes.includes(et)}
                    dot={entityTypeDot(et)}
                    label={getEntityTypeLabel(et)}
                    onClick={() => toggleField("entityTypes", et)}
                  />
                ))}
              </div>
            </section>
          )}

          {paperActive && fullRange && range && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-publication-year")}
              </h4>
              <div className="hub-graph-filter-range">
                <div className="hub-graph-filter-range-labels">
                  <span>{range[0]}</span>
                  <span>{range[1]}</span>
                </div>
                <div className="hub-graph-filter-slider-wrap">
                  {/* TODO: 双向 Slider 待优化 —— Base UI Slider 支持范围模式
                      (value 数组 + 多 Thumb)，但当前实现用自定义穿透轨道 +
                      两个原生 range 叠加，迁移到 Base UI 需重构 fillLeft/fillWidth
                      计算与 hub-graph-filter-slider-wrap CSS。暂保留原生 range。 */}
                  <div className="hub-graph-filter-slider-track" />
                  <div
                    className="hub-graph-filter-slider-fill"
                    style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
                  />
                  <input
                    type="range"
                    min={fullRange[0]}
                    max={fullRange[1]}
                    value={range[0]}
                    aria-label={
                      getString("hub-graph-filter-publication-year") +
                      " " +
                      range[0]
                    }
                    onChange={(e) => setYearLo(Number(e.target.value))}
                  />
                  <input
                    type="range"
                    min={fullRange[0]}
                    max={fullRange[1]}
                    value={range[1]}
                    aria-label={
                      getString("hub-graph-filter-publication-year") +
                      " " +
                      range[1]
                    }
                    onChange={(e) => setYearHi(Number(e.target.value))}
                  />
                </div>
              </div>
            </section>
          )}

          <section className="hub-graph-filter-section">
            <h4 className="hub-graph-filter-section-title">
              {getString("hub-graph-filter-keyword")}
            </h4>
            <Input
              type="text"
              className="hub-graph-filter-keyword"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              placeholder={getString("hub-graph-filter-keyword-placeholder")}
            />
          </section>

          {edgeTypes.length > 0 && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-edge-type")}
              </h4>
              <div className="hub-graph-filter-chips">
                {edgeTypes.map((t) => (
                  <FilterChip
                    key={t}
                    active={filter.edgeTypes.includes(t)}
                    label={prettifyEdgeType(t)}
                    onClick={() => toggleField("edgeTypes", t)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* 领域（concept/cross 层 domain 白名单） */}
          {domainOptions.length > 0 && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-domains")}
              </h4>
              <div className="hub-graph-filter-chips">
                {domainOptions.map((d) => (
                  <FilterChip
                    key={d}
                    active={filter.domains.includes(d)}
                    label={d}
                    onClick={() => toggleField("domains", d)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* 最低置信度 */}
          <section className="hub-graph-filter-section">
            <h4 className="hub-graph-filter-section-title">
              {getString("hub-graph-filter-min-confidence")}
            </h4>
            <div className="hub-graph-filter-slider">
              <Slider
                min={0}
                max={100}
                step={5}
                value={filter.minConfidence != null ? Math.round(filter.minConfidence * 100) : 0}
                onChange={(v) => {
                  onFilterChange({
                    ...filter,
                    minConfidence: v > 0 ? v / 100 : null,
                  });
                }}
                ariaLabel={getString("hub-graph-filter-min-confidence")}
              />
              <span className="hub-graph-filter-slider-value">
                {filter.minConfidence != null
                  ? `${Math.round(filter.minConfidence * 100)}%`
                  : getString("hub-graph-filter-min-confidence-off")}
              </span>
            </div>
          </section>

          {/* 阅读状态（仅 paper 层有数据时显示） */}
          {hasPaperNodes && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-read-status")}
              </h4>
              <div className="hub-graph-filter-chips">
                {(["unread", "reading", "read"] as const).map((rs) => (
                  <FilterChip
                    key={rs}
                    active={filter.readStatus.includes(rs)}
                    label={getString(`hub-graph-filter-read-status-${rs}` as any) || rs}
                    onClick={() => toggleField("readStatus", rs)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* 标注状态（仅 paper 层有数据时显示） */}
          {hasPaperNodes && (
            <section className="hub-graph-filter-section">
              <h4 className="hub-graph-filter-section-title">
                {getString("hub-graph-filter-annotations")}
              </h4>
              <label className="hub-graph-filter-checkbox">
                <Checkbox
                  checked={filter.hasAnnotations === true}
                  onChange={(v) =>
                    onFilterChange({
                      ...filter,
                      hasAnnotations: v || null,
                    })
                  }
                />
                {getString("hub-graph-filter-annotations-only")}
              </label>
            </section>
          )}
          </div>
        </div>

        {/* Footer */}
        <div className="hub-graph-filter-footer">
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <Button
              type="button"
              variant="secondary"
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
          </div>
          <span className="hub-graph-filter-count">
            {getString("hub-graph-filter-count", {
              shown: shownCount,
              total: data.nodes.length,
            })}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** 单个过滤 chip：圆点（可选）+ 标签 + active 态切换 */
function FilterChip({
  active,
  label,
  dot,
  onClick,
}: {
  active: boolean;
  label: string;
  dot?: string;
  onClick: () => void;
}): React.ReactElement {
  // 用共享 Chip（dotColor/selected/onClick）替代手写 hub-graph-filter-chip。
  return (
    <Chip dotColor={dot} selected={active} onClick={onClick}>
      {label}
    </Chip>
  );
}
