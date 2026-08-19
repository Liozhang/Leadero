import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../utils/locale";
import {
  HEATMAP_COLORS,
  HEATMAP_CELL_PX,
  type HeatmapView,
} from "./chartConstants";
import Button from "@/components/ui/button";
/** Standardized heatmap data point (callers pre-map domain fields to this shape). */
export interface HeatmapDatum {
  date: string;
  /** Primary metric (tokens or minutes). */
  value: number;
  /** Secondary metric (calls or sessions). */
  count: number;
  /** 双序列模式：第二指标（value=token，value2=阅读分钟）。 */
  value2?: number;
}

/** i18n key configuration — lets each dashboard reuse the same component. */
export interface HeatmapLabels {
  /** Heatmap title i18n key (e.g. usage-activity-calendar-title). */
  titleKey: string;
  /** Primary value unit label (e.g. usage-tokens-label). Empty string hides the unit. */
  unitLabelKey: string;
  /** Secondary count label (e.g. usage-calls-label / reading-sessions-other). */
  countLabelKey: string;
  /** 双序列模式下第二序列的单位标签 key（缺省复用 unitLabelKey）。 */
  unit2LabelKey?: string;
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
  /** 双序列模式：第二序列颜色。传入即启用——每格 135° 对角分色，
   *  左上三角 = 主序列（color），右下三角 = 第二序列（color2）。
   *  选色器仅控制主序列；第二序列固定为 color2，圆点预览同步显示对角分色。 */
  color2?: string;
  formatValue2?: (v: number) => string;
  /** 双序列图例名称（已本地化）：[主序列名, 第二序列名]。 */
  seriesNames?: [string, string];
  /** 标题旁的窗口注释（如「近一年」）——后端热图窗口固定 53 周，
   *  与页面 range 选择器无关，必须显式标注避免误导。 */
  windowNote?: string;
  /** 视图模式：年（53 周固定窗口）或月（当月日历网格）。 */
  view?: HeatmapView;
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
  color2,
  formatValue2,
  seriesNames,
  windowNote,
  view = "year",
}: HeatmapProps): React.ReactElement {
  const dual = color2 != null;
  // 浮动 tooltip：事件委托 + ref 直写 DOM（371 格 mousemove 不触发 React 重渲染）。
  // 深底浅字单例浮层见 .usage-heatmap-tooltip；格子改挂 data-tip（原生 title 的
  // 1 秒延迟与自定义气泡会叠两层，去掉 title，a11y 由网格 aria-label 汇总承担）
  const tooltipRef = React.useRef<HTMLDivElement>(null);
  const handleMouseMove = (e: React.MouseEvent) => {
    const el = tooltipRef.current;
    if (!el) return;
    const cell = (e.target as HTMLElement).closest(".usage-heatmap-cell");
    const text = cell?.getAttribute("data-tip");
    if (!cell || !text) {
      el.classList.remove("show");
      return;
    }
    el.textContent = text;
    el.style.left = `${e.clientX + 12}px`;
    el.style.top = `${e.clientY - 32}px`;
    el.classList.add("show");
  };
  const handleMouseLeave = () => {
    tooltipRef.current?.classList.remove("show");
  };
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayDow = today.getDay();
  let startDate: Date;
  let endDate: Date;

  if (view === "month") {
    // 月视图：当月 1 号所在周的周日 → 当月最后一天所在周的周六
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    const firstDow = firstDay.getDay();
    startDate = new Date(firstDay);
    startDate.setDate(firstDay.getDate() - firstDow);
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const lastDow = lastDay.getDay();
    endDate = new Date(lastDay);
    endDate.setDate(lastDay.getDate() + (6 - lastDow));
  } else {
    // 年视图：固定 53 周窗口（与 range 选择器无关）
    endDate = new Date(today);
    startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - (52 * 7 + todayDow));
  }

  const isMonthView = view === "month";

  const dayMap = new Map<
    string,
    { value: number; count: number; value2: number }
  >();
  for (const d of data) {
    dayMap.set(d.date, {
      value: d.value,
      count: d.count,
      value2: d.value2 ?? 0,
    });
  }

  let maxValue = 0;
  let maxValue2 = 0;
  for (const d of data) {
    if (d.value > maxValue) maxValue = d.value;
    if ((d.value2 ?? 0) > maxValue2) maxValue2 = d.value2 ?? 0;
  }

  const getLevel = (value: number, max: number): number => {
    if (value === 0 || max === 0) return 0;
    const ratio = value / max;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  const cells: Array<{
    date: string;
    level: number;
    level2: number;
    value: number;
    value2: number;
    count: number;
  }> = [];
  const current = new Date(startDate);
  while (current <= endDate) {
    const y = current.getFullYear();
    const m = String(current.getMonth() + 1).padStart(2, "0");
    const d = String(current.getDate()).padStart(2, "0");
    const dateStr = `${y}-${m}-${d}`;
    const entry = dayMap.get(dateStr);
    const v2 = entry?.value2 ?? 0;
    cells.push({
      date: dateStr,
      level: entry ? getLevel(entry.value, maxValue) : 0,
      level2: dual ? getLevel(v2, maxValue2) : 0,
      value: entry?.value ?? 0,
      value2: v2,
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
    const root = e.currentTarget.parentElement;
    if (root) {
      const targetBtn =
        root.querySelectorAll<HTMLButtonElement>(".usage-color-dot")[nextIdx];
      if (targetBtn) targetBtn.focus();
    }
  };

  return (
    <Card
      className="usage-heatmap-section"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div className="usage-heatmap-header">
        <div className="usage-heatmap-heading">
          <span>{titleText}</span>
          {windowNote && (
            <span className="usage-heatmap-window-note">{windowNote}</span>
          )}
        </div>
        <div
          className="usage-color-picker"
          role="radiogroup"
          aria-label={titleText}
        >
          {HEATMAP_COLORS.map((c) => {
            const isActive = activeColorId === c.id;
            const dotStyle: React.CSSProperties = { background: c.color };
            if (dual && color2) {
              dotStyle.backgroundImage = `linear-gradient(135deg, ${c.color} 0 50%, ${color2} 50% 100%)`;
              dotStyle.backgroundSize = "100% 100%";
            }
            return (
              <Button
                key={c.id}
                variant="ghost"
                size="icon"
                className={`usage-color-dot ${isActive ? "active" : ""}`}
                style={dotStyle}
                onClick={() => onColorChange(c.id)}
                onKeyDown={handleColorKeyDown}
                tooltip={getString(c.labelKey)}
                ariaLabel={getString(c.labelKey)}
                role="radio"
                aria-checked={isActive}
                tabIndex={isActive ? 0 : -1}
              />
            );
          })}
        </div>
      </div>

      <div className="usage-heatmap">
        <div
          className={
            isMonthView
              ? "usage-heatmap-months usage-heatmap-months--centered"
              : "usage-heatmap-months"
          }
        >
          {isMonthView ? (
            <span>
              {monthLabels[today.getMonth()]} {today.getFullYear()}
            </span>
          ) : (
            monthPositions.map((m, i) => (
              <span
                key={i}
                style={{ position: "absolute", left: m.col * HEATMAP_CELL_PX }}
              >
                {m.label}
              </span>
            ))
          )}
        </div>
        <div
          className={
            isMonthView
              ? "usage-heatmap-body usage-heatmap-body--month"
              : "usage-heatmap-body"
          }
        >
          <div className="usage-heatmap-labels">
            {dayLabels.map((label, i) => (
              <span key={i}>{label}</span>
            ))}
          </div>
          <div
            className={
              isMonthView
                ? "usage-heatmap-grid usage-heatmap-grid--month"
                : "usage-heatmap-grid"
            }
            role="img"
            aria-label={heatmapAriaLabel}
          >
            {cells.map((cell, i) => {
              // 双序列：135° 渐变在对角线 50% 处切分——左上三角 = 主序列
              // （tokens，可换色），右下三角 = 第二序列（reading，固定色）。
              // 强度用 color-mix alpha（无层 CSS 的 data-level opacity 会把
              // 两半一起压暗，且与 fill-quinary 基底冲突，故双序列格不设
              // data-level，强度完全走 color-mix 百分比 = level*25%）。
              const dualStyle: React.CSSProperties | undefined = dual
                ? {
                    backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${color} ${cell.level * 25}%, transparent) 0 50%, color-mix(in srgb, ${color2} ${cell.level2 * 25}%, transparent) 50% 100%)`,
                  }
                : undefined;
              const tip = dual
                ? `${cell.date}: ${seriesNames?.[0] ?? ""} ${formatValue(cell.value)} · ${seriesNames?.[1] ?? ""} ${(formatValue2 ?? formatValue)(cell.value2)}`
                : `${cell.date}: ${formatValue(cell.value)}${unitText ? ` ${unitText}` : ""}${cell.count > 0 ? ` (${cell.count} ${countText})` : ""}`;
              return (
                <div
                  key={i}
                  className="usage-heatmap-cell"
                  data-level={dual ? undefined : cell.level}
                  data-tip={tip}
                  style={dualStyle}
                />
              );
            })}
          </div>
        </div>
        {/* 图例：双序列 = 两组并排（系列名 + 各自色阶）；单序列 = 原样 */}
        {dual ? (
          <div className="usage-heatmap-legend-group">
            {(
              [
                { name: seriesNames?.[0] ?? "", c: color },
                { name: seriesNames?.[1] ?? "", c: color2 ?? "" },
              ] as const
            ).map((series, si) => (
              <div className="usage-heatmap-legend" key={si}>
                <span className="usage-heatmap-legend-name">{series.name}</span>
                <span>{getString("common-legend-less")}</span>
                {[0, 1, 2, 3, 4].map((level) => (
                  <div
                    key={level}
                    className="usage-heatmap-legend-cell"
                    style={{
                      background:
                        level === 0 ? "var(--fill-quinary)" : series.c,
                      opacity: level === 0 ? 1 : level * 0.25 || 0.25,
                    }}
                  />
                ))}
                <span>{getString("common-legend-more")}</span>
              </div>
            ))}
          </div>
        ) : (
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
        )}
      </div>
      {/* 浮动 tooltip 单例（aria-hidden：装饰层，无障碍信息由网格 aria-label 汇总） */}
      <div
        ref={tooltipRef}
        className="usage-heatmap-tooltip"
        aria-hidden="true"
      />
    </Card>
  );
});

export { Heatmap };
