import React from "react";
import { getString } from "../../utils/locale";
import { HEATMAP_COLORS, HEATMAP_CELL_PX } from "./chartConstants";
import Button from "@/components/ui/button";

/** Standardized heatmap data point (callers pre-map domain fields to this shape). */
export interface HeatmapDatum {
  date: string;
  /** Primary metric (tokens or minutes). */
  value: number;
  /** Secondary metric (calls or sessions). */
  count: number;
}

/** i18n key configuration — lets each dashboard reuse the same component. */
export interface HeatmapLabels {
  /** Heatmap title (e.g. usage-heatmap-title / reading-heatmap-title). */
  titleKey: string;
  /** Primary value unit label (e.g. usage-tokens-label). Empty string hides the unit. */
  unitLabelKey: string;
  /** Secondary count label (e.g. usage-calls-label / reading-sessions-other). */
  countLabelKey: string;
}

export interface HeatmapProps {
  data: HeatmapDatum[];
  formatValue: (v: number) => string;
  color: string;
  onColorChange: (id: string) => void;
  activeColorId: string;
  dayLabels: string[];
  monthLabels: string[];
  labels: HeatmapLabels;
}

const Heatmap = React.memo(function Heatmap({
  data,
  formatValue,
  color,
  onColorChange,
  activeColorId,
  dayLabels,
  monthLabels,
  labels,
}: HeatmapProps): React.ReactElement {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayDow = today.getDay();
  const endDate = new Date(today);
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (52 * 7 + todayDow));

  const dayMap = new Map<string, { value: number; count: number }>();
  for (const d of data) {
    dayMap.set(d.date, { value: d.value, count: d.count });
  }

  let maxValue = 0;
  for (const d of data) {
    if (d.value > maxValue) maxValue = d.value;
  }

  const getLevel = (value: number): number => {
    if (value === 0 || maxValue === 0) return 0;
    const ratio = value / maxValue;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  const cells: Array<{
    date: string;
    level: number;
    value: number;
    count: number;
  }> = [];
  const current = new Date(startDate);
  while (current <= endDate) {
    const y = current.getFullYear();
    const m = String(current.getMonth() + 1).padStart(2, "0");
    const d = String(current.getDate()).padStart(2, "0");
    const dateStr = `${y}-${m}-${d}`;
    const entry = dayMap.get(dateStr);
    cells.push({
      date: dateStr,
      level: entry ? getLevel(entry.value) : 0,
      value: entry?.value ?? 0,
      count: entry?.count ?? 0,
    });
    current.setDate(current.getDate() + 1);
  }

  const monthPositions: Array<{ label: string; col: number }> = [];
  let lastMonth = -1;
  for (let i = 0; i < cells.length; i += 7) {
    const cellDate = new Date(cells[i].date);
    const month = cellDate.getMonth();
    if (month !== lastMonth) {
      monthPositions.push({
        label: monthLabels[month],
        col: Math.floor(i / 7),
      });
      lastMonth = month;
    }
  }

  const totalValueSum = cells.reduce((s, c) => s + c.value, 0);
  const activeDays = cells.filter((c) => c.value > 0).length;
  const titleText = getString(labels.titleKey);
  // unitLabelKey / countLabelKey are Fluent selectors keyed on $count; pass the
  // real totals so they resolve to a concrete phrase (e.g. "5 tokens", "3 calls")
  // instead of a broken empty branch.
  const unitText = labels.unitLabelKey
    ? getString(labels.unitLabelKey, { count: totalValueSum })
    : "";
  const countText = getString(labels.countLabelKey, { count: activeDays });
  const heatmapAriaLabel = `${titleText}: ${unitText || formatValue(totalValueSum)}, ${countText}`;

  const handleColorKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const idx = HEATMAP_COLORS.findIndex((c) => c.id === activeColorId);
    if (idx < 0) return;
    let nextIdx: number;
    switch (e.key) {
      case "ArrowRight":
        nextIdx = (idx + 1) % HEATMAP_COLORS.length;
        break;
      case "ArrowLeft":
        nextIdx = (idx - 1 + HEATMAP_COLORS.length) % HEATMAP_COLORS.length;
        break;
      case "Home":
        nextIdx = 0;
        break;
      case "End":
        nextIdx = HEATMAP_COLORS.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    const next = HEATMAP_COLORS[nextIdx];
    onColorChange(next.id);
    // Move focus to the newly selected swatch.
    const root = e.currentTarget.parentElement;
    if (root) {
      const targetBtn =
        root.querySelectorAll<HTMLButtonElement>(".usage-color-dot")[nextIdx];
      if (targetBtn) targetBtn.focus();
    }
  };

  return (
    <div className="usage-heatmap-section">
      <div className="usage-heatmap-header">
        <span>{titleText}</span>
        <div
          className="usage-color-picker"
          role="radiogroup"
          aria-label={titleText}
        >
          {HEATMAP_COLORS.map((c) => (
            <Button
              key={c.id}
              variant="ghost"
              size="icon"
              className={`usage-color-dot ${activeColorId === c.id ? "active" : ""}`}
              style={{ background: c.color }}
              onClick={() => onColorChange(c.id)}
              onKeyDown={handleColorKeyDown}
              tooltip={getString(c.labelKey)}
              ariaLabel={getString(c.labelKey)}
              role="radio"
              aria-checked={activeColorId === c.id}
              tabIndex={activeColorId === c.id ? 0 : -1}
            />
          ))}
        </div>
      </div>

      <div className="usage-heatmap">
        <div className="usage-heatmap-months">
          {monthPositions.map((m, i) => (
            <span
              key={i}
              style={{ position: "absolute", left: m.col * HEATMAP_CELL_PX }}
            >
              {m.label}
            </span>
          ))}
        </div>
        <div className="usage-heatmap-body">
          <div className="usage-heatmap-labels">
            {dayLabels.map((label, i) => (
              <span key={i}>{label}</span>
            ))}
          </div>
          <div
            className="usage-heatmap-grid"
            role="img"
            aria-label={heatmapAriaLabel}
          >
            {cells.map((cell, i) => (
              <div
                key={i}
                className="usage-heatmap-cell"
                data-level={cell.level}
                title={`${cell.date}: ${formatValue(cell.value)}${unitText ? ` ${unitText}` : ""}${cell.count > 0 ? ` (${cell.count} ${countText})` : ""}`}
              />
            ))}
          </div>
        </div>
        <div className="usage-heatmap-legend">
          <span>{getString("common-legend-less")}</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <div
              key={level}
              className="usage-heatmap-legend-cell"
              style={{
                background: level === 0 ? "var(--fill-quinary)" : color,
                opacity: level === 0 ? 1 : level * 0.25 || 0.25,
              }}
            />
          ))}
          <span>{getString("common-legend-more")}</span>
        </div>
      </div>
    </div>
  );
});

export { Heatmap };
