/**
 * EvidenceMapTab — Phase A list view of evidence-claim relationships.
 *
 * Shows a flat list of evidence entries (title, type, excerpt, source) with
 * summary stats and a contradictions section derived from warnings. This is
 * the Phase A list view only — no graph/force-layout (Phase B is later).
 *
 * Data source: the caller passes evidence entries derived from
 * ResearchReport.bibliography (each entry carries citation text, type, excerpt,
 * itemId/noteId). Warnings (which include any contradiction descriptions
 * produced by EvidenceChain.detectContradictions in research-task.ts
 * buildResult) are rendered in a dedicated section.
 */

import React from "react";
import { getString } from "../../utils/locale";
import EmptyState from "@/components/ui/EmptyState";
import type { DimensionCoverageSnapshot } from "../../../core/research/types";

/** A single evidence entry to render. Caller maps BibliographyEntry → this shape. */
export interface EvidenceMapEntry {
  /** Display title (defaults to "Untitled" at call site if missing) */
  title?: string;
  /** Short content excerpt */
  excerpt?: string;
  /** Source URL or label */
  source?: string;
  /** Evidence type (pdf-text, webpage, academic-search, imported, etc.) */
  type?: string;
  /** Parent Zotero item ID when linked to a library item */
  parentItemId?: number;
  /** Zotero note ID when this evidence is stored as a note */
  noteId?: number;
  /** Source-based confidence ('high' | 'medium' | 'low') */
  confidence?: "high" | "medium" | "low";
}

interface EvidenceMapTabProps {
  evidenceEntries: EvidenceMapEntry[];
  /**
   * Warnings produced by the pipeline. In research-task.ts buildResult these
   * include EvidenceChain.detectContradictions() descriptions (when links exist)
   * alongside stagnation/quality/hypothesis warnings. We surface the ones that
   * look like contradiction descriptions in the contradictions section.
   */
  warnings?: string[];
  /**
   * Per-dimension coverage snapshot from checkDimensionCoverage. When present,
   * rendered as a radar chart so users can see which discovered dimensions the
   * report actually cites evidence for. Optional — absent for reports that
   * predate this field or where CoverageCheck didn't run.
   */
  dimensionCoverage?: DimensionCoverageSnapshot;
}

// Heuristic: EvidenceChain.detectContradictions emits descriptions containing
// the words "supports" and "contradicts". Used to split warnings from
// contradictions without coupling this component to EvidenceChain internals.
//
// UX-M30: 后端 formatConflictReport（BeliefRevisor.ts）目前只生成英文 header
// （"... evidence both supports and contradicts linked claims"），且结构化的
// Conflict[] 只存于 pipeline 内部 state.mutable._beliefConflicts，未进入
// ResearchReport —— 前端拿不到结构化字段（改动后端超出本次修复范围）。
// 故在前端扩展启发式：
//   1. 匹配 "[beliefrevisor]" 标记（后端冲突报告的稳定前缀）；
//   2. 英文 "supports" + "contradicts" 同时出现；
//   3. 中文关键词（支持/反对、矛盾/抵触）同时出现。
// 局限：其他语言生成的 warning 文本仍无法识别；根治需后端把 conflicts
// 结构化进 ResearchReport（届时可直接删掉本启发式）。
function looksLikeContradiction(text: string): boolean {
  const lower = text.toLowerCase();
  // 后端 formatConflictReport 的稳定标记，命中即视为冲突报告
  if (lower.includes("[beliefrevisor]")) return true;
  // 英文启发式（后端当前输出）
  if (lower.includes("supports") && lower.includes("contradicts")) return true;
  // 中文启发式：需同时出现"支持类"与"反对/矛盾类"词，避免单关键词误报
  const zhSupport = /支持|支撑/.test(text);
  const zhContra = /反对|矛盾|抵触|牴觸|牾/.test(text);
  return zhSupport && zhContra;
}

