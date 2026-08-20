/**
 * CoverageHeatmap — metacognitive knowledge-boundary visualization (C18).
 *
 * Renders the brain's domain × level coverage matrix as a colored grid.
 * Each cell's background intensity reflects concept count; sparse/zero
 * cells (the knowledge boundary — "what you don't know you don't know")
 * stay pale, making under-explored intersections visible at a glance.
 *
 * Data source: brain.getCoverageMatrix bridge method →
 * BrainKnowledgeStore.getCoverageMatrix() (GROUP BY domain, level).
 *
 * Collapsible: hidden by default (toggle button) so it doesn't crowd the
 * concepts tab for users who only want the list view.
 */
import React, { useCallback, useEffect, useState } from "react";
import { brainRequest } from "../shared";
import { getString } from "../../../utils/locale";
import type { CoverageMatrix, BrainLevel } from "../../../../types/brain";
import type { DiscoveryCoverageMatrix } from "../../../../types/discovery";
import { ChevronDownIcon } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { LoadingState } from "@/components/ui/LoadingState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Button from "@/components/ui/button";

const LEVEL_LABELS: Record<BrainLevel, string> = {
  L1: "L1",
  L2: "L2",
  L3: "L3",
  L4: "L4",
  L5: "L5",
};

/** Map a 0-1 density to a CSS background opacity (more concepts → deeper blue). */
function densityStyle(count: number, maxCount: number): React.CSSProperties {
  if (count <= 0 || maxCount <= 0) return {};
  const ratio = Math.min(count / maxCount, 1);
  // Interpolate alpha from 0.08 (barely visible) to 0.55 (deep).
  const alpha = 0.08 + ratio * 0.47;
  return {
    backgroundColor: `color-mix(in srgb, var(--accent-blue) ${(alpha * 100).toFixed(0)}%, transparent)`,
  };
}

interface CitationCoverageStats {
  citesEdges: number;
  citedByEdges: number;
  similarEdges: number;
  relatedEdges: number;
  totalEdges: number;
  itemsWithRelations: number;
  sampledItems: number;
}

