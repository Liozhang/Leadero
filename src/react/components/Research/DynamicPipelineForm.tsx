/**
 * DynamicPipelineForm — Schema-driven form for any pipeline type.
 * Renders fields based on PipelinePresetInfo.fields definition.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { researchRequest } from './researchRequest';
import type { PipelinePresetInfo, PipelineFormField } from '../../atoms/researchWindow';
import type { PipelineConfig } from '../../../core/pipeline/types';

interface DynamicPipelineFormProps {
  preset: PipelinePresetInfo;
  onStart: (config: PipelineConfig) => void;
  onBack: () => void;
  onCancel: () => void;
}

export function DynamicPipelineForm({ preset, onStart, onBack, onCancel }: DynamicPipelineFormProps): React.ReactElement {
  const [values, setValues] = useState<Record<string, any>>({});
  const [collections, setCollections] = useState<Array<{ id: number; name: string }>>([]);
  const [starting, setStarting] = useState(false);

  // Load collections on mount
  useEffect(() => {
    (async () => {
      try {
        const cols = await researchRequest<Array<{ id: number; name: string }>>('research.getCollections');
        if (Array.isArray(cols)) setCollections(cols);
      } catch { /* silent */ }
    })();
  }, []);

  const handleChange = useCallback((key: string, value: any) => {
    setValues(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleStart = useCallback(async () => {
    setStarting(true);
    try {
      const config: PipelineConfig = {
        question: values.question || values.description || '',
        scope: values.scope,
        collectionId: values.collectionId || undefined,
        selectedItems: values.selectedItems || undefined,
        params: values.params || {},
      };
      onStart(config);
    } catch {
      setStarting(false);
    }
  }, [values, onStart]);

  const canStart = preset.fields
    .filter(f => f.required)
    .every(f => values[f.key]?.toString().trim().length > 0) && !starting;

  return (
    <div className="research-dash-form">
      {/* Header with back button and preset label */}
      <div className="pipeline-form-header">
        <button className="leadero-btn pipeline-form-back" onClick={onBack}>
          &larr;
        </button>
        <span className="pipeline-form-preset-label">{preset.label}</span>
      </div>

      {/* Dynamic fields */}
      {preset.fields.map(field => (
        <div key={field.key} className={`research-dash-form-group${field !== preset.fields[0] ? ' research-dash-form-group-spaced' : ''}`}>
          <label className="leadero-form-label research-dash-form-label">
            {getString(field.labelKey)}
          </label>

          {field.type === 'textarea' && (
            <textarea
              className="leadero-form-textarea"
              rows={3}
              placeholder={field.placeholderKey ? getString(field.placeholderKey) : ''}
              value={values[field.key] || ''}
              onChange={e => handleChange(field.key, e.target.value)}
              autoFocus={field === preset.fields[0]}
              onKeyDown={e => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canStart) {
                  e.preventDefault();
                  handleStart();
                }
              }}
            />
          )}

          {field.type === 'select' && (
            <select
              className="leadero-form-input"
              value={values[field.key] ?? ''}
              onChange={e => handleChange(field.key, e.target.value ? Number(e.target.value) : undefined)}
            >
              {field.options?.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          )}

          {field.type === 'number' && (
            <input
              type="number"
              className="leadero-form-input"
              min={field.min}
              max={field.max}
              value={values[field.key] ?? ''}
              onChange={e => handleChange(field.key, e.target.value ? Number(e.target.value) : undefined)}
            />
          )}

          {field.hintKey && (
            <div className="research-dash-form-hint">{getString(field.hintKey)}</div>
          )}
        </div>
      ))}

      {/* Actions */}
      <div className="research-dash-form-actions">
        <button className="leadero-btn" onClick={onCancel}>
          {getString('research-form-cancel')}
        </button>
        <button
          className="leadero-btn leadero-btn-primary"
          disabled={!canStart}
          onClick={handleStart}
        >
          {starting ? getString('research-form-starting') : preset.submitLabel}
        </button>
      </div>
    </div>
  );
}
