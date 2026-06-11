/**
 * NewResearchForm — Form to create a new Deep Research task.
 * Includes question textarea, scope textarea, collection selector, and start button.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { researchRequest } from './researchRequest';
import type { ResearchConfig } from '../../../core/research/types';

interface NewResearchFormProps {
  onStart: (config: ResearchConfig) => void;
  onCancel: () => void;
}

export function NewResearchForm({ onStart, onCancel }: NewResearchFormProps): React.ReactElement {
  const [question, setQuestion] = useState('');
  const [scope, setScope] = useState('');
  const [collectionId, setCollectionId] = useState<number | undefined>(undefined);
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

  const handleStart = useCallback(async () => {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) return;

    setStarting(true);
    try {
      const config: ResearchConfig = {
        question: trimmedQuestion,
        scope: scope.trim() || undefined,
        collectionId,
      };
      onStart(config);
    } catch {
      setStarting(false);
    }
  }, [question, scope, collectionId, onStart]);

  const canStart = question.trim().length > 0 && !starting;

  return (
    <div className="research-dash-form">
      <div className="research-dash-form-group">
        <label className="leadero-form-label research-dash-form-label">{getString('research-form-question')}</label>
        <textarea
          className="leadero-form-textarea"
          rows={3}
          placeholder={getString('research-form-question-placeholder')}
          value={question}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canStart) {
              e.preventDefault();
              handleStart();
            }
          }}
          autoFocus
        />
        <div className="research-dash-form-hint">{getString('research-form-hint')}</div>
      </div>

      <div className="research-dash-form-group research-dash-form-group-spaced">
        <label className="leadero-form-label research-dash-form-label">{getString('research-form-scope')}</label>
        <textarea
          className="leadero-form-textarea"
          rows={2}
          placeholder={getString('research-form-scope-placeholder')}
          value={scope}
          onChange={e => setScope(e.target.value)}
        />
      </div>

      {collections.length > 0 && (
        <div className="research-dash-form-group research-dash-form-group-spaced">
          <label className="leadero-form-label research-dash-form-label">{getString('research-form-collection')}</label>
          <select
            className="leadero-form-input"
            value={collectionId ?? ''}
            onChange={e => setCollectionId(e.target.value ? Number(e.target.value) : undefined)}
          >
            <option value="">{getString('research-form-collection-all')}</option>
            {collections.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}

      <div className="research-dash-form-actions">
        <button className="leadero-btn" onClick={onCancel}>
          {getString('research-form-cancel')}
        </button>
        <button
          className="leadero-btn leadero-btn-primary"
          disabled={!canStart}
          onClick={handleStart}
        >
          {starting ? getString('research-form-starting') : getString('research-form-start')}
        </button>
      </div>
    </div>
  );
}
