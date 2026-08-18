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
import React from 'react';
import { getString } from '../../utils/locale';
import type { JournalMetric } from '../../../types/journalSearch';
import { normalizeQuartile, formatQuartile } from './types';

interface JournalMetricCardProps {
  metric: JournalMetric;
}

export function JournalMetricCard({ metric }: JournalMetricCardProps): React.ReactElement {
  const isLocal = metric.source === 'local';
  const hasJcr = metric.jif != null || metric.jifQuartile != null || metric.jci != null;
  const hasCass = metric.cassQuartile != null;
  const hasRisk = !!metric.warningLevel || !!metric.isPredatory;

  // Overview section: research scope + academic indices + publishing metadata.
  // All sourced from OpenAlex (local tables have none of this).
  const hasTopics = !!metric.topics && metric.topics.length > 0;
  const hasAcademicIndices = metric.hIndex != null || metric.i10Index != null || metric.twoYearMeanCitedness != null;
  const hasPublishingMeta = !!metric.countryCode || metric.firstPublicationYear != null
    || metric.apcUsd != null || metric.isOpenAccess != null || metric.isInDoaj != null;
  const hasOverview = hasTopics || hasAcademicIndices || hasPublishingMeta
    || metric.openalexWorksCount != null || metric.openalexH5Index != null || !!metric.homepageUrl;

  return (
    <Card className="journal-metric-card">
      <div className="journal-metric-header">
        <span className="journal-metric-title" title={metric.name}>{metric.name}</span>
        <span className={`journal-source-badge${isLocal ? ' is-local' : ' is-openalex'}`}>
          {getString(isLocal ? 'journal-source-local' : 'journal-source-openalex')}
        </span>
      </div>

      {(metric.issn || metric.eissn || metric.publisher) && (
        <div className="journal-metric-ids">
          {metric.issn && <span>ISSN: {metric.issn}</span>}
          {metric.eissn && <span>eISSN: {metric.eissn}</span>}
          {metric.publisher && <span className="journal-metric-publisher">{metric.publisher}</span>}
        </div>
      )}

      {hasOverview && (
        <MetricSection title={getString('journal-overview-section')}>
          {/* Research scope — the closest thing to a "description". */}
          {hasTopics && (
            <div className="journal-topics">
              <span className="journal-metric-label">{getString('journal-topics-label')}</span>
              <div className="journal-topics-list">
                {metric.topics!.map((t, idx) => (
                  <span key={idx} className="journal-topic">
                    {t.displayName}{t.field ? ` · ${t.field}` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}
          {/* Academic indices. */}
          {metric.hIndex != null && (
            <MetricRow label={getString('journal-h-index-label')} value={metric.hIndex.toLocaleString()} />
          )}
          {metric.i10Index != null && (
            <MetricRow label={getString('journal-i10-index-label')} value={metric.i10Index.toLocaleString()} />
          )}
          {metric.twoYearMeanCitedness != null && (
            <MetricRow label={getString('journal-2yr-citedness-label')} value={metric.twoYearMeanCitedness.toFixed(2)} />
          )}
          {metric.openalexWorksCount != null && (
            <MetricRow label={getString('journal-works-count-label')} value={metric.openalexWorksCount.toLocaleString()} />
          )}
          {metric.openalexH5Index != null && (
            <MetricRow label={getString('journal-h5-index-label')} value={String(metric.openalexH5Index)} />
          )}
          {/* Publishing metadata. */}
          {hasPublishingMeta && (
            <div className="journal-publishing-meta">
              {metric.countryCode && <span>{metric.countryCode}</span>}
              {metric.firstPublicationYear != null && (
                <span>{getString('journal-since-year', { args: { year: metric.firstPublicationYear } })}</span>
              )}
              {metric.apcUsd != null && (
                <span>{getString('journal-apc-label', { args: { amount: metric.apcUsd.toLocaleString() } })}</span>
              )}
              {metric.isOpenAccess && <span className="journal-oa-badge">{getString('journal-oa-label')}</span>}
              {metric.isInDoaj && <span className="journal-oa-badge">{getString('journal-doaj-label')}</span>}
            </div>
          )}
          {metric.homepageUrl && (
            <div className="journal-metric-row">
              <a className="journal-homepage-link" href={metric.homepageUrl} target="_blank" rel="noreferrer">
                {metric.homepageUrl}
              </a>
            </div>
          )}
        </MetricSection>
      )}

      {hasJcr && (
        <MetricSection title={getString('journal-jcr-section')}>
          {metric.jif != null && (
            <MetricRow label={getString('journal-jif-label')} value={metric.jif.toFixed(1)} />
          )}
          {metric.fiveYearJif != null && (
            <MetricRow label={getString('journal-five-year-jif-label')} value={metric.fiveYearJif.toFixed(1)} />
          )}
          {metric.jci != null && (
            <MetricRow label={getString('journal-jci-label')} value={metric.jci.toFixed(2)} />
          )}
          {metric.jifQuartile && (
            <MetricRow
              label={getString('journal-quartile-label')}
              value={
                <span className="journal-quartile-badge" data-quartile={normalizeQuartile(metric.jifQuartile) ?? ""}>
                  {formatQuartile(metric.jifQuartile)}
                </span>
              }
            />
          )}
          {metric.jifRank != null && (
            <MetricRow label={getString('journal-rank-label')} value={String(metric.jifRank)} />
          )}
          {metric.totalCites != null && (
            <MetricRow label={getString('journal-total-cites-label')} value={metric.totalCites.toLocaleString()} />
          )}
          {metric.totalArticles != null && (
            <MetricRow label={getString('journal-total-articles-label')} value={metric.totalArticles.toLocaleString()} />
          )}
        </MetricSection>
      )}

      {hasCass && (
        <MetricSection title={getString('journal-cass-section')}>
          {metric.cassQuartile != null && (
            <MetricRow
              label={getString('journal-cass-quartile-label')}
              value={
                <span className="journal-quartile-badge" data-quartile={normalizeQuartile(metric.cassQuartile) ?? ""}>
                  {formatQuartile(metric.cassQuartile)}
                </span>
              }
            />
          )}
          {metric.cassCategory && (
            <MetricRow
              label={getString('journal-cass-category-label')}
              value={`${metric.cassCategory}${metric.cassCategoryEn ? ` (${metric.cassCategoryEn})` : ''}`}
            />
          )}
          {metric.cassIsTop != null && metric.cassIsTop && (
            <MetricRow label={getString('journal-is-top-label')} value="★" />
          )}
          {metric.cassMinorCategories && metric.cassMinorCategories.length > 0 && (
            <div className="journal-minor-categories">
              <span className="journal-metric-label">{getString('journal-minor-categories-label')}</span>
              <div className="journal-minor-categories-list">
                {metric.cassMinorCategories.map((m, idx) => (
                  <span key={idx} className="journal-minor-category">
                    <span data-quartile={normalizeQuartile(m.quartile) ?? ""}>{formatQuartile(m.quartile)}</span>
                    {' '}
                    {m.nameCn || m.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </MetricSection>
      )}

      {hasRisk && (
        <MetricSection title={getString('journal-risk-section')}>
          {metric.warningLevel && (
            <div className="journal-risk-row">
              <span className="journal-risk-badge is-warning">
                {getString('journal-warning-label')}
                {metric.warningLevel ? `: ${metric.warningLevel}` : ''}
              </span>
              {metric.warningReason && <span className="journal-risk-reason">{metric.warningReason}</span>}
            </div>
          )}
          {metric.isPredatory && (
            <div className="journal-risk-row">
              <span className="journal-risk-badge is-predatory" title={getString('journal-predatory-data-year')}>
                {getString('journal-predatory-label')}
                {metric.predatoryCategory ? ` (${metric.predatoryCategory})` : ''}
              </span>
            </div>
          )}
        </MetricSection>
      )}
    </Card>
  );
}

function MetricSection({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <Card className="journal-metric-section">
      <div className="journal-metric-section-title">{title}</div>
      {children}
    </Card>
  );
}

function MetricRow({ label, value }: { label: string; value: React.ReactNode }): React.ReactElement {
  return (
    <div className="journal-metric-row">
      <span className="journal-metric-label">{label}</span>
      <span className="journal-metric-value">{value}</span>
    </div>
  );
}

export default JournalMetricCard;
