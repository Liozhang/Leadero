/**
 * JournalMetricCard — full quality card for a single journal (mode 'metric').
 *
 * Shows every signal available on JournalMetric: JCR metrics, CAS quartile
 * (major + minors), risk flags (warning list / Beall's predatory), and
 * OpenAlex supplementary stats when sourced from OpenAlex.
 *
 * @module react/components/JournalSearch/JournalMetricCard
 */

import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../utils/locale";
import type { JournalMetric } from "../../../types/journalSearch";
import { normalizeQuartile, formatQuartile } from "./types";

interface JournalMetricCardProps {
  metric: JournalMetric;
}

export function JournalMetricCard({
  metric,
}: JournalMetricCardProps): React.ReactElement {
  const isLocal = metric.source === "local";
  const hasJcr =
    metric.jif != null || metric.jifQuartile != null || metric.jci != null;
  const hasCass = metric.cassQuartile != null;
  const hasRisk = !!metric.warningLevel || !!metric.isPredatory;

  // Overview section: research scope + academic indices + publishing metadata.
  // All sourced from OpenAlex (local tables have none of this).
  const hasTopics = !!metric.topics && metric.topics.length > 0;
  const hasAcademicIndices =
    metric.hIndex != null ||
    metric.i10Index != null ||
    metric.twoYearMeanCitedness != null;
  const hasPublishingMeta =
    !!metric.countryCode ||
    metric.firstPublicationYear != null ||
    metric.apcUsd != null ||
    metric.isOpenAccess != null ||
    metric.isInDoaj != null;
  const hasOverview =
    hasTopics ||
    hasAcademicIndices ||
    hasPublishingMeta ||
    metric.openalexWorksCount != null ||
    metric.openalexH5Index != null ||
    !!metric.homepageUrl;

  return (
    <Card className="flex flex-col gap-[var(--space-2-5)] p-[var(--space-3)] bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)]">
      <div className="grid grid-cols-[1fr_auto] gap-[var(--space-2)] items-baseline">
        <span
          className="font-[family-name:var(--ui-family-display)] text-[length:var(--text-lg)] font-semibold text-[color:var(--fill-primary)] overflow-hidden text-ellipsis whitespace-nowrap min-w-0"
          title={metric.name}
        >
          {metric.name}
        </span>
        <span
          className={`inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-medium ${isLocal ? "bg-[var(--accent-green-bg)] text-[color:var(--accent-green-dark)]" : "bg-[var(--accent-blue-bg)] text-[color:var(--accent-blue-dark)]"}`}
        >
          {getString(
            isLocal ? "journal-source-local" : "journal-source-openalex",
          )}
        </span>
      </div>

      {(metric.issn || metric.eissn || metric.publisher) && (
        <div className="flex gap-[var(--space-2-5)] flex-wrap text-[length:var(--text-sm)] text-[color:var(--fill-secondary)]">
          {metric.issn && <span>ISSN: {metric.issn}</span>}
          {metric.eissn && <span>eISSN: {metric.eissn}</span>}
          {metric.publisher && (
            <span className="italic">{metric.publisher}</span>
          )}
        </div>
      )}

      {hasOverview && (
        <MetricSection title={getString("journal-overview-section")}>
          {/* Research scope — the closest thing to a "description". */}
          {hasTopics && (
            <div className="flex flex-col gap-[var(--space-1)]">
              <span className="text-[color:var(--fill-secondary)]">
                {getString("journal-topics-label")}
              </span>
              <div className="flex flex-wrap gap-[var(--space-1)]">
                {metric.topics!.map((t, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] bg-[var(--fill-senary)] rounded-[var(--radius-pill)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]"
                  >
                    {t.displayName}
                    {t.field ? ` · ${t.field}` : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
          {/* Academic indices. */}
          {metric.hIndex != null && (
            <MetricRow
              label={getString("journal-h-index-label")}
              value={metric.hIndex.toLocaleString()}
            />
          )}
          {metric.i10Index != null && (
            <MetricRow
              label={getString("journal-i10-index-label")}
              value={metric.i10Index.toLocaleString()}
            />
          )}
          {metric.twoYearMeanCitedness != null && (
            <MetricRow
              label={getString("journal-2yr-citedness-label")}
              value={metric.twoYearMeanCitedness.toFixed(2)}
            />
          )}
          {metric.openalexWorksCount != null && (
            <MetricRow
              label={getString("journal-works-count-label")}
              value={metric.openalexWorksCount.toLocaleString()}
            />
          )}
          {metric.openalexH5Index != null && (
            <MetricRow
              label={getString("journal-h5-index-label")}
              value={String(metric.openalexH5Index)}
            />
          )}
          {/* Publishing metadata. */}
          {hasPublishingMeta && (
            <div className="flex flex-wrap items-center gap-[var(--space-1-5)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
              {metric.countryCode && <span>{metric.countryCode}</span>}
              {metric.firstPublicationYear != null && (
                <span>
                  {getString("journal-since-year", {
                    args: { year: metric.firstPublicationYear },
                  })}
                </span>
              )}
              {metric.apcUsd != null && (
                <span>
                  {getString("journal-apc-label", {
                    args: { amount: metric.apcUsd.toLocaleString() },
                  })}
                </span>
              )}
              {metric.isOpenAccess && (
                <span className="inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-pill)] bg-[var(--accent-green-bg)] text-[color:var(--accent-green-dark)] font-medium">
                  {getString("journal-oa-label")}
                </span>
              )}
              {metric.isInDoaj && (
                <span className="inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-pill)] bg-[var(--accent-green-bg)] text-[color:var(--accent-green-dark)] font-medium">
                  {getString("journal-doaj-label")}
                </span>
              )}
            </div>
          )}
          {metric.homepageUrl && (
            <div className="grid grid-cols-[auto_1fr] gap-[var(--space-2)] items-center text-[length:var(--text-sm)]">
              <a
                className="text-[length:var(--text-sm)] text-[color:var(--accent-blue-dark)] no-underline break-all hover:underline"
                href={metric.homepageUrl}
                target="_blank"
                rel="noreferrer"
              >
                {metric.homepageUrl}
              </a>
            </div>
          )}
        </MetricSection>
      )}

      {hasJcr && (
        <MetricSection title={getString("journal-jcr-section")}>
          {metric.jif != null && (
            <MetricRow
              label={getString("journal-jif-label")}
              value={metric.jif.toFixed(1)}
            />
          )}
          {metric.fiveYearJif != null && (
            <MetricRow
              label={getString("journal-five-year-jif-label")}
              value={metric.fiveYearJif.toFixed(1)}
            />
          )}
          {metric.jci != null && (
            <MetricRow
              label={getString("journal-jci-label")}
              value={metric.jci.toFixed(2)}
            />
          )}
          {metric.jifQuartile && (
            <MetricRow
              label={getString("journal-quartile-label")}
              value={
                <span
                  className="font-semibold text-[length:var(--text-sm)] data-[quartile='1']:text-[color:var(--accent-green)] data-[quartile='2']:text-[color:var(--accent-teal)] data-[quartile='3']:text-[color:var(--accent-yellow)] data-[quartile='4']:text-[color:var(--accent-orange)] data-[quartile='']:text-[color:var(--fill-secondary)]"
                  data-quartile={normalizeQuartile(metric.jifQuartile) ?? ""}
                >
                  {formatQuartile(metric.jifQuartile)}
                </span>
              }
            />
          )}
          {metric.jifRank != null && (
            <MetricRow
              label={getString("journal-rank-label")}
              value={String(metric.jifRank)}
            />
          )}
          {metric.totalCites != null && (
            <MetricRow
              label={getString("journal-total-cites-label")}
              value={metric.totalCites.toLocaleString()}
            />
          )}
          {metric.totalArticles != null && (
            <MetricRow
              label={getString("journal-total-articles-label")}
              value={metric.totalArticles.toLocaleString()}
            />
          )}
        </MetricSection>
      )}

      {hasCass && (
        <MetricSection title={getString("journal-cass-section")}>
          {metric.cassQuartile != null && (
            <MetricRow
              label={getString("journal-cass-quartile-label")}
              value={
                <span
                  className="font-semibold text-[length:var(--text-sm)] data-[quartile='1']:text-[color:var(--accent-green)] data-[quartile='2']:text-[color:var(--accent-teal)] data-[quartile='3']:text-[color:var(--accent-yellow)] data-[quartile='4']:text-[color:var(--accent-orange)] data-[quartile='']:text-[color:var(--fill-secondary)]"
                  data-quartile={normalizeQuartile(metric.cassQuartile) ?? ""}
                >
                  {formatQuartile(metric.cassQuartile)}
                </span>
              }
            />
          )}
          {metric.cassCategory && (
            <MetricRow
              label={getString("journal-cass-category-label")}
              value={`${metric.cassCategory}${metric.cassCategoryEn ? ` (${metric.cassCategoryEn})` : ""}`}
            />
          )}
          {metric.cassIsTop != null && metric.cassIsTop && (
            <MetricRow label={getString("journal-is-top-label")} value="★" />
          )}
          {metric.cassMinorCategories &&
            metric.cassMinorCategories.length > 0 && (
              <div className="flex flex-col gap-[var(--space-1)]">
                <span className="text-[color:var(--fill-secondary)]">
                  {getString("journal-minor-categories-label")}
                </span>
                <div className="flex flex-col gap-[var(--space-0-5)]">
                  {metric.cassMinorCategories.map((m, idx) => (
                    <span
                      key={idx}
                      className="text-[length:var(--text-sm)] text-[color:var(--fill-primary)]"
                    >
                      <span data-quartile={normalizeQuartile(m.quartile) ?? ""}>
                        {formatQuartile(m.quartile)}
                      </span>{" "}
                      {m.nameCn || m.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
        </MetricSection>
      )}

      {hasRisk && (
        <MetricSection title={getString("journal-risk-section")}>
          {metric.warningLevel && (
            <div className="flex items-center gap-[var(--space-2)] flex-wrap">
              <span className="inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-semibold bg-[var(--accent-yellow-bg)] text-[color:var(--accent-yellow-text)]">
                {getString("journal-warning-label")}
                {metric.warningLevel ? `: ${metric.warningLevel}` : ""}
              </span>
              {metric.warningReason && (
                <span className="text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
                  {metric.warningReason}
                </span>
              )}
            </div>
          )}
          {metric.isPredatory && (
            <div className="flex items-center gap-[var(--space-2)] flex-wrap">
              <span
                className="inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-semibold bg-[var(--accent-red-bg)] text-[color:var(--accent-red-strong)]"
                title={getString("journal-predatory-data-year")}
              >
                {getString("journal-predatory-label")}
                {metric.predatoryCategory
                  ? ` (${metric.predatoryCategory})`
                  : ""}
              </span>
            </div>
          )}
        </MetricSection>
      )}
    </Card>
  );
}

function MetricSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <Card className="flex flex-col gap-[var(--space-1-5)] py-[var(--space-2)] px-[var(--space-2-5)] bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)] rounded-[var(--radius-md)]">
      <div className="font-[family-name:var(--ui-family-display)] text-[length:var(--text-sm)] font-semibold text-[color:var(--fill-primary)] uppercase tracking-[0.04em]">
        {title}
      </div>
      {children}
    </Card>
  );
}

function MetricRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="grid grid-cols-[auto_1fr] gap-[var(--space-2)] items-center text-[length:var(--text-sm)]">
      <span className="text-[color:var(--fill-secondary)]">{label}</span>
      <span className="text-[color:var(--fill-primary)] font-medium text-right overflow-hidden text-ellipsis whitespace-nowrap min-w-0">
        {value}
      </span>
    </div>
  );
}

export default JournalMetricCard;
