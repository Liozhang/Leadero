/**
 * GraphLegend — 图谱画布右下图例（激活图层的边颜色 → 关系类型映射）。
 *
 * 从 GraphPane.tsx 拆出（2026-08-22 组件复杂度整理批），JSX 逐字保留。
 *
 * @module react/components/Hub/graph/GraphLegend
 */

import React from "react";
import { getString } from "../../../utils/locale";

export interface GraphLegendEntry {
  type: string;
  label: string;
  color: string;
  dashed: boolean;
  layer: string;
}

export function GraphLegend({
  entries,
}: {
  entries: GraphLegendEntry[];
}): React.ReactElement {
  return (
    <div
      className="hub-graph-legend"
      aria-label={getString("hub-graph-legend-title")}
    >
      <span className="hub-graph-legend-title">
        {getString("hub-graph-legend-title")}
      </span>
      <div className="hub-graph-legend-items">
        {entries.map((e, i) => (
          <span
            className="hub-graph-legend-item"
            key={`${e.layer}-${e.type}-${i}`}
          >
            <span
              className="hub-graph-legend-swatch"
              style={{
                borderTopColor: e.color,
                borderTopStyle: e.dashed ? "dashed" : "solid",
              }}
            />
            {e.label}
          </span>
        ))}
      </div>
    </div>
  );
}
