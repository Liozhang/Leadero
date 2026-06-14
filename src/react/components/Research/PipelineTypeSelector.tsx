/**
 * PipelineTypeSelector — Grid of pipeline type cards.
 * Shown when user clicks "+" to start a new pipeline task.
 */

import React, { useState, useEffect } from 'react';
import { getString } from '../../utils/locale';
import { researchRequest } from './researchRequest';
import type { PipelinePresetInfo } from '../../atoms/researchWindow';

interface PipelineTypeSelectorProps {
  onSelect: (preset: PipelinePresetInfo) => void;
}

const PRESET_COLORS: Record<string, string> = {
  research: 'var(--accent-blue)',
  'literature-scan': 'var(--accent-green)',
  'citation-trace': 'var(--accent-purple)',
  'gap-analysis': 'var(--accent-yellow)',
};

export function PipelineTypeSelector({ onSelect }: PipelineTypeSelectorProps): React.ReactElement {
  const [presets, setPresets] = useState<PipelinePresetInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const result = await researchRequest<PipelinePresetInfo[]>('pipeline.listPresets');
        if (Array.isArray(result)) {
          setPresets(result);
        }
      } catch { /* silent */ }
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-8)' }}>
        <div className="leadero-spinner" />
      </div>
    );
  }

  return (
    <div className="pipeline-type-selector">
      <h2 className="pipeline-type-selector-title">{getString('pipeline-select-title')}</h2>
      <div className="pipeline-type-grid">
        {presets.map(preset => (
          <button
            key={preset.type}
            className="pipeline-type-card"
            data-pipeline={preset.type}
            onClick={() => onSelect(preset)}
          >
            <span
              className="pipeline-type-card-dot"
              style={{ backgroundColor: PRESET_COLORS[preset.type] || 'var(--accent-blue)' }}
            />
            <span className="pipeline-type-card-title">{preset.label}</span>
            <span className="pipeline-type-card-desc">{preset.description}</span>
            <span className="pipeline-type-card-phases">
              {preset.phaseCount} {getString('pipeline-phases-label')}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
