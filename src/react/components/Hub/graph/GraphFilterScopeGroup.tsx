/**
 * GraphFilterScopeGroup — 图谱过滤弹窗「数据范围」区（Level 1）。
 *
 * scope 即时生效（无草稿态），字段变化触发 fetchData 重新拉取；
 * scope 变更 handlers 内聚在本组件（只依赖 scope/onScopeChange）。
 * 从 GraphFilterDialog.tsx 拆出（2026-08-22 组件复杂度整理批）。
 *
 * @module react/components/Hub/graph/GraphFilterScopeGroup
 */

import React from "react";
import { getString } from "../../../utils/locale";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { prettifyEdgeType } from "./nodeRender";
import type { GraphScope } from "./graphFilter";
import {
  ITEM_TYPE_OPTIONS,
  TIME_PRESETS,
  toggleInArray,
} from "./graphFilterConstants";

interface ScopeGroupProps {
  scope: GraphScope;
  onScopeChange: (next: GraphScope) => void;
  /** 数据加载中（控件 disabled 态） */
  loading: boolean;
  /** 集合选项（父级弹窗打开时异步加载） */
  collectionOptions: Array<{ id: string; label: string }>;
  /** 标签选项（父级弹窗打开时异步加载） */
  tagOptions: Array<{ id: string; label: string }>;
  /** relationship 层是否激活（种子/深度/关系类型节） */
  relationshipActive: boolean;
}

