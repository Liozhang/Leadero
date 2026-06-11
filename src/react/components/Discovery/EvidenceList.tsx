/**
 * EvidenceList — Timeline of evidence items for an entity.
 *
 * Each evidence item shows: type icon, title, source URL/ID, timestamp,
 * confidence badge, and expandable excerpt. Clicking opens the source.
 *
 * @module react/components/Discovery/EvidenceList
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import type { EntityEvidence } from '../../../types/discovery';

function formatTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function evidenceTypeLabel(type: string): string {
  const map: Record<string, string> = {
    'pdf-text': getString('discovery-evidence-type-pdf-text') || 'PDF',
    'webpage': getString('discovery-evidence-type-webpage') || 'Web',
    'academic-search': getString('discovery-evidence-type-academic-search') || 'Search',
    'imported': getString('discovery-evidence-type-imported') || 'Imported',
    'ai-reasoning': getString('discovery-evidence-type-ai-reasoning') || 'AI Reasoning',
  };
  return map[type] || type;
}

function evidenceTypeIcon(type: string): string {
  const map: Record<string, string> = {
    'pdf-text': '📄',
    'webpage': '🌐',
    'academic-search': '🔍',
    'imported': '📥',
    'ai-reasoning': '🧠',
  };
  return map[type] || '📌';
}

async function handleOpenEvidence(evidence: EntityEvidence): Promise<void> {
  const { evidence_type, source, parent_item_id } = evidence;
  if (evidence_type === 'pdf-text' && parent_item_id) {
    await discRequest('discovery.openZoteroUri', { uri: `zotero://open-pdf/library/items/${parent_item_id}` });
  } else if (parent_item_id) {
    await discRequest('discovery.openZoteroUri', { uri: `zotero://select/library/items/${parent_item_id}` });
  } else if (source && source.startsWith('http')) {
    await discRequest('discovery.openUrl', { url: source });
  }
}

interface Props {
  evidence: EntityEvidence[];
}

export const EvidenceList: React.FC<Props> = ({ evidence }) => {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  if (!evidence || evidence.length === 0) {
    return (
      <div className="discovery-empty-state">
        {getString('discovery-no-evidence') || 'No evidence recorded yet.'}
      </div>
    );
  }

  return (
    <div className="discovery-evidence-list">
      {evidence.map((ev) => {
        const isExpanded = expandedId === ev.id;
        const confidenceLevel = ev.confidence || 'medium';

        return (
          <div key={ev.id} className={`discovery-evidence-item conf-${confidenceLevel}`}>
            <div className="discovery-evidence-header">
              <span className="discovery-evidence-icon">{evidenceTypeIcon(ev.evidence_type)}</span>
              <div className="discovery-evidence-info">
                <div className="discovery-evidence-title">{ev.title}</div>
                <div className="discovery-evidence-meta">
                  <span className="discovery-evidence-type-label">{evidenceTypeLabel(ev.evidence_type)}</span>
                  <span className="discovery-evidence-sep">·</span>
                  <span className="discovery-evidence-time">{formatTime(ev.created_at)}</span>
                </div>
              </div>
              <span className={`discovery-evidence-conf conf-${confidenceLevel}`}>
                {getString(`discovery-evidence-confidence-${confidenceLevel}`) || confidenceLevel}
              </span>
            </div>

            {ev.excerpt && (
              <div
                className={`discovery-evidence-excerpt${isExpanded ? ' expanded' : ''}`}
                onClick={() => setExpandedId(isExpanded ? null : ev.id)}
              >
                {isExpanded ? ev.excerpt : ev.excerpt.slice(0, 150) + (ev.excerpt.length > 150 ? '...' : '')}
              </div>
            )}

            {ev.source && (
              <button
                className="discovery-evidence-source-btn"
                onClick={() => handleOpenEvidence(ev)}
              >
                {getString('discovery-evidence-open-source') || 'Open source'}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default EvidenceList;
