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
import { toErrorMessage } from '../../utils/error';
import type { ResearchSessionSummary } from '../../atoms/researchWindow';
import type { ResearchReport, BibliographyEntry } from '../../../core/research/types';
import { researchRequest } from './researchRequest';
import Button from '../ui/Button';
import ConfirmButton from '../ui/ConfirmButton';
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
  const [addToFollowingState, setAddToFollowingState] = useState<'idle' | 'pending' | 'success'>('idle');
  // copy/retry 进行中禁用按钮（防重复点击）。onCopy/onRetry 是同步回调（clipboard/视图切换），
  // 完成后立即 reset，避免按钮永久禁用。
  const [actionLoading, setActionLoading] = useState(false);
  const handleCopy = () => { if (actionLoading) return; setActionLoading(true); try { onCopy(); } finally { setActionLoading(false); } };
  const handleRetry = () => { if (actionLoading) return; setActionLoading(true); try { onRetry(); } finally { setActionLoading(false); } };
  const [exportLoading, setExportLoading] = useState(false);
  const handleExport = () => { if (exportLoading) return; setExportLoading(true); try { onExport(); } finally { setExportLoading(false); } };
  const report = session.report;

  const handleOpenCollection = async () => {
    if (!session.researchCollectionId) return;
    await researchRequest('research.openCollection', { collectionId: session.researchCollectionId });
  };

  const handleOpenItem = async (itemId: number) => {
    await researchRequest('research.openItem', { itemId });
  };

  const handleAddToFollowing = async () => {
    setAddToFollowingState('pending');
    try {
      await researchRequest('research.addToFollowing', {
        sessionId: session.sessionId,
        topicName: session.topicName,
        keywords: session.keywords,
        field: session.field,
        researchCollectionId: session.researchCollectionId,
      });
      setAddToFollowingState('success');
    } catch (e: any) {
      setAddToFollowingState('idle');
      // Surface error via Zotero.ProgressWindow (iframe-safe; leadero:toast has no listener here)
      try {
        const pw = new Zotero.ProgressWindow({ closeOnClick: true });
        pw.changeHeadline(getString('research-add-to-following-failed'));
        pw.addDescription(toErrorMessage(e));
        pw.show();
        pw.startCloseTimer(4000);
      } catch {
        // ProgressWindow unavailable — fail silently (error already in console via React)
      }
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
              <button
                type="button"
                className="research-dash-collection-link research-dash-collection-link-inline"
                onClick={handleOpenCollection}
              >
                {getString('research-open-collection')}
              </button>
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
      <div className="research-dash-report-tabs" role="tablist" onKeyDown={(e) => {
        const ids = TABS.map(t => t.id);
        const idx = ids.indexOf(activeTab);
        let nextIdx = -1;
        switch (e.key) {
          case 'ArrowRight': nextIdx = (idx + 1) % ids.length; break;
          case 'ArrowLeft':  nextIdx = (idx - 1 + ids.length) % ids.length; break;
          case 'Home':       nextIdx = 0; break;
          case 'End':        nextIdx = ids.length - 1; break;
          default: return;
        }
        e.preventDefault();
        setActiveTab(ids[nextIdx]);
      }}>
        {TABS.map(tab => (
          <button
            type="button"
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            tabIndex={activeTab === tab.id ? 0 : -1}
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
        <Button variant="outline" size="md" disabled={actionLoading} loading={actionLoading} loadingText={getString('common-loading')} onClick={handleCopy}>
          {getString('research-report-copy')}
        </Button>
        <Button variant="outline" size="md" disabled={exportLoading} loading={exportLoading} loadingText={getString('common-loading')} onClick={handleExport}>
          {getString('research-report-export')}
        </Button>
        {addToFollowingState === 'idle' && !session.addedToDomainId && (
          <Button variant="outline" size="md" onClick={handleAddToFollowing}>
            {getString('research-add-to-following')}
          </Button>
        )}
        {addToFollowingState === 'pending' && (
          <Button variant="outline" size="md" disabled loading loadingText={getString('research-add-to-following-pending')}>
            {getString('research-add-to-following')}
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
          <Button variant="solid" size="md" disabled={actionLoading} loading={actionLoading} loadingText={getString('common-loading')} onClick={handleRetry}>
            {getString('research-retry')}
          </Button>
        )}
        <ConfirmButton
          variant="outline"
          tone="danger"
          size="md"
          className="research-dash-delete-auto"
          confirmMessage={getString('research-delete-confirm')}
          confirmLabel={getString('research-delete-session')}
          cancelLabel={getString('research-delete-cancel')}
          onConfirm={onDelete}
        >
          {getString('research-delete-session')}
        </ConfirmButton>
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
      <button
        type="button"
        className="research-dash-bib-link"
        onClick={() => onOpenItem(entry.itemId!)}
        title={`itemId: ${entry.itemId}`}
      >
        {text}
      </button>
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
