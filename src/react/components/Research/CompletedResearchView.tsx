/**
 * CompletedResearchView — Shows a completed research report.
 * Tab bar: Report | Bibliography | Evidence.
 * Actions: Copy, Export Markdown.
 */

import React, { useState } from 'react';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';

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
        <div className="research-dash-report-meta">
          {getString('research-report-date', { date: new Date(session.updatedAt || session.createdAt).toLocaleString() })}
          {report?.confidence != null && (
            <> · {getString('research-report-confidence', { confidence: Math.round((report.confidence as number) * 100) })}</>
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

function renderReportTab(report: any): React.ReactNode {
  if (!report) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }
  const content = report.fullContent || report.summary || '';
  if (!content) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }
  return <MarkdownRenderer content={content} />;
}

function renderBibliographyTab(report: any): React.ReactNode {
  if (!report?.bibliography?.length) {
    return <div className="research-dash-report-empty">{getString('research-bibliography-empty')}</div>;
  }
  const entries = report.bibliography as Array<{ citation: string; itemId?: number }>;
  return (
    <ol style={{ paddingLeft: 'var(--space-5)', lineHeight: 1.8 }}>
      {entries.map((entry, i) => (
        <li key={i} style={{ marginBottom: 'var(--space-2)' }}>
          {entry.citation}
        </li>
      ))}
    </ol>
  );
}

function renderEvidenceTab(report: any): React.ReactNode {
  if (!report?.evidence?.length) {
    return <div className="research-dash-report-empty">{getString('research-evidence-empty')}</div>;
  }
  const items = report.evidence as Array<{ title: string; source: string; type: string }>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      {items.map((item, i) => (
        <div key={i} className="research-dash-report-evidence-item">
          <span className="research-dash-report-evidence-type" style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-tertiary)' }}>
            [{item.type}]
          </span>
          <span style={{ marginLeft: 'var(--space-2)' }}>{item.title}</span>
          {item.source && (
            <span style={{ marginLeft: 'var(--space-2)', fontSize: 'var(--text-xs)', color: 'var(--fill-tertiary)' }}>
              — {item.source}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
