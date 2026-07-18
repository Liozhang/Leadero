/**
 * JournalMetricCard — full quality card for a single journal (mode 'metric').
 *
 * Shows every signal available on JournalMetric: JCR metrics, CAS quartile
 * (major + minors), risk flags (warning list / Beall's predatory), and
 * OpenAlex supplementary stats when sourced from OpenAlex.
 *
 * @module react/components/JournalSearch/JournalMetricCard
 */

import React from 'react';
import { getString } from '../../utils/locale';
import type { JournalMetric } from '../../../types/journalSearch';
import { getQuartileColor, formatQuartile } from './types';

interface JournalMetricCardProps {
  metric: JournalMetric;
}

export function JournalMetricCard({ metric }: JournalMetricCardProps): React.ReactElement {
  const isLocal = metric.source === 'local';
  const hasJcr = metric.jif != null || metric.jifQuartile != null || metric.jci != null;
  const hasCass = metric.cassQuartile != null;
  const hasRisk = !!metric.warningLevel || !!metric.isPredatory;
  const hasOpenalex = metric.openalexWorksCount != null || metric.openalexH5Index != null || !!metric.homepageUrl;

  return (
    <div className="journal-metric-card">
      <div className="journal-metric-header">
        <span className="journal-metric-title">{metric.name}</span>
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

      {hasJcr && (
        <MetricSection title={getString('journal-jcr-section')}>
          {metric.jif != null && (
            <MetricRow label={getString('journal-jif-label')} value={metric.jif.toFixed(2)} />
          )}
          {metric.fiveYearJif != null && (
            <MetricRow label={getString('journal-five-year-jif-label')} value={metric.fiveYearJif.toFixed(2)} />
          )}
          {metric.jci != null && (
            <MetricRow label={getString('journal-jci-label')} value={metric.jci.toFixed(2)} />
          )}
          {metric.jifQuartile && (
            <MetricRow
              label={getString('journal-quartile-label')}
              value={
                <span className="journal-quartile-badge" style={{ color: getQuartileColor(metric.jifQuartile) }}>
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
                <span className="journal-quartile-badge" style={{ color: getQuartileColor(metric.cassQuartile) }}>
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
                    <span style={{ color: getQuartileColor(m.quartile) }}>{formatQuartile(m.quartile)}</span>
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
              <span className="journal-risk-badge is-predatory">
                {getString('journal-predatory-label')}
                {metric.predatoryCategory ? ` (${metric.predatoryCategory})` : ''}
              </span>
            </div>
          )}
        </MetricSection>
      )}

      {hasOpenalex && (
        <MetricSection title={getString('journal-source-openalex')}>
          {metric.openalexWorksCount != null && (
            <MetricRow label={getString('journal-works-count-label')} value={metric.openalexWorksCount.toLocaleString()} />
          )}
          {metric.openalexH5Index != null && (
            <MetricRow label={getString('journal-h5-index-label')} value={String(metric.openalexH5Index)} />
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
    </div>
  );
}

function MetricSection({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <div className="journal-metric-section">
      <div className="journal-metric-section-title">{title}</div>
      {children}
    </div>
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
