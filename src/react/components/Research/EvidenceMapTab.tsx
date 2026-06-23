/**
 * EvidenceMapTab — Phase A list view of evidence-claim relationships.
 *
 * Shows a flat list of evidence entries (title, type, excerpt, source) with
 * summary stats and a contradictions section derived from warnings. This is
 * the Phase A list view only — no graph/force-layout (Phase B is later).
 *
 * Data source: the caller passes evidence entries derived from
 * ResearchReport.bibliography (each entry carries citation text, type, excerpt,
 * itemId/noteId). Warnings (which include any contradiction descriptions
 * produced by EvidenceChain.detectContradictions in research-task.ts
 * buildResult) are rendered in a dedicated section.
 */

import React from 'react';
import { getString } from '../../utils/locale';

/** A single evidence entry to render. Caller maps BibliographyEntry → this shape. */
export interface EvidenceMapEntry {
  /** Display title (defaults to "Untitled" at call site if missing) */
  title?: string;
  /** Short content excerpt */
  excerpt?: string;
  /** Source URL or label */
  source?: string;
  /** Evidence type (pdf-text, webpage, academic-search, imported, etc.) */
  type?: string;
  /** Parent Zotero item ID when linked to a library item */
  parentItemId?: number;
  /** Zotero note ID when this evidence is stored as a note */
  noteId?: number;
}

interface EvidenceMapTabProps {
  evidenceEntries: EvidenceMapEntry[];
  /**
   * Warnings produced by the pipeline. In research-task.ts buildResult these
   * include EvidenceChain.detectContradictions() descriptions (when links exist)
   * alongside stagnation/quality/hypothesis warnings. We surface the ones that
   * look like contradiction descriptions in the contradictions section.
   */
  warnings?: string[];
}

// Heuristic: EvidenceChain.detectContradictions emits descriptions containing
// the words "supports" and "contradicts". Used to split warnings from
// contradictions without coupling this component to EvidenceChain internals.
function looksLikeContradiction(text: string): boolean {
  const lower = text.toLowerCase();
  return lower.includes('supports') && lower.includes('contradicts');
}

export function EvidenceMapTab({
  evidenceEntries,
  warnings,
}: EvidenceMapTabProps): React.ReactElement {
  const entries = evidenceEntries ?? [];
  const allWarnings = warnings ?? [];

  // Split warnings: contradictions get their own section, the rest render inline.
  const contradictions = allWarnings.filter(looksLikeContradiction);
  const otherWarnings = allWarnings.filter(w => !looksLikeContradiction(w));

  // Linked claims are not available from BibliographyEntry alone (Phase A).
  // Surface the count of entries that carry a parentItemId / noteId as the
  // "linked claims" proxy so the stat is meaningful without false precision.
  const linkedCount = entries.filter(
    e => (e.parentItemId ?? 0) > 0 || (e.noteId ?? 0) > 0,
  ).length;

  const isEmpty = entries.length === 0 && contradictions.length === 0 && otherWarnings.length === 0;

  if (isEmpty) {
    return (
      <div className="research-dash-report-empty">
        {getString('research-evidence-map-empty')}
      </div>
    );
  }

  return (
    <div className="research-dash-evidence-map">
      {/* Summary stats */}
      <div className="research-dash-evidence-map-stats">
        <div className="research-dash-evidence-map-stat">
          <span className="research-dash-evidence-map-stat-value">{entries.length}</span>
          <span className="research-dash-evidence-map-stat-label">{getString('research-evidence-map-stat-entries')}</span>
        </div>
        <div className="research-dash-evidence-map-stat">
          <span className="research-dash-evidence-map-stat-value">{linkedCount}</span>
          <span className="research-dash-evidence-map-stat-label">{getString('research-evidence-map-stat-linked')}</span>
        </div>
        <div className="research-dash-evidence-map-stat">
          <span className="research-dash-evidence-map-stat-value">{contradictions.length}</span>
          <span className="research-dash-evidence-map-stat-label">{getString('research-evidence-map-stat-contradictions')}</span>
        </div>
      </div>

      {/* Contradictions (only when present) */}
      {contradictions.length > 0 && (
        <section className="research-dash-evidence-map-section research-dash-evidence-map-contradictions">
          <h3 className="research-dash-evidence-map-section-title">{getString('research-evidence-map-contradictions-title')}</h3>
          <ul className="research-dash-evidence-map-contradiction-list">
            {contradictions.map((c, i) => (
              <li key={i} className="research-dash-evidence-map-contradiction-item">
                {c}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Evidence list */}
      {entries.length > 0 && (
        <section className="research-dash-evidence-map-section">
          <h3 className="research-dash-evidence-map-section-title">{getString('research-evidence-map-list-title')}</h3>
          <ul className="research-dash-evidence-map-list">
            {entries.map((entry, i) => {
              const title = entry.title?.trim() || getString('research-evidence-map-untitled');
              return (
                <li key={i} className="research-dash-evidence-map-item">
                  <div className="research-dash-evidence-map-item-header">
                    <span className="research-dash-evidence-map-item-title">{title}</span>
                    {entry.type && entry.type !== 'pdf-text' && (
                      <span className="research-dash-evidence-type-badge">{entry.type}</span>
                    )}
                  </div>
                  {entry.excerpt && (
                    <div className="research-dash-evidence-map-item-excerpt">{entry.excerpt}</div>
                  )}
                  {entry.source && (
                    <div className="research-dash-evidence-map-item-source">{entry.source}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Other warnings (non-contradiction) */}
      {otherWarnings.length > 0 && (
        <section className="research-dash-evidence-map-section research-dash-evidence-map-warnings">
          <h3 className="research-dash-evidence-map-section-title">{getString('research-evidence-map-warnings-title')}</h3>
          <ul className="research-dash-evidence-map-warning-list">
            {otherWarnings.map((w, i) => (
              <li key={i} className="research-dash-evidence-map-warning-item">{w}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
