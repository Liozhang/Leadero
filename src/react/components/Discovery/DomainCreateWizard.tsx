/**
 * DomainCreateWizard — 3-step wizard for creating a research domain.
 *
 * Step 1: Basic info — name, seed keywords, scope
 * Step 2: Scoping — quick scan to estimate scope and discover sub-directions
 * Step 3: Mining — real-time progress and entity preview
 *
 * @module react/components/Discovery/DomainCreateWizard
 */

import React, { useState, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { FormInput } from '../ui/FormInput';
import { StepIndicator } from '../ui/StepIndicator';
import * as discoveryTypes from '../../../types/discovery';

interface Props {
  onCreate: (payload: {
    name: string;
    seedKeywords: string[];
    seedPaperIds: number[];
    scope: string;
  }) => Promise<discoveryTypes.ResearchDomain | null>;
  onCancel: () => void;
}

type Step = 1 | 2 | 3;

export const DomainCreateWizard: React.FC<Props> = ({ onCreate, onCancel }) => {
  const stepLabels = [
    getString('discovery-step-basic') || 'Basic',
    getString('discovery-step-review') || 'Review',
    getString('discovery-step-mining') || 'Mining',
  ];
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keywords, setKeywords] = useState<string[]>([]);
  const [scope, setScope] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddKeyword = useCallback(() => {
    const trimmed = keywordInput.trim();
    if (trimmed && !keywords.includes(trimmed)) {
      setKeywords(prev => [...prev, trimmed]);
      setKeywordInput('');
    }
  }, [keywordInput, keywords]);

  const handleRemoveKeyword = useCallback((kw: string) => {
    setKeywords(prev => prev.filter(k => k !== kw));
  }, []);

  const handleKeywordKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddKeyword();
    }
  }, [handleAddKeyword]);

  const handleNext = useCallback(() => {
    if (!name.trim()) {
      setError(getString('discovery-name-required') || 'Domain name is required');
      return;
    }
    if (keywords.length === 0) {
      setError(getString('discovery-keywords-required') || 'At least one seed keyword is required');
      return;
    }
    setError(null);
    setStep(2);
  }, [name, keywords]);

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      setStep(3);
      const result = await onCreate({
        name: name.trim(),
        seedKeywords: keywords,
        seedPaperIds: [],
        scope: scope.trim(),
      });
      if (!result) {
        setError(getString('discovery-create-error') || 'Failed to create domain');
        setStep(2);
      }
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-create-error') || 'Failed to create domain');
      setError(msg);
      setStep(2);
    } finally {
      setSubmitting(false);
    }
  }, [name, keywords, scope, onCreate]);

  // ── Step 1: Basic Info ──
  if (step === 1) {
    return (
      <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
        <div className="leadero-header">
          <button
            onClick={onCancel}
            className="discovery-form-close"
          >
            ←
          </button>
          <div className="leadero-header-title">
            {getString('discovery-create-title') || 'New Research Domain'}
          </div>
          <div style={{ width: 32 }} />
        </div>

        <div className="discovery-form-body" style={{ padding: 24 }}>
          {/* Step indicator */}
          <StepIndicator steps={stepLabels} current={0} />

          {/* Name */}
          <FormInput
            label={getString('discovery-domain-name') || 'Domain Name'}
            value={name}
            onChange={setName}
            placeholder={getString('discovery-name-placeholder') || 'e.g., RNA Modification, Quantum Computing'}
            required
          />

          {/* Keywords */}
          <div className="discovery-form-group">
            <label className="leadero-form-label">
              {getString('discovery-seed-keywords') || 'Seed Keywords'} *
            </label>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <input
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={handleKeywordKeyDown}
                placeholder={getString('discovery-keyword-placeholder') || 'Type a keyword and press Enter'}
                className="leadero-form-input"
                style={{ flex: 1 }}
              />
              <button
                onClick={handleAddKeyword}
                disabled={!keywordInput.trim()}
                className={`leadero-btn${keywordInput.trim() ? ' leadero-btn-primary' : ''}`}
              >
                {getString('discovery-add') || 'Add'}
              </button>
            </div>
            {keywords.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {keywords.map((kw) => (
                  <span key={kw} className="discovery-wizard-keyword-chip">
                    {kw}
                    <button
                      onClick={() => handleRemoveKeyword(kw)}
                      className="discovery-wizard-keyword-remove"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Scope */}
          <FormInput
            type="textarea"
            label={getString('discovery-scope') || 'Scope Notes (optional)'}
            value={scope}
            onChange={setScope}
            placeholder={getString('discovery-scope-placeholder') || 'Describe the scope of this domain. What aspects are you interested in? Any specific constraints?'}
          />

          {error && (
            <div className="leadero-form-error">{error}</div>
          )}
        </div>

        {/* Footer */}
        <div className="discovery-wizard-footer">
          <button onClick={onCancel} className="leadero-btn">
            {getString('discovery-cancel') || 'Cancel'}
          </button>
          <button onClick={handleNext} className="leadero-btn-primary leadero-btn">
            {getString('discovery-next') || 'Next'} →
          </button>
        </div>
      </div>
    );
  }

  // ── Step 2: Confirm & Submit ──
  if (step === 2) {
    return (
      <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
        <div className="leadero-header">
          <button
            onClick={() => setStep(1)}
            className="discovery-form-close"
          >
            ←
          </button>
          <div className="leadero-header-title">
            {getString('discovery-review-title') || 'Review & Confirm'}
          </div>
          <div style={{ width: 32 }} />
        </div>

        <div className="discovery-form-body" style={{ padding: 24 }}>
          {/* Step indicator */}
          <StepIndicator steps={stepLabels} current={1} />

          {/* Summary card */}
          <div className="discovery-wizard-summary">
            <h3 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 12px', color: 'var(--fill-primary)' }}>
              {name}
            </h3>

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--fill-tertiary)', marginBottom: 4, textTransform: 'uppercase' }}>
                {getString('discovery-seed-keywords') || 'Seed Keywords'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {keywords.map((kw) => (
                  <span key={kw} className="discovery-wizard-keyword-chip">{kw}</span>
                ))}
              </div>
            </div>

            {scope && (
              <div>
                <div style={{ fontSize: 11, color: 'var(--fill-tertiary)', marginBottom: 4, textTransform: 'uppercase' }}>
                  {getString('discovery-scope') || 'Scope'}
                </div>
                <div style={{ fontSize: 13, color: 'var(--fill-secondary)', lineHeight: 1.5 }}>{scope}</div>
              </div>
            )}
          </div>

          {/* Mining info */}
          <div className="discovery-wizard-info">
            <div className="discovery-wizard-info-title">
              {getString('discovery-mining-info-title') || 'What happens next?'}
            </div>
            <div className="discovery-wizard-info-desc">
              {getString('discovery-mining-info-desc') || 'AI will scan the research landscape across 11 dimensions: researchers, journals, technologies, labs, institutions, companies, conferences, funding agencies, datasets, open-source projects, and key papers. This may take several minutes.'}
            </div>
          </div>

          {error && (
            <div className="leadero-form-error">{error}</div>
          )}
        </div>

        {/* Footer */}
        <div className="discovery-wizard-footer">
          <button onClick={() => setStep(1)} className="leadero-btn">
            ← {getString('discovery-back') || 'Back'}
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="leadero-btn-primary leadero-btn"
          >
            {submitting
              ? (getString('discovery-creating') || 'Creating...')
              : (getString('discovery-start-mining') || 'Start Mining')}
          </button>
        </div>
      </div>
    );
  }

  // ── Step 3: Mining Progress ──
  return (
    <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
      <div className="leadero-header">
        <div className="leadero-header-title">
          {getString('discovery-mining-title') || 'Mining in Progress'}
        </div>
      </div>
      <div className="discovery-wizard-progress">
        <div className="discovery-wizard-progress-icon leadero-discovery-spinner"></div>
        <div className="discovery-wizard-progress-title">
          {getString('discovery-mining-domain', { name })}
        </div>
        <div className="discovery-wizard-progress-desc">
          {getString('discovery-mining-wait') || 'The mining process runs in the background. You can view progress in the domain detail page.'}
        </div>
      </div>
    </div>
  );
};

export default DomainCreateWizard;
