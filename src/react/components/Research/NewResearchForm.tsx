/**
 * NewResearchForm — Form to create a new Deep Research task.
 * Includes topic name, question textarea, keywords tag input, field input,
 * scope textarea, collection selector, and start button.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { researchRequest } from './researchRequest';
import type { ResearchConfig } from '../../../core/research/types';
import Button from '../ui/Button';

interface NewResearchFormProps {
  onStart: (config: ResearchConfig) => void;
  onCancel: () => void;
  /** Pre-filled values when launched from Domain Following */
  initialValues?: {
    topicName?: string;
    keywords?: string[];
    field?: string;
    parentDomainId?: string;
    parentDomainName?: string;
  };
}

export function NewResearchForm({ onStart, onCancel, initialValues }: NewResearchFormProps): React.ReactElement {
  const [topicName, setTopicName] = useState(initialValues?.topicName || '');
  const [question, setQuestion] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keywords, setKeywords] = useState<string[]>(initialValues?.keywords || []);
  const [field, setField] = useState(initialValues?.field || '');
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

  const handleAddKeyword = useCallback(() => {
    const kw = keywordInput.trim();
    if (kw && !keywords.some(k => k.toLowerCase() === kw.toLowerCase())) {
      setKeywords(prev => [...prev, kw]);
    }
    setKeywordInput('');
  }, [keywordInput, keywords]);

  const handleRemoveKeyword = useCallback((kw: string) => {
    setKeywords(prev => prev.filter(k => k !== kw));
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
        topicName: topicName.trim() || undefined,
        keywords: keywords.length > 0 ? keywords : undefined,
        field: field.trim() || undefined,
        parentDomainId: initialValues?.parentDomainId,
        parentDomainName: initialValues?.parentDomainName,
      };
      onStart(config);
    } catch {
      setStarting(false);
    }
  }, [question, scope, collectionId, topicName, keywords, field, initialValues, onStart]);

  const canStart = question.trim().length > 0 && !starting;

  return (
    <div className="research-dash-form">
      {/* Topic Name */}
      <div className="research-dash-form-group">
        <label className="leadero-form-label research-dash-form-label">{getString('research-form-topic-name')}</label>
        <input
          className="leadero-form-input"
          type="text"
          placeholder={getString('research-form-topic-name-placeholder')}
          value={topicName}
          onChange={e => setTopicName(e.target.value)}
        />
      </div>

      {/* Question */}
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
      </div>

      {/* Keywords */}
      <div className="research-dash-form-group">
        <label className="leadero-form-label research-dash-form-label">{getString('research-form-keywords')}</label>
        <div className="research-dash-form-tags">
          {keywords.map(kw => (
            <span key={kw} className="research-dash-form-tag">
              {kw}
              <button
                type="button"
                className="research-dash-form-tag-remove"
                onClick={() => handleRemoveKeyword(kw)}
              >
                &times;
              </button>
            </span>
          ))}
          <input
            className="leadero-form-input research-dash-form-tag-input"
            type="text"
            placeholder={getString('research-form-keywords-placeholder')}
            value={keywordInput}
            onChange={e => setKeywordInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddKeyword();
              } else if (e.key === 'Backspace' && !keywordInput && keywords.length > 0) {
                handleRemoveKeyword(keywords[keywords.length - 1]);
              }
            }}
          />
        </div>
      </div>

      {/* Field */}
      <div className="research-dash-form-group research-dash-form-group-spaced">
        <label className="leadero-form-label research-dash-form-label">{getString('research-form-field')}</label>
        <input
          className="leadero-form-input"
          type="text"
          placeholder={getString('research-form-field-placeholder')}
          value={field}
          onChange={e => setField(e.target.value)}
        />
      </div>

      {/* Scope */}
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

      {/* Collection */}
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

      {/* Hint & Actions */}
      <div className="research-dash-form-actions">
        <div className="research-dash-form-hint">{getString('research-form-hint')}</div>
        <div className="research-dash-form-actions-buttons">
          <Button variant="outline" size="md" onClick={onCancel}>
            {getString('research-form-cancel')}
          </Button>
          <Button
            variant="solid"
            size="md"
            disabled={!canStart}
            onClick={handleStart}
          >
            {starting ? getString('research-form-starting') : getString('research-form-start')}
          </Button>
        </div>
      </div>
    </div>
  );
}
