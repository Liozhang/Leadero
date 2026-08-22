/**
 * GraphFilterDisplayGroup — 图谱过滤弹窗「显示过滤」区（Level 2）。
 *
 * 纯客户端 dim，不碰网络。data 派生 memo（年份范围/边类型/领域选项/
 * entityType 清单等）内聚在本组件；keyword 输入为受控（防抖上抛由父级负责）。
 * 从 GraphFilterDialog.tsx 拆出（2026-08-22 组件复杂度整理批）。
 *
 * @module react/components/Hub/graph/GraphFilterDisplayGroup
 */

import React, { useMemo } from "react";
import { getString } from "../../../utils/locale";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { NumberField } from "@/components/ui/number-field";
import { Toggle as Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getEntityTypeLabel } from "../../Discovery/constants";
import type { GraphLayer, UnifiedGraphData } from "./unifiedGraphTypes";
import {
  getActiveEdgeTypes,
  getYearRange,
  type GraphFilterState,
} from "./graphFilter";
import { prettifyEdgeType } from "./nodeRender";
import {
  KT_CHIPS,
  LEVEL_CHIPS,
  YEAR_PRESETS,
  clampYear,
  entityTypeDot,
  toggleInArray,
} from "./graphFilterConstants";

interface DisplayGroupProps {
  data: UnifiedGraphData;
  activeLayers: Set<GraphLayer>;
  filter: GraphFilterState;
  onFilterChange: (next: GraphFilterState) => void;
  /** keyword 本地输入值（受控；300ms 防抖上抛在父级） */
  keywordInput: string;
  onKeywordInput: (next: string) => void;
}

