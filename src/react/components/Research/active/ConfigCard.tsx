/**
 * ConfigCard — Pipeline configuration card (model / scope / field / collection / keywords).
 * Uses CSS classes from Task 3 (research-config-* / research-flow-*).
 *
 * Renders only fields that exist on the session snapshot; if all are empty,
 * the entire card is omitted (returns null).
 */
import React from 'react';
import { getString } from '../../../utils/locale';
import type { ResearchSessionSummary } from '../../../atoms/researchWindow';

export function ConfigCard({ session }: { session: ResearchSessionSummary }): React.ReactElement | null {
  const rows: { label: string; value: string }[] = [];
  if (session.modelId) rows.push({ label: getString('research-config-model'), value: session.modelId });
  if (session.scope) rows.push({ label: getString('research-config-scope'), value: session.scope });
  if (session.field) rows.push({ label: getString('research-config-field'), value: session.field });
  if (session.collectionId != null) rows.push({ label: getString('research-config-collection'), value: String(session.collectionId) });
  if (session.keywords?.length) rows.push({ label: getString('research-config-keywords'), value: session.keywords.join(', ') });
  if (!rows.length) return null;

  return (
    <div className="research-config-card">
      <div className="research-flow-header">
        <div className="research-flow-title">{getString('research-config-title')}</div>
      </div>
      <div className="research-config-grid">
        {rows.map(r => (
          <div key={r.label}>
            <div className="research-config-label">{r.label}</div>
            <div className="research-config-value">{r.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
