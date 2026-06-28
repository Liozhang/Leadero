/**
 * DetailPanel — Right-side detail/metadata panel for selected Protocol or Pipeline.
 *
 * Task 13/14: Replace this stub with the full implementation.
 */

import React from 'react';

interface DetailPanelProps {
  selection: {
    kind: 'protocol' | 'pipeline' | 'template';
    id: string;
  } | null;
}

export default function DetailPanel({ selection }: DetailPanelProps): React.ReactElement {
  return (
    <aside style={{
      width: '240px',
      borderLeft: '1px solid var(--fill-quaternary)',
      overflow: 'auto',
      padding: '16px',
    }}>
      {selection ? (
        <div>Detail Panel — {selection.kind}: {selection.id}</div>
      ) : (
        <div />
      )}
    </aside>
  );
}
