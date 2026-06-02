/**
 * CompletedResearchView — Shows a completed research report.
 * Tab bar: Report | Bibliography | Evidence.
 * Actions: Copy, Export Markdown.
 */

import React, { useState } from 'react';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import type { ResearchReport } from '../../../core/research/types';

function statusLabel(status: string): string {
  switch (status) {
    case 'completed': return 'research-status-completed';
    case 'failed': return 'research-status-failed';
    case 'cancelled': return 'research-status-cancelled';
    default: return 'research-status-' + status;
  }
}

type ReportTab = 'report' | 'bibliography' | 'evidence';

interface CompletedResearchViewProps {
  session: ResearchSessionSummary;
  onCopy: () => void;
  onExport: () => void;
}

export function CompletedResearchView({ session, onCopy, onExport }: CompletedResearchViewProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<ReportTab>('report');
  const report = session.report;

  const TABS: { id: ReportTab; labelKey: string }[] = [
    { id: 'report', labelKey: 'research-report-tab-report' },
    { id: 'bibliography', labelKey: 'research-report-tab-bibliography' },
    { id: 'evidence', labelKey: 'research-report-tab-evidence' },
  ];

  return (
    <div className="research-dash-report">
      <div className="research-dash-report-header">
        <div className="research-dash-report-question">{session.question}</div>
        {session.error && session.status !== 'completed' && (
          <div className="research-dash-report-error" style={{ fontSize: 'var(--text-xs)', color: 'var(--accent-red, #cf222e)', marginTop: 'var(--space-1)' }}>
            {session.error}
          </div>
        )}
        <div className="research-dash-report-meta">
          <span className="research-dash-report-status" style={{
            display: 'inline-block', padding: '1px 8px', borderRadius: 'var(--radius-sm)',
            fontSize: 'var(--text-xs)', fontWeight: 500,
            background: session.status === 'completed' ? 'var(--accent-green, #2da44e)'
              : session.status === 'failed' ? 'var(--accent-red, #cf222e)'
              : 'var(--fill-tertiary, #999)',
            color: '#fff', marginRight: 'var(--space-2)',
          }}>
            {getString(statusLabel(session.status))}
          </span>
          {getString('research-report-date', { date: new Date(session.updatedAt || session.createdAt).toLocaleString() })}
          {report?.confidence != null && (
            <> · {getString('research-report-confidence', { confidence: Math.round(report.confidence * 100) })}</>
          )}
        </div>
      </div>

      {/* Tab bar */}
      <div className="research-dash-report-tabs">
        {TABS.map(tab => (
          <button
            key={tab.id}
            className={`research-dash-report-tab${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {getString(tab.labelKey)}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="research-dash-report-content">
        {activeTab === 'report' && renderReportTab(report)}
        {activeTab === 'bibliography' && renderBibliographyTab(report)}
        {activeTab === 'evidence' && renderEvidenceTab(report)}
      </div>

      {/* Actions */}
      <div className="research-dash-report-actions">
        <button className="brain-btn" onClick={onCopy}>
          {getString('research-report-copy')}
        </button>
        <button className="brain-btn" onClick={onExport}>
          {getString('research-report-export')}
        </button>
      </div>
    </div>
  );
}

function renderReportTab(report: ResearchReport | null | undefined): React.ReactNode {
  if (!report) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }
  const content = report.fullContent || report.summary || '';
  if (!content) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }
  return <MarkdownRenderer content={content} />;
}

function renderBibliographyTab(report: ResearchReport | null | undefined): React.ReactNode {
  if (!report?.bibliography?.length) {
    return <div className="research-dash-report-empty">{getString('research-bibliography-empty')}</div>;
  }
  return (
    <ol style={{ paddingLeft: 'var(--space-5)', lineHeight: 1.8 }}>
      {report.bibliography.map((entry, i) => (
        <li key={i} style={{ marginBottom: 'var(--space-2)' }}>
          {entry.citation}
        </li>
      ))}
    </ol>
  );
}

function renderEvidenceTab(report: ResearchReport | null | undefined): React.ReactNode {
  if (!report) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }
  // ResearchReport doesn't have an evidence field — evidence lives in EvidenceStore/Zotero notes
  // This tab is kept for forward compatibility if evidence is added to report later
  return <div className="research-dash-report-empty">{getString('research-evidence-empty')}</div>;
}
