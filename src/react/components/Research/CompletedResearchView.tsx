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
import type { ResearchReport, BibliographyEntry } from '../../../core/research/types';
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
          {session.researchCollectionId && (
            <>
              {' · '}
              <span
                className="research-dash-collection-link"
                style={{
                  cursor: 'pointer', color: 'var(--accent-blue, #0969da)',
                  fontSize: 'var(--text-xs)',
                }}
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
          <div style={{
            display: 'flex', alignItems: 'center', gap: 'var(--space-2)',
            padding: 'var(--space-1) var(--space-2)',
            background: 'rgba(207, 34, 46, 0.06)',
            border: '1px solid rgba(207, 34, 46, 0.2)',
            borderRadius: 'var(--radius-sm)',
            fontSize: 'var(--text-xs)',
          }}>
            <span style={{ color: 'var(--accent-red, #cf222e)' }}>{getString('research-delete-confirm')}</span>
            <button className="brain-btn brain-btn-danger" style={{ padding: '1px 8px', fontSize: 'var(--text-xs)' }} onClick={handleDeleteConfirm}>
              {getString('research-delete-session')}
            </button>
            <button className="brain-btn" style={{ padding: '1px 8px', fontSize: 'var(--text-xs)' }} onClick={handleDeleteCancel}>
              {getString('research-delete-cancel')}
            </button>
          </div>
        ) : (
          <>
            <button className="brain-btn" onClick={onCopy}>
              {getString('research-report-copy')}
            </button>
            <button className="brain-btn" onClick={onExport}>
              {getString('research-report-export')}
            </button>
            <button className="brain-btn brain-btn-danger" onClick={handleDeleteClick} style={{ marginLeft: 'auto' }}>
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
        style={{ cursor: 'pointer', color: 'var(--accent-blue, #0969da)', textDecoration: 'none' }}
        onClick={() => onOpenItem(entry.itemId!)}
        title={`itemId: ${entry.itemId}`}
      >
        {text}
      </span>
    );
  }

  // Not a zotero link — render as-is
  if (match) {
    return <a href={match[2]} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-blue, #0969da)' }}>{match[1]}</a>;
  }

  return <>{md}</>;
}

function renderBibliographyTab(report: ResearchReport | null | undefined, onOpenItem: (itemId: number) => void): React.ReactNode {
  if (!report?.bibliography?.length) {
    return <div className="research-dash-report-empty">{getString('research-bibliography-empty')}</div>;
  }
  return (
    <ol style={{ paddingLeft: 'var(--space-5)', lineHeight: 1.8 }}>
      {report.bibliography.map((entry, i) => (
        <li key={i} style={{ marginBottom: 'var(--space-2)' }}>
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
  if (!report.bibliography?.length) {
    return <div className="research-dash-report-empty">{getString('research-evidence-empty')}</div>;
  }

  const linked = report.bibliography.filter(e => e.itemId || e.noteId);
  if (linked.length === 0) {
    return <div className="research-dash-report-empty">{getString('research-evidence-empty')}</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
      {linked.map((entry, i) => {
        const text = entry.citation.replace(/^\[[^\]]+\]\([^)]+\)$/, '$1');
        return (
          <div
            key={i}
            style={{
              display: 'flex', alignItems: 'center', gap: 'var(--space-2)',
              padding: 'var(--space-1) var(--space-2)',
              border: '1px solid var(--fill-secondary, #e1e4e8)',
              borderRadius: 'var(--radius-sm)',
              fontSize: 'var(--text-sm)',
            }}
          >
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {text}
            </span>
            {entry.itemId && (
              <button
                className="brain-btn"
                style={{ padding: '0 6px', fontSize: 'var(--text-xs)', flexShrink: 0 }}
                onClick={() => onOpenItem(entry.itemId!)}
              >
                #{entry.itemId}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
