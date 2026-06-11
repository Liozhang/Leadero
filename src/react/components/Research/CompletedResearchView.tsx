/**
 * CompletedResearchView — Shows a completed research report.
 * Tab bar: Report | Bibliography | Evidence.
 * Actions: Copy, Export Markdown, Open Collection, Delete.
 *
 * Bibliography entries with itemId/noteId are rendered as clickable links
 * that open Zotero items via bridge.
 */

import React, { useState } from 'react';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import type { ResearchReport, BibliographyEntry, EvidenceEntry } from '../../../core/research/types';
import { researchRequest } from './researchRequest';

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
  onDelete: () => void;
}

export function CompletedResearchView({ session, onCopy, onExport, onDelete }: CompletedResearchViewProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<ReportTab>('report');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const report = session.report;

  const handleOpenCollection = async () => {
    if (!session.researchCollectionId) return;
    await researchRequest('research.openCollection', { collectionId: session.researchCollectionId });
  };

  const handleOpenItem = async (itemId: number) => {
    await researchRequest('research.openItem', { itemId });
  };

  const handleDeleteClick = () => {
    setConfirmingDelete(true);
  };

  const handleDeleteConfirm = () => {
    setConfirmingDelete(false);
    onDelete();
  };

  const handleDeleteCancel = () => {
    setConfirmingDelete(false);
  };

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
          <div className="research-dash-report-error">
            {session.error}
          </div>
        )}
        <div className="research-dash-report-meta">
          <span className={`research-dash-status-badge research-dash-status-badge-${session.status === 'completed' ? 'completed' : session.status === 'failed' ? 'failed' : 'other'}`}>
            {getString(statusLabel(session.status))}
          </span>
          {getString('research-report-date', { date: new Date(session.updatedAt || session.createdAt).toLocaleString() })}
          {report?.confidence != null && (
            <> · {getString('research-report-confidence', { confidence: Math.round(report.confidence * 100) })}</>
          )}
          {session.researchCollectionId && (
            <>
              {' · '}
              <span
                className="research-dash-collection-link research-dash-collection-link-inline"
                onClick={handleOpenCollection}
              >
                {getString('research-open-collection')}
              </span>
            </>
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
        {activeTab === 'bibliography' && renderBibliographyTab(report, handleOpenItem)}
        {activeTab === 'evidence' && renderEvidenceTab(report, handleOpenItem)}
      </div>

      {/* Actions */}
      <div className="research-dash-report-actions">
        {confirmingDelete ? (
          <div className="research-dash-delete-confirm">
            <span className="research-dash-delete-confirm-text">{getString('research-delete-confirm')}</span>
            <button className="leadero-btn leadero-btn-danger research-dash-delete-confirm-btn" onClick={handleDeleteConfirm}>
              {getString('research-delete-session')}
            </button>
            <button className="leadero-btn research-dash-delete-confirm-btn" onClick={handleDeleteCancel}>
              {getString('research-delete-cancel')}
            </button>
          </div>
        ) : (
          <>
            <button className="leadero-btn" onClick={onCopy}>
              {getString('research-report-copy')}
            </button>
            <button className="leadero-btn" onClick={onExport}>
              {getString('research-report-export')}
            </button>
            <button className="leadero-btn leadero-btn-danger research-dash-delete-auto" onClick={handleDeleteClick}>
              {getString('research-delete-session')}
            </button>
          </>
        )}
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

/**
 * Parse a markdown link [text](url) into components.
 * If the URL is zotero://select?itemId=N, render as a clickable span
 * that opens the item via bridge (zotero:// doesn't work in iframe).
 */
function BibliographyLink({ entry, onOpenItem }: { entry: BibliographyEntry; onOpenItem: (itemId: number) => void }): React.ReactElement {
  const md = entry.citation;
  const match = md.match(/^\[([^\]]+)\]\(([^)]+)\)$/);

  if (match && match[2].startsWith('zotero://select?itemId=') && entry.itemId) {
    const text = match[1];
    return (
      <span
        className="research-dash-bib-link"
        onClick={() => onOpenItem(entry.itemId!)}
        title={`itemId: ${entry.itemId}`}
      >
        {text}
      </span>
    );
  }

  // Not a zotero link — render as-is
  if (match) {
    return <a href={match[2]} target="_blank" rel="noopener noreferrer" className="research-dash-bib-link">{match[1]}</a>;
  }

  return <>{md}</>;
}

function renderBibliographyTab(report: ResearchReport | null | undefined, onOpenItem: (itemId: number) => void): React.ReactNode {
  if (!report?.bibliography?.length) {
    return <div className="research-dash-report-empty">{getString('research-bibliography-empty')}</div>;
  }
  return (
    <ol className="research-dash-bibliography-list">
      {report.bibliography.map((entry, i) => (
        <li key={i} className="research-dash-bibliography-item">
          <BibliographyLink entry={entry} onOpenItem={onOpenItem} />
        </li>
      ))}
    </ol>
  );
}

function renderEvidenceTab(report: ResearchReport | null | undefined, onOpenItem: (itemId: number) => void): React.ReactNode {
  if (!report) {
    return <div className="research-dash-report-empty">{getString('research-report-empty')}</div>;
  }

  const entries = report.evidenceEntries ?? [];
  if (entries.length === 0) {
    return <div className="research-dash-report-empty">{getString('research-evidence-empty')}</div>;
  }

  // Deduplicate by parentItemId or noteId
  const seen = new Set<number>();
  const unique: EvidenceEntry[] = [];
  for (const e of entries) {
    const key = e.parentItemId ?? e.noteId;
    if (key != null && !seen.has(key)) {
      seen.add(key);
      unique.push(e);
    }
  }

  return (
    <div className="research-dash-evidence-list">
      {unique.map((entry, i) => (
        <div
          key={i}
          className="research-dash-evidence-item"
        >
          <span className="research-dash-evidence-text" title={entry.title}>
            {entry.title}
          </span>
          {entry.parentItemId && (
            <button
              className="leadero-btn research-dash-evidence-btn"
              onClick={() => onOpenItem(entry.parentItemId!)}
            >
              #{entry.parentItemId}
            </button>
          )}
          {entry.noteId && !entry.parentItemId && (
            <span className="research-dash-evidence-type-badge">
              {entry.type}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
