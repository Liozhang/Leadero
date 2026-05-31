/**
 * NewResearchForm — Form to create a new Deep Research task.
 * Includes question textarea, scope textarea, collection selector, and start button.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import type { ResearchConfig } from '../../../core/research/types';

const bridge = (): any => (window as any).__bridge;

async function researchRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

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
        <label className="research-dash-form-label">{getString('research-form-question')}</label>
        <textarea
          className="research-dash-form-textarea"
          rows={3}
          placeholder={getString('research-form-question-placeholder')}
          value={question}
          onChange={e => setQuestion(e.target.value)}
          autoFocus
        />
      </div>

      <div className="research-dash-form-group" style={{ marginTop: 'var(--space-4)' }}>
        <label className="research-dash-form-label">{getString('research-form-scope')}</label>
        <textarea
          className="research-dash-form-textarea"
          rows={2}
          placeholder={getString('research-form-scope-placeholder')}
          value={scope}
          onChange={e => setScope(e.target.value)}
        />
      </div>

      {collections.length > 0 && (
        <div className="research-dash-form-group" style={{ marginTop: 'var(--space-4)' }}>
          <label className="research-dash-form-label">{getString('research-form-collection')}</label>
          <select
            className="research-dash-form-input"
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
        <button className="brain-btn" onClick={onCancel}>
          {getString('research-form-cancel')}
        </button>
        <button
          className="brain-btn brain-btn-primary"
          disabled={!canStart}
          onClick={handleStart}
        >
          {starting ? getString('research-form-starting') : getString('research-form-start')}
        </button>
      </div>
    </div>
  );
}
