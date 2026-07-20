/**
 * ConfigCard — Pipeline configuration summary (right-aside).
 *
 * Shows the snapshot of session config fields (model / scope / field /
 * collection / keywords) that were captured at research start. Returns null
 * when no fields are populated so the aside doesn't render an empty card.
 *
 * Mirrors the spec at docs/archive/2026-07-13-research-active-design-alignment.md
 * Task 8. All i18n keys (research-config-*) are pre-defined in the three locales.
 *
 * Lifecycle: created as part of the Task 4/8/9 right-aside rollout (previously
 * only FlowCard + StageWall were implemented; ConfigCard + DetailPanel were
 * documented but never written).
 */

import React from 'react';
import { getString } from '../../../utils/locale';
import type { ResearchSessionSummary } from '../../../atoms/researchWindow';

interface ConfigCardProps {
  session: ResearchSessionSummary;
}

export function ConfigCard({ session }: ConfigCardProps): React.ReactElement | null {
  // Build rows lazily — only include fields that actually have a value so the
  // card stays compact for sessions that didn't set every config option.
  const rows: { label: string; value: string }[] = [];
  if (session.modelId) rows.push({ label: getString('research-config-model'), value: session.modelId });
  if (session.scope) rows.push({ label: getString('research-config-scope'), value: session.scope });
  if (session.field) rows.push({ label: getString('research-config-field'), value: session.field });
  if (session.collectionId != null) {
    // Numeric ID is all we have on the session summary; the collection name
    // is fetched on demand elsewhere (e.g. openCollection link). Show the ID
    // so the user can at least cross-reference it.
    rows.push({ label: getString('research-config-collection'), value: `#${session.collectionId}` });
  }
  if (session.keywords && session.keywords.length > 0) {
    rows.push({ label: getString('research-config-keywords'), value: session.keywords.join(', ') });
  }

  // Nothing to show — render nothing rather than an empty card shell.
  if (rows.length === 0) return null;

  return (
    <div className="research-config-card">
      <div className="research-flow-header">
        <div className="research-flow-title">{getString('research-config-title')}</div>
      </div>
      <div className="research-config-grid">
        {rows.map(r => (
          <div key={r.label} className="research-config-item">
            <div className="research-config-label">{r.label}</div>
            <div className="research-config-value">{r.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
