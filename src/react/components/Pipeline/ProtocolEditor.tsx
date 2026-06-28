/**
 * ProtocolEditor — Edits a single Protocol document (markdown + step cards).
 *
 * Task 13: Replace this stub with the full implementation.
 */

import React from 'react';

interface ProtocolEditorProps {
  protocolId: string;
  onSave: () => void;
}

export default function ProtocolEditor({ protocolId }: ProtocolEditorProps): React.ReactElement {
  return (
    <div>Protocol Editor (Task 13) — id: {protocolId}</div>
  );
}
