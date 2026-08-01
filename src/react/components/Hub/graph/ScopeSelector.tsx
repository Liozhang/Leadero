/**
 * ScopeSelector — 图谱数据范围选择器。
 *
 * 把原来硬编码的 RECENT_DAYS=30 / maxNodes=30/50/50 变成用户可控参数。
 * 支持时间范围、集合、文献类型、标签、领域、节点数上限。
 *
 * 任何字段变化 → onScopeChange 回调，上层据此重新 fetchData。
 *
 * @module react/components/Hub/graph/ScopeSelector
 */

import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { hubRequest } from "../../../utils/hubBridge";
import { Chip } from "../../ui/Chip";
import { Icon } from "../../../utils/icons";

// ── Types ──────────────────────────────────────────────────────────

export interface GraphScope {
  /** 时间窗口天数；null = 全部 */
  sinceDays: number | null;
  /** 集合 ID 白名单 */
  collections: number[];
  /** 文献类型白名单 */
  itemTypes: string[];
  /** 标签白名单 */
  tags: string[];
  /** Leadero 领域白名单 */
  domains: string[];
  /** 节点数上限（50-2048） */
  maxNodes: number;
}

export const DEFAULT_SCOPE: GraphScope = {
  sinceDays: 30,
  collections: [],
  itemTypes: [],
  tags: [],
  domains: [],
  maxNodes: 150,
};

/** 时间范围预设 */
const TIME_PRESETS: Array<{ value: number | null; key: string }> = [
  { value: 7, key: "hub-graph-scope-time-7d" },
  { value: 30, key: "hub-graph-scope-time-30d" },
  { value: 90, key: "hub-graph-scope-time-90d" },
  { value: 365, key: "hub-graph-scope-time-1y" },
  { value: null, key: "hub-graph-scope-time-all" },
];

/** 文献类型选项 */
const ITEM_TYPE_OPTIONS = [
  "journalArticle",
  "conferencePaper",
  "preprint",
  "thesis",
];

// ── Component ──────────────────────────────────────────────────────

export interface ScopeSelectorProps {
  scope: GraphScope;
  onScopeChange: (next: GraphScope) => void;
  loading?: boolean;
}

export function ScopeSelector({
  scope,
  onScopeChange,
  loading = false,
}: ScopeSelectorProps): React.ReactElement {
  const [expanded, setExpanded] = useState(false);

  // 集合列表（异步加载）
  const [collectionOptions, setCollectionOptions] = useState<
    Array<{ id: string; label: string }>
  >([]);
  // 标签列表（异步加载）
  const [tagOptions, setTagOptions] = useState<
    Array<{ id: string; label: string }>
  >([]);

  // 展开时加载集合和标签
  useEffect(() => {
    if (!expanded) return;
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
  }, [expanded]);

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

  const reset = () => onScopeChange({ ...DEFAULT_SCOPE });

  const isDefault =
    scope.sinceDays === DEFAULT_SCOPE.sinceDays &&
    scope.collections.length === 0 &&
    scope.itemTypes.length === 0 &&
    scope.tags.length === 0 &&
    scope.domains.length === 0 &&
    scope.maxNodes === DEFAULT_SCOPE.maxNodes;

  return (
    <div className="hub-graph-scope">
      {/* 时间范围预设按钮组 */}
      <div className="hub-graph-scope-row">
        <span className="hub-graph-scope-label">
          {getString("hub-graph-scope-time")}
        </span>
        <div className="hub-graph-scope-presets">
          {TIME_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className={`hub-graph-scope-preset${
                scope.sinceDays === preset.value ? " is-active" : ""
              }`}
              onClick={() => updateTime(preset.value)}
              disabled={loading}
            >
              {getString(preset.key)}
            </button>
          ))}
        </div>

        {/* 节点数上限 */}
        <div className="hub-graph-scope-maxnodes">
          <label className="hub-graph-scope-label">
            {getString("hub-graph-scope-maxnodes")}
          </label>
          <input
            type="range"
            min={50}
            max={2048}
            step={50}
            value={scope.maxNodes}
            onChange={(e) => updateMaxNodes(parseInt(e.target.value, 10))}
            disabled={loading}
            className="hub-graph-scope-slider"
          />
          <span className="hub-graph-scope-maxnodes-value">
            {scope.maxNodes}
          </span>
        </div>

        {/* 展开/折叠高级筛选 */}
        <button
          type="button"
          className="hub-graph-scope-toggle"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
        >
          <Icon name={expanded ? "chevronUp" : "chevronDown"} size={14} />
          {getString("hub-graph-scope-advanced")}
        </button>

        {/* 重置 */}
        {!isDefault && (
          <button
            type="button"
            className="hub-graph-scope-reset"
            onClick={reset}
            disabled={loading}
          >
            {getString("hub-graph-scope-reset")}
          </button>
        )}
      </div>

      {/* 高级筛选（展开时） */}
      {expanded && (
        <div className="hub-graph-scope-advanced">
          {/* 文献类型 */}
          <div className="hub-graph-scope-field">
            <span className="hub-graph-scope-label">
              {getString("hub-graph-scope-itemtypes")}
            </span>
            <div className="hub-graph-scope-chips">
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
          </div>

          {/* 集合（Chip 多选） */}
          {collectionOptions.length > 0 && (
            <div className="hub-graph-scope-field">
              <span className="hub-graph-scope-label">
                {getString("hub-graph-scope-collections")}
              </span>
              <div className="hub-graph-scope-chips">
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
            </div>
          )}

          {/* 标签（Chip 多选） */}
          {tagOptions.length > 0 && (
            <div className="hub-graph-scope-field">
              <span className="hub-graph-scope-label">
                {getString("hub-graph-scope-tags")}
              </span>
              <div className="hub-graph-scope-chips">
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
