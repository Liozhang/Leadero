/**
 * PipelineEditor — Edits a single Pipeline (markdown source + live preview).
 *
 * Task 14: Replace this stub with the full implementation.
 */

import React from 'react';

interface PipelineEditorProps {
  pipelineId: string;
  onSave: () => void;
}

export default function PipelineEditor({ pipelineId }: PipelineEditorProps): React.ReactElement {
  return (
    <div>Pipeline Editor (Task 14) — id: {pipelineId}</div>
  );
}