export function EvidenceMapTab({
  evidenceEntries,
  warnings,
  dimensionCoverage,
}: EvidenceMapTabProps): React.ReactElement {
  const entries = evidenceEntries ?? [];
  const allWarnings = warnings ?? [];

  // Split warnings: contradictions get their own section, the rest render inline.
  const contradictions = allWarnings.filter(looksLikeContradiction);
  const otherWarnings = allWarnings.filter((w) => !looksLikeContradiction(w));

  // Linked claims are not available from BibliographyEntry alone (Phase A).
  // Surface the count of entries that carry a parentItemId / noteId as the
  // "linked claims" proxy so the stat is meaningful without false precision.
  const linkedCount = entries.filter(
    (e) => (e.parentItemId ?? 0) > 0 || (e.noteId ?? 0) > 0,
  ).length;

  const isEmpty =
    entries.length === 0 &&
    contradictions.length === 0 &&
    otherWarnings.length === 0;

  if (isEmpty) {
    return <EmptyState desc={getString("research-evidence-map-empty")} />;
  }

  return (
    <div className="research-dash-evidence-map">
      {/* Summary stats */}
      <div className="research-dash-evidence-map-stats">
        <div className="research-dash-evidence-map-stat">
          <span className="research-dash-evidence-map-stat-value">
            {entries.length}
          </span>
          <span className="research-dash-evidence-map-stat-label">
            {getString("research-evidence-map-stat-entries")}
          </span>
        </div>
        <div className="research-dash-evidence-map-stat">
          <span className="research-dash-evidence-map-stat-value">
            {linkedCount}
          </span>
          <span className="research-dash-evidence-map-stat-label">
            {getString("research-evidence-map-stat-linked")}
          </span>
        </div>
        <div className="research-dash-evidence-map-stat">
          <span className="research-dash-evidence-map-stat-value">
            {contradictions.length}
          </span>
          <span className="research-dash-evidence-map-stat-label">
            {getString("common-conflict")}
          </span>
        </div>
      </div>

      {/* Dimension coverage radar (only when structured coverage data exists) */}
      {dimensionCoverage && dimensionCoverage.dimensions.length > 0 && (
        <CoverageRadar snapshot={dimensionCoverage} />
      )}

      {/* Contradictions (only when present) */}
      {contradictions.length > 0 && (
        <section className="research-dash-evidence-map-section research-dash-evidence-map-contradictions">
          <h3 className="research-dash-evidence-map-section-title">
            {getString("common-conflict")}
          </h3>
          <ul className="research-dash-evidence-map-contradiction-list">
            {contradictions.map((c, i) => (
              <li
                key={i}
                className="research-dash-evidence-map-contradiction-item"
              >
                {c}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Evidence list */}
      {entries.length > 0 && (
        <section className="research-dash-evidence-map-section">
          <h3 className="research-dash-evidence-map-section-title">
            {getString("common-evidence")}
          </h3>
          <ul className="research-dash-evidence-map-list">
            {entries.map((entry, i) => {
              const title = entry.title?.trim() || getString("common-untitled");
              return (
                <li key={i} className="research-dash-evidence-map-item">
                  <div className="research-dash-evidence-map-item-header">
                    <span className="research-dash-evidence-map-item-title">
                      {title}
                    </span>
                    {entry.type && entry.type !== "pdf-text" && (
                      <span className="research-dash-evidence-type-badge">
                        {entry.type}
                      </span>
                    )}
                    {entry.confidence && (
                      <span className={`research-dash-confidence-badge research-dash-confidence-${entry.confidence}`}>
                        {entry.confidence}
                      </span>
                    )}
                  </div>
                  {entry.excerpt && (
                    <div className="research-dash-evidence-map-item-excerpt">
                      {entry.excerpt}
                    </div>
                  )}
                  {entry.source && (
                    <div className="research-dash-evidence-map-item-source">
                      {entry.source}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Other warnings (non-contradiction) */}
      {otherWarnings.length > 0 && (
        <section className="research-dash-evidence-map-section research-dash-evidence-map-warnings">
          <h3 className="research-dash-evidence-map-section-title">
            {getString("research-evidence-map-warnings-title")}
          </h3>
          <ul className="research-dash-evidence-map-warning-list">
            {otherWarnings.map((w, i) => (
              <li key={i} className="research-dash-evidence-map-warning-item">
                {w}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ==================== CoverageRadar ==================== */

/**
 * Pure-SVG radar chart for per-dimension coverage. No chart-lib dependency.
 *
 * Each discovered dimension is an axis radiating from center. A dimension is
 * plotted at the outer ring when `covered` (cited ≥1 matching item) and at
 * the center (value 0) when not — giving an instant visual of "which aspects
 * of the question does this report actually back with citations".
 *
 * Degenerate cases: 1–2 dimensions can't form a polygon, so we render a
 * simple covered/uncovered bar list instead of a misleading "radar".
 */
const RADAR_SIZE = 220;
const RADAR_PADDING = 56; // room for axis labels
const RADIRUS_MAX = (RADAR_SIZE - RADAR_PADDING * 2) / 2;
const RADAR_CENTER = RADAR_SIZE / 2;
const RADAR_RINGS = [0.25, 0.5, 0.75, 1.0]; // background grid rings

function CoverageRadar({
  snapshot,
}: {
  snapshot: DimensionCoverageSnapshot;
}): React.ReactElement {
  const dims = snapshot.dimensions;
  const n = dims.length;

  // Title + ratio summary (always shown).
  const ratioPct = Math.round(snapshot.ratio * 100);
  const threshPct = Math.round(snapshot.threshold * 100);

  // Degenerate: ≤2 dimensions — a radar is not meaningful; render a compact list.
  if (n <= 2) {
    return (
      <section className="research-dash-evidence-map-section research-dash-coverage">
        <h3 className="research-dash-evidence-map-section-title">
          {getString("research-evidence-map-coverage-title")}
        </h3>
        <div className="research-dash-coverage-summary">
          {getString("research-evidence-map-coverage-ratio", {
            args: {
              covered: snapshot.coveredCount,
              total: snapshot.totalCount,
              pct: ratioPct,
            },
          })}
        </div>
        <ul className="research-dash-coverage-list">
          {dims.map((d, i) => (
            <li
              key={i}
              className={`research-dash-coverage-item${d.covered ? " is-covered" : " is-missed"}`}
            >
              <span className="research-dash-coverage-item-mark">
                {d.covered ? "●" : "○"}
              </span>
              <span className="research-dash-coverage-item-label">
                {truncateDim(d.dimension)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  // Polygon points for the coverage shape (covered→outer, missed→center).
  const points = dims.map((d, i) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2; // start at top
    const r = d.covered ? RADIRUS_MAX : 0;
    return {
      x: RADAR_CENTER + Math.cos(angle) * r,
      y: RADAR_CENTER + Math.sin(angle) * r,
    };
  });
  const polygon = points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

  return (
    <section className="research-dash-evidence-map-section research-dash-coverage">
      <h3 className="research-dash-evidence-map-section-title">
        {getString("research-evidence-map-coverage-title")}
      </h3>
      <div className="research-dash-coverage-summary">
        {getString("research-evidence-map-coverage-ratio", {
          args: {
            covered: snapshot.coveredCount,
            total: snapshot.totalCount,
            pct: ratioPct,
          },
        })}
        {snapshot.ratio < snapshot.threshold && (
          <span className="research-dash-coverage-below-threshold">
            {" "}
            {getString("research-evidence-map-coverage-below-threshold", {
              args: { pct: threshPct },
            })}
          </span>
        )}
      </div>
      <div className="research-dash-coverage-radar">
        <svg
          width={RADAR_SIZE}
          height={RADAR_SIZE}
          viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
          role="img"
          aria-label={getString("research-evidence-map-coverage-title")}
        >
          {/* Background grid rings (regular polygons) */}
          {RADAR_RINGS.map((ring, ri) => {
            const ringPoints = dims
              .map((_, i) => {
                const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
                const r = RADIRUS_MAX * ring;
                return `${(RADAR_CENTER + Math.cos(angle) * r).toFixed(1)},${(RADAR_CENTER + Math.sin(angle) * r).toFixed(1)}`;
              })
              .join(" ");
            return (
              <polygon
                key={ri}
                points={ringPoints}
                className="research-dash-coverage-grid-ring"
                fill="none"
              />
            );
          })}
          {/* Axes from center to each vertex */}
          {dims.map((_, i) => {
            const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
            return (
              <line
                key={i}
                x1={RADAR_CENTER}
                y1={RADAR_CENTER}
                x2={RADAR_CENTER + Math.cos(angle) * RADIRUS_MAX}
                y2={RADAR_CENTER + Math.sin(angle) * RADIRUS_MAX}
                className="research-dash-coverage-axis"
              />
            );
          })}
          {/* Coverage polygon */}
          <polygon points={polygon} className="research-dash-coverage-shape" />
          {/* Dimension labels at axis tips */}
          {dims.map((d, i) => {
            const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
            const labelR = RADIRUS_MAX + 14;
            const lx = RADAR_CENTER + Math.cos(angle) * labelR;
            const ly = RADAR_CENTER + Math.sin(angle) * labelR;
            // Anchor: left half → end (right-aligned), right half → start.
            const anchor =
              Math.cos(angle) < -0.1
                ? "end"
                : Math.cos(angle) > 0.1
                  ? "start"
                  : "middle";
            return (
              <text
                key={i}
                x={lx}
                y={ly}
                textAnchor={anchor}
                dominantBaseline="middle"
                className={`research-dash-coverage-label${d.covered ? "" : " is-missed"}`}
              >
                {truncateDim(d.dimension)}
              </text>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

/** Truncate a dimension label for radar display (keeps the chart readable). */
function truncateDim(text: string, max = 18): string {
  const t = text.trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}