export function GraphFilterScopeGroup({
  scope,
  onScopeChange,
  loading,
  collectionOptions,
  tagOptions,
  relationshipActive,
}: ScopeGroupProps): React.ReactElement {
  // ── scope 变更 handlers（即时触发 fetchData）──
  const updateTime = (value: number | null) =>
    onScopeChange({ ...scope, sinceDays: value });

  // scope 多选字段的 toggle handlers（ToggleGroup onValueChange 传 string[]）
  const toggleItemType = (itemTypes: string[]) => {
    onScopeChange({
      ...scope,
      itemTypes: itemTypes.reduce(
        (a, v) => toggleInArray(a, v),
        scope.itemTypes,
      ),
    });
  };

  const toggleCollection = (ids: string[]) => {
    const next = [...scope.collections];
    ids.forEach((idStr) => {
      const id = Number(idStr);
      if (next.includes(id)) next.splice(next.indexOf(id), 1);
      else next.push(id);
    });
    onScopeChange({ ...scope, collections: next });
  };

  const toggleTag = (tagIds: string[]) => {
    onScopeChange({
      ...scope,
      tags: tagIds.reduce((a, v) => toggleInArray(a, v), scope.tags),
    });
  };

  const toggleRelationType = (rts: string[]) => {
    onScopeChange({
      ...scope,
      relationTypes: rts.reduce(
        (a, v) => toggleInArray(a, v),
        scope.relationTypes,
      ),
    });
  };

  const updateMaxNodes = (value: number) => {
    const clamped = Math.max(50, Math.min(2048, value));
    onScopeChange({ ...scope, maxNodes: clamped });
  };

  return (
    <div className="hub-graph-filter-group">
      <div className="hub-graph-filter-group-label">
        {getString("hub-graph-filter-group-scope")}
      </div>

      {/* 时间范围 */}
      <section className="hub-graph-filter-section">
        <div className="hub-graph-filter-section-title">
          {getString("hub-graph-scope-time")}
        </div>
        <ToggleGroup
          variant="filter"
          multiple={false}
          value={
            scope.sinceDays != null ? [String(scope.sinceDays)] : ["all"]
          }
          onValueChange={(v) => {
            if (v.length > 0) {
              const days = v[0] === "all" ? null : Number(v[0]);
              updateTime(days);
            }
          }}
          disabled={loading}
        >
          {TIME_PRESETS.map((preset) => (
            <ToggleGroupItem
              key={preset.value}
              value={preset.value}
              aria-label={getString(preset.key)}
            >
              {getString(preset.key)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </section>

      {/* 节点数上限 */}
      <section className="hub-graph-filter-section">
        <div className="hub-graph-filter-section-title">
          {getString("hub-graph-scope-maxnodes")}
        </div>
        <div className="hub-graph-filter-slider">
          <div className="flex-1 min-w-0">
            <Slider
              min={50}
              max={2048}
              step={50}
              value={scope.maxNodes}
              onChange={(v) => updateMaxNodes(v)}
              disabled={loading}
              ariaLabel={getString("hub-graph-scope-maxnodes")}
            />
          </div>
          <span className="hub-graph-filter-slider-value">
            {scope.maxNodes}
          </span>
        </div>
      </section>

      {/* 文献类型 */}
      <section className="hub-graph-filter-section">
        <div className="hub-graph-filter-section-title">
          {getString("hub-graph-scope-itemtypes")}
        </div>
        <ToggleGroup
          variant="filter"
          multiple
          value={scope.itemTypes}
          onValueChange={toggleItemType}
        >
          {ITEM_TYPE_OPTIONS.map((it) => (
            <ToggleGroupItem key={it} value={it}>
              {getString(`hub-graph-scope-itemtype-${it}` as any) || it}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </section>

      {/* 集合（异步加载） */}
      {collectionOptions.length > 0 && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-scope-collections")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={scope.collections.map(String)}
            onValueChange={toggleCollection}
          >
            {collectionOptions.map((c) => (
              <ToggleGroupItem key={c.id} value={c.id}>
                {c.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {/* 标签（异步加载） */}
      {tagOptions.length > 0 && (
        <section className="hub-graph-filter-section">
          <div className="hub-graph-filter-section-title">
            {getString("hub-graph-scope-tags")}
          </div>
          <ToggleGroup
            variant="filter"
            multiple
            value={scope.tags}
            onValueChange={toggleTag}
          >
            {tagOptions.map((t) => (
              <ToggleGroupItem key={t.id} value={t.id}>
                {t.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      )}

      {/* relationship 视图专用：种子条目 + 展开深度 + 关系类型 */}
      {relationshipActive && (
        <>
          <section className="hub-graph-filter-section">
            <div className="hub-graph-filter-section-title">
              {getString("hub-graph-scope-seed-items")}
            </div>
            <Input
              type="text"
              className="hub-graph-filter-keyword"
              value={scope.seedItemIds.join(",")}
              onChange={(e) => {
                const ids = e.target.value
                  .split(/[,\s]+/)
                  .map((s) => parseInt(s, 10))
                  .filter((n) => !isNaN(n) && n > 0);
                onScopeChange({ ...scope, seedItemIds: ids });
              }}
              placeholder={getString(
                "hub-graph-scope-seed-items-placeholder",
              )}
            />
          </section>

          <section className="hub-graph-filter-section">
            <div className="hub-graph-filter-section-title">
              {getString("hub-graph-scope-depth")}
            </div>
            <div className="hub-graph-filter-slider">
              <div className="flex-1 min-w-0">
                <Slider
                  min={1}
                  max={3}
                  step={1}
                  value={scope.depth}
                  onChange={(v) => onScopeChange({ ...scope, depth: v })}
                  disabled={loading}
                  ariaLabel={getString("hub-graph-scope-depth")}
                />
              </div>
              <span className="hub-graph-filter-slider-value">
                {scope.depth}
              </span>
            </div>
          </section>

          <section className="hub-graph-filter-section">
            <div className="hub-graph-filter-section-title">
              {getString("hub-graph-scope-relation-types")}
            </div>
            <ToggleGroup
              variant="filter"
              multiple
              value={scope.relationTypes}
              onValueChange={toggleRelationType}
            >
              {[
                "relation",
                "authored-by",
                "has-tag",
                "published-in",
                "published-by",
              ].map((rt) => (
                <ToggleGroupItem key={rt} value={rt}>
                  {prettifyEdgeType(rt)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </section>
        </>
      )}
    </div>
  );
}