export function CoverageHeatmap(): React.ReactElement | null {
  const [matrix, setMatrix] = useState<CoverageMatrix | null>(null);
  const [discoveryMatrix, setDiscoveryMatrix] =
    useState<DiscoveryCoverageMatrix | null>(null);
  const [citationStats, setCitationStats] =
    useState<CitationCoverageStats | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Unified coverage: Brain (domain × level) + Discovery (domain × entity_type).
      const result = await brainRequest<{
        brain: CoverageMatrix | null;
        discovery: DiscoveryCoverageMatrix | null;
        citation: CitationCoverageStats | null;
      }>("brain.getUnifiedCoverage");
      if (result) {
        setMatrix(result.brain);
        setDiscoveryMatrix(result.discovery);
        setCitationStats(result.citation);
        if (
          !result.brain &&
          !result.discovery &&
          !result.citation?.totalEdges
        ) {
          setError("empty");
        }
      } else {
        setError("failed");
      }
    } catch (e: any) {
      setError(e?.message || "failed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (expanded && !matrix && !discoveryMatrix && !loading && !error) {
      void load();
    }
  }, [expanded, matrix, discoveryMatrix, loading, error, load]);

  // Don't render the toggle at all when both subsystems are unavailable.
  if (error === "disabled") return null;

  // Compute max cell count for density scaling across BOTH matrices (shared scale).
  const brainMax = matrix
    ? Math.max(1, ...matrix.cells.flatMap((row) => row.map((c) => c.count)))
    : 0;
  const discoveryMax = discoveryMatrix
    ? Math.max(
        1,
        ...discoveryMatrix.cells.flatMap((row) => row.map((c) => c.count)),
      )
    : 0;
  const maxCount = Math.max(brainMax, discoveryMax, 1);

  return (
    <div className="leadero-brain-coverage">
      <Button
        variant="ghost"
        size="sm"
        className="leadero-brain-coverage-toggle"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
      >
        <ChevronDownIcon
          size={ICON.xs}
          className={`chevron-toggle${expanded ? " expanded" : ""}`}
        />
        {getString("brain-coverage-title")}
        {((matrix && matrix.totalConcepts > 0) ||
          (discoveryMatrix && discoveryMatrix.totalEntities > 0)) && (
          <span className="leadero-brain-coverage-summary">
            {getString("brain-coverage-unified-summary", {
              args: {
                concepts: matrix?.totalConcepts ?? 0,
                entities: discoveryMatrix?.totalEntities ?? 0,
              },
            })}
          </span>
        )}
      </Button>

      {expanded && (
        <div className="leadero-brain-coverage-body">
          {loading && (
            <LoadingState inline title={getString("common-loading")} />
          )}
          {error && error !== "disabled" && error !== "empty" && (
            <ErrorBanner message={getString("brain-coverage-load-failed")} />
          )}
          {error === "empty" && !loading && (
            <div className="leadero-brain-coverage-empty">
              {getString("brain-coverage-empty")}
            </div>
          )}
          {matrix && matrix.totalConcepts > 0 && (
            <div className="leadero-brain-coverage-table-wrap">
              <Table className="leadero-brain-coverage-table">
                <TableHeader>
                  <TableRow>
                    <TableHead aria-label="domain" />
                    {matrix.levels.map((lv) => (
                      <TableHead key={lv} scope="col">
                        {LEVEL_LABELS[lv]}
                      </TableHead>
                    ))}
                    <TableHead
                      scope="col"
                      className="leadero-brain-coverage-total-col"
                    >
                      {getString("brain-coverage-total")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matrix.domains.map((domain, di) => (
                    <TableRow key={domain}>
                      <TableHead
                        scope="row"
                        className="leadero-brain-coverage-domain"
                      >
                        {domain}
                      </TableHead>
                      {matrix.levels.map((lv, li) => {
                        const cell = matrix.cells[di]?.[li];
                        const count = cell?.count ?? 0;
                        const conf = cell?.avgConfidence ?? 0;
                        return (
                          <TableCell
                            key={lv}
                            style={densityStyle(count, maxCount)}
                            className={
                              count === 0
                                ? "leadero-brain-coverage-cell is-empty"
                                : "leadero-brain-coverage-cell"
                            }
                            title={
                              count > 0
                                ? `${domain} · ${lv}: ${count} concept(s), ${Math.round(conf * 100)}% avg confidence`
                                : `${domain} · ${lv}: no concepts yet`
                            }
                          >
                            {count > 0 ? count : ""}
                          </TableCell>
                        );
                      })}
                      <TableCell className="leadero-brain-coverage-total-cell">
                        {matrix.domainTotals[di] ?? 0}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="leadero-brain-coverage-legend">
                {getString("brain-coverage-legend")}
              </p>
            </div>
          )}

          {/* Discovery coverage (domain × entity_type) — breadth of tracked entities */}
          {discoveryMatrix && discoveryMatrix.totalEntities > 0 && (
            <div className="leadero-brain-coverage-table-wrap leadero-brain-coverage-discovery">
              <h4 className="leadero-brain-coverage-subtitle">
                {getString("brain-coverage-discovery-title")}
              </h4>
              <Table className="leadero-brain-coverage-table">
                <TableHeader>
                  <TableRow>
                    <TableHead aria-label="domain" />
                    {discoveryMatrix.entityTypes.map((et) => (
                      <TableHead key={et} scope="col">
                        {et}
                      </TableHead>
                    ))}
                    <TableHead
                      scope="col"
                      className="leadero-brain-coverage-total-col"
                    >
                      {getString("brain-coverage-total")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {discoveryMatrix.domains.map((domain, di) => (
                    <TableRow key={domain}>
                      <TableHead
                        scope="row"
                        className="leadero-brain-coverage-domain"
                      >
                        {domain}
                      </TableHead>
                      {discoveryMatrix.entityTypes.map((et, ti) => {
                        const cell = discoveryMatrix.cells[di]?.[ti];
                        const count = cell?.count ?? 0;
                        const conf = cell?.avgConfidence ?? 0;
                        return (
                          <TableCell
                            key={et}
                            style={densityStyle(count, maxCount)}
                            className={
                              count === 0
                                ? "leadero-brain-coverage-cell is-empty"
                                : "leadero-brain-coverage-cell"
                            }
                            title={
                              count > 0
                                ? `${domain} · ${et}: ${count} entit(ies), ${Math.round(conf * 100)}% avg confidence`
                                : `${domain} · ${et}: no entities tracked`
                            }
                          >
                            {count > 0 ? count : ""}
                          </TableCell>
                        );
                      })}
                      <TableCell className="leadero-brain-coverage-total-cell">
                        {discoveryMatrix.domainTotals[di] ?? 0}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="leadero-brain-coverage-legend">
                {getString("brain-coverage-discovery-legend")}
              </p>
            </div>
          )}

          {/* Citation network density (C18) — flat stats, not a matrix */}
          {citationStats && citationStats.totalEdges >= 0 && (
            <div className="leadero-brain-coverage-citation">
              <h4 className="leadero-brain-coverage-subtitle">
                {getString("brain-coverage-citation-title")}
              </h4>
              <div className="leadero-brain-coverage-citation-stats">
                <span className="leadero-brain-coverage-citation-stat">
                  {getString("brain-coverage-citation-cites", {
                    args: { count: citationStats.citesEdges },
                  })}
                </span>
                <span className="leadero-brain-coverage-citation-stat">
                  {getString("brain-coverage-citation-cited-by", {
                    args: { count: citationStats.citedByEdges },
                  })}
                </span>
                <span className="leadero-brain-coverage-citation-stat">
                  {getString("brain-coverage-citation-similar", {
                    args: { count: citationStats.similarEdges },
                  })}
                </span>
              </div>
              <p className="leadero-brain-coverage-legend">
                {getString("brain-coverage-citation-legend", {
                  args: {
                    items: citationStats.itemsWithRelations,
                    sampled: citationStats.sampledItems,
                  },
                })}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
