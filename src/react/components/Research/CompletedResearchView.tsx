/**
 * CompletedResearchView — Shows a completed research report.
 * Tab bar: Report | References.
 * Actions: Copy, Export Markdown, Open Collection, Delete.
 *
 * Bibliography entries with itemId are rendered as clickable links
 * that open Zotero items via bridge. All evidence types are included.
 */

import React, { useState } from 'react';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { getString } from '../../utils/locale';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import type { ResearchReport, BibliographyEntry } from '../../../core/research/types';
import { researchRequest } from './researchRequest';
import Button from '../ui/Button';
import { EvidenceMapTab, type EvidenceMapEntry } from './EvidenceMapTab';

function statusLabel(status: string): string {
  switch (status) {
    case 'completed': return 'research-status-completed';
    case 'failed': return 'research-status-failed';
    case 'cancelled': return 'research-status-cancelled';
    default: return 'research-status-' + status;
  }
}

type ReportTab = 'report' | 'bibliography' | 'evidence-map';

interface CompletedResearchViewProps {
  session: ResearchSessionSummary;
  onCopy: () => void;
  onExport: () => void;
  onDelete: () => void;
  onRetry: () => void;
}

export function CompletedResearchView({ session, onCopy, onExport, onDelete, onRetry }: CompletedResearchViewProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<ReportTab>('report');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [addToFollowingState, setAddToFollowingState] = useState<'idle' | 'pending' | 'success'>('idle');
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

  const handleAddToFollowing = async () => {
    setAddToFollowingState('pending');
    try {
      await researchRequest('research.addToFollowing', {
        sessionId: session.sessionId,
        topicName: session.topicName,
        keywords: session.keywords,
        field: session.field,
      });
      setAddToFollowingState('success');
    } catch (e: any) {
      setAddToFollowingState('idle');
      // Dispatch error toast for user feedback
      window.dispatchEvent(new CustomEvent('leadero:toast', {
        detail: { message: e?.message || String(e), severity: 'error', duration: 4000 },
      }));
    }
  };

  const TABS: { id: ReportTab; label: string }[] = [
    { id: 'report', label: getString('research-report-tab-report') },
    { id: 'bibliography', label: getString('research-report-tab-bibliography') },
    { id: 'evidence-map', label: getString('research-report-tab-evidence-map') },
  ];

  return (
    <div className="research-dash-report">
      <div className="research-dash-report-header">
        <div className="research-dash-report-question">{session.topicName || session.question}</div>
        {session.topicName && session.question !== session.topicName && (
          <div className="research-dash-report-subtitle">{session.question}</div>
        )}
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

      {/* Warnings */}
      {report?.warnings && report.warnings.length > 0 && (
        <div className="research-dash-report-warnings">
          <div className="research-dash-report-warnings-header">
            {getString('research-warnings-title', { count: report.warnings.length })}
          </div>
          <ul className="research-dash-report-warnings-list">
            {report.warnings.slice(0, 10).map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}

      {/* Tab bar */}
      <div className="research-dash-report-tabs">
        {TABS.map(tab => (
          <button
            key={tab.id}
            className={`research-dash-report-tab${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="research-dash-report-content">
        {activeTab === 'report' && renderReportTab(report)}
        {activeTab === 'bibliography' && renderBibliographyTab(report, handleOpenItem)}
        {activeTab === 'evidence-map' && renderEvidenceMapTab(report)}
      </div>

      {/* Actions */}
      <div className="research-dash-report-actions">
        {confirmingDelete ? (
          <div className="research-dash-delete-confirm">
            <span className="research-dash-delete-confirm-text">{getString('research-delete-confirm')}</span>
            <Button variant="outline" size="md" className="danger research-dash-delete-confirm-btn" onClick={handleDeleteConfirm}>
              {getString('research-delete-session')}
            </Button>
            <Button variant="outline" size="md" className="research-dash-delete-confirm-btn" onClick={handleDeleteCancel}>
              {getString('research-delete-cancel')}
            </Button>
          </div>
        ) : (
          <>
            <Button variant="outline" size="md" onClick={onCopy}>
              {getString('research-report-copy')}
            </Button>
            <Button variant="outline" size="md" onClick={onExport}>
              {getString('research-report-export')}
            </Button>
            {addToFollowingState === 'idle' && !session.addedToDomainId && (
              <Button variant="outline" size="md" onClick={handleAddToFollowing}>
                {getString('research-add-to-following')}
              </Button>
            )}
            {addToFollowingState === 'pending' && (
              <Button variant="outline" size="md" disabled>
                {getString('research-add-to-following-pending')}
              </Button>
            )}
            {addToFollowingState === 'success' && (
              <span
                className="research-dash-following-success"
                title={getString('research-following-open-hint')}
              >
                {getString('research-add-to-following-success')}
              </span>
            )}
            {session.addedToDomainId && addToFollowingState === 'idle' && (
              <span className="research-dash-following-success" title={getString('research-following-open-hint')}>
                {getString('research-add-to-following-success')}
              </span>
            )}
            {session.status === 'failed' && (
              <Button variant="solid" size="md" onClick={onRetry}>
                {getString('research-retry')}
              </Button>
            )}
            <Button variant="outline" size="md" className="danger research-dash-delete-auto" onClick={handleDeleteClick}>
              {getString('research-delete-session')}
            </Button>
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
          {entry.type && entry.type !== 'pdf-text' && (
            <span className="research-dash-evidence-type-badge">{entry.type}</span>
          )}
          {entry.excerpt && (
            <div className="research-dash-bib-excerpt">{entry.excerpt}</div>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * Extract a plain-text title from a bibliography citation.
 * buildResult emits citations like "[Title](zotero://select?itemId=N)" or
 * "[Title](https://...)"; for plain-text citations the whole string is the title.
 */
function extractCitationTitle(citation: string): string {
  const match = citation.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  return match ? match[1] : citation;
}

/**
 * Map report bibliography entries to the EvidenceMapEntry shape expected by
 * EvidenceMapTab. Phase A has no direct access to PipelineResult.data.evidenceEntries
 * (the CompletedResearchView only receives ResearchSessionSummary.report), so we
 * derive the evidence list from report.bibliography which carries the same
 * title/type/excerpt/itemId/noteId fields.
 */
function renderEvidenceMapTab(report: ResearchReport | null | undefined): React.ReactNode {
  const bibliography = report?.bibliography ?? [];
  const entries: EvidenceMapEntry[] = bibliography.map(entry => ({
    title: extractCitationTitle(entry.citation),
    excerpt: entry.excerpt,
    source: entry.itemId
      ? `zotero://select?itemId=${entry.itemId}`
      : entry.noteId
        ? `note:${entry.noteId}`
        : undefined,
    type: entry.type,
    parentItemId: entry.itemId,
    noteId: entry.noteId,
  }));
  const warnings = report?.warnings ?? [];
  return <EvidenceMapTab evidenceEntries={entries} warnings={warnings} />;
}