export function GraphFilterDisplayGroup({
  data,
  activeLayers,
  filter,
  onFilterChange,
  keywordInput,
  onKeywordInput,
}: DisplayGroupProps): React.ReactElement {
  const conceptActive = activeLayers.has("concept");
  const crossActive = activeLayers.has("cross");
  const paperActive = activeLayers.has("paper");
  const relationshipActive = activeLayers.has("relationship");

  // cross / relationship 层实际出现的 entityType（只显示数据里有的，避免一堆空 chip）
  const presentEntityTypes = useMemo(() => {
    const set = new Set<string>();
    for (const n of data.nodes) {
      if ((n.layer === "cross" || n.layer === "relationship") && n.entityType) {
        set.add(n.entityType);
      }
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

  // 是否有 bibliometric 层节点（决定是否显示共现过滤）
  const hasBibliometricNodes = useMemo(
    () => data.nodes.some((n) => n.layer === "bibliometric"),
    [data],
  );

  // ToggleGroup onValueChange 接收 string[]，通用 toggle 用于多选 filter 字段
  const toggleField = (field: keyof GraphFilterState, value: string) => {
    const arr = filter[field] as string[];
    onFilterChange({ ...filter, [field]: toggleInArray(arr, value) });
  };

  // 年份起止：NumberField onChange 给出 number | undefined（清空时 undefined）。
  // 归一为带边界的整数：空值回退到对应端点，并约束 lo <= hi。
  const setYearLo = (lo: number | undefined) => {
    if (!fullRange || !range) return;
    const clamped = clampYear(lo ?? fullRange[0], fullRange[0], range[1]);
    onFilterChange({ ...filter, yearRange: [clamped, range[1]] });
  };
  const setYearHi = (hi: number | undefined) => {
    if (!fullRange || !range) return;
    const clamped = clampYear(hi ?? fullRange[1], range[0], fullRange[1]);
    onFilterChange({ ...filter, yearRange: [range[0], clamped] });
  };

  // 年份快捷预设：返回目标 yearRange（null = 不过滤）；锚点见 YEAR_PRESETS 注释。
  const presetTarget = (years: number | null): [number, number] | null => {
    if (!fullRange) return null;
    if (years === null) return null;
    return [Math.max(fullRange[0], fullRange[1] - years + 1), fullRange[1]];
  };
  const isPresetActive = (years: number | null): boolean => {
    if (years === null) return filter.yearRange === null;
    const t = presetTarget(years);
    return (
      !!t &&
      !!filter.yearRange &&
      filter.yearRange[0] === t[0] &&
      filter.yearRange[1] === t[1]
    );
  };
  const applyPreset = (years: number | null) => {
    onFilterChange({ ...filter, yearRange: presetTarget(years) });
  };

  return (
    <div className="hub-graph-filter-group">
      <div className="hub-graph-filter-group-label">
        {getString("hub-graph-filter-group-filter")}
      </div>

      {conceptActive && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-knowledge-type")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={filter.knowledgeTypes}
            onValueChange={(v) =>
              v.forEach((val) => toggleField("knowledgeTypes", val))
            }
          >
            {KT_CHIPS.map((c) => (
              <ToggleGroupItem key={c.value} value={c.value} dotColor={c.dot}>
                {getString(c.labelKey)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {conceptActive && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-level")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={filter.levels}
            onValueChange={(v) => v.forEach((val) => toggleField("levels", val))}
          >
            {LEVEL_CHIPS.map((c) => (
              <ToggleGroupItem key={c.value} value={c.value} dotColor={c.dot}>
                {getString(c.labelKey)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {(crossActive || relationshipActive) && presentEntityTypes.length > 0 && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-entity-type")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={filter.entityTypes}
            onValueChange={(v) =>
              v.forEach((val) => toggleField("entityTypes", val))
            }
          >
            {presentEntityTypes.map((et) => (
              <ToggleGroupItem key={et} value={et} dotColor={entityTypeDot(et)}>
                {[
                  "item",
                  "author",
                  "tag",
                  "journal",
                  "publisher",
                ].includes(et)
                  ? et.charAt(0).toUpperCase() + et.slice(1)
                  : getEntityTypeLabel(et)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {paperActive && fullRange && range && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-publication-year")}
          </div>
          {/* 起止年份：两个 NumberField（min/max 绑定数据范围），离散整数语义，
          替代旧双拇指原生 range slider（精度差、键盘不可达）。 */}
          <div className="hub-graph-filter-year-row">
            <NumberField
              value={range[0]}
              min={fullRange[0]}
              max={range[1]}
              step={1}
              className="hub-graph-filter-year-field"
              aria-label={getString("hub-graph-filter-year-from")}
              onChange={(v) => setYearLo(v)}
            />
            <span className="hub-graph-filter-year-sep">—</span>
            <NumberField
              value={range[1]}
              min={range[0]}
              max={fullRange[1]}
              step={1}
              className="hub-graph-filter-year-field"
              aria-label={getString("hub-graph-filter-year-to")}
              onChange={(v) => setYearHi(v)}
            />
          </div>
          {/* 快捷预设：近 N 年 / 全部（锚点见 YEAR_PRESETS） */}
          <ToggleGroup
            variant="filter"
            multiple={false}
            value={[
              YEAR_PRESETS.find((p) => isPresetActive(p.years))?.key ?? "",
            ].filter(Boolean)}
            onValueChange={(v) => {
              if (!v.length) return;
              const preset = YEAR_PRESETS.find((p) => p.key === v[0]);
              if (preset) applyPreset(preset.years);
            }}
          >
            {YEAR_PRESETS.map((preset) => (
              <ToggleGroupItem key={preset.key} value={preset.key}>
                {getString(preset.key)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      <section className="hub-graph-filter-section">
        <div className="hub-graph-filter-section-title">
          {getString("hub-graph-filter-keyword")}
        </div>
        <Input
          type="text"
          className="hub-graph-filter-keyword"
          value={keywordInput}
          onChange={(e) => onKeywordInput(e.target.value)}
          placeholder={getString("hub-graph-filter-keyword-placeholder")}
        />
      </section>

      {edgeTypes.length > 0 && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-edge-type")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={filter.edgeTypes}
            onValueChange={(v) =>
              v.forEach((val) => toggleField("edgeTypes", val))
            }
          >
            {edgeTypes.map((t) => (
              <ToggleGroupItem key={t} value={t}>
                {prettifyEdgeType(t)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {/* 领域（concept/cross 层 domain 白名单） */}
      {domainOptions.length > 0 && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-domains")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={filter.domains}
            onValueChange={(v) =>
              v.forEach((val) => toggleField("domains", val))
            }
          >
            {domainOptions.map((d) => (
              <ToggleGroupItem key={d} value={d}>
                {d}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {/* 最低置信度 */}
      <section className="hub-graph-filter-section">
        <div className="hub-graph-filter-section-title">
          {getString("hub-graph-filter-min-confidence")}
        </div>
        <div className="hub-graph-filter-slider">
          <div className="flex-1 min-w-0">
            <Slider
              min={0}
              max={100}
              step={5}
              value={
                filter.minConfidence != null
                  ? Math.round(filter.minConfidence * 100)
                  : 0
              }
              onChange={(v) => {
                onFilterChange({
                  ...filter,
                  minConfidence: v > 0 ? v / 100 : null,
                });
              }}
              ariaLabel={getString("hub-graph-filter-min-confidence")}
            />
          </div>
          <span className="hub-graph-filter-slider-value">
            {filter.minConfidence != null
              ? `${Math.round(filter.minConfidence * 100)}%`
              : getString("hub-graph-filter-min-confidence-off")}
          </span>
        </div>
      </section>

      {/* 最小共现次数（仅 bibliometric 层有数据时显示） */}
      {hasBibliometricNodes && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-min-co-occurrence")}
          </div>
          <div className="hub-graph-filter-slider">
            <div className="flex-1 min-w-0">
              <Slider
                min={1}
                max={100}
                step={1}
                value={filter.minCoOccurrence ?? 1}
                onChange={(v) =>
                  onFilterChange({
                    ...filter,
                    minCoOccurrence: v > 0 ? v : null,
                  })
                }
                ariaLabel={getString("hub-graph-filter-min-co-occurrence")}
              />
            </div>
            <span className="hub-graph-filter-slider-value">
              {filter.minCoOccurrence != null
                ? filter.minCoOccurrence
                : getString("hub-graph-filter-min-confidence-off")}
            </span>
          </div>
        </section>
      )}

      {/* 阅读状态（仅 paper 层有数据时显示） */}
      {hasPaperNodes && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-filter-read-status")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={filter.readStatus}
            onValueChange={(v) =>
              v.forEach((val) => toggleField("readStatus", val))
            }
          >
            {(["unread", "reading", "read"] as const).map((rs) => (
              <ToggleGroupItem key={rs} value={rs}>
                {getString(`hub-graph-filter-read-status-${rs}` as any) || rs}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {/* 标注状态（仅 paper 层有数据时显示） */}
      {hasPaperNodes && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-switch">
            <Switch
              checked={filter.hasAnnotations === true}
              onChange={(v) =>
                onFilterChange({
                  ...filter,
                  hasAnnotations: v || null,
                })
              }
              ariaLabel={getString("hub-graph-filter-annotations-only")}
            />
            <div>{getString("hub-graph-filter-annotations-only")}</div>
          </div>
        </section>
      )}
    </div>
  );
}
