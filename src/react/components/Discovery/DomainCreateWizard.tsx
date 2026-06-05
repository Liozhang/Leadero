/**
 * DomainCreateWizard — 3-step wizard for creating a research domain.
 *
 * Step 1: Basic info — name, seed keywords, scope
 * Step 2: Scoping — quick scan to estimate scope and discover sub-directions
 * Step 3: Mining — real-time progress and entity preview
 *
 * @module react/components/Discovery/DomainCreateWizard
 */

import React, { useState, useCallback, useEffect } from 'react';
import { getString } from '../../utils/locale';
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
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 8px', color: 'var(--fill-secondary)', fontSize: 18 }}
          >
            ←
          </button>
          <div className="leadero-header-title">
            {getString('discovery-create-title') || 'New Research Domain'}
          </div>
          <div style={{ width: 32 }} />
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
          {/* Step indicator */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 24, justifyContent: 'center' }}>
            {([1, 2, 3] as Step[]).map((s) => (
              <div key={s} style={{
                width: 28, height: 28, borderRadius: 14,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 600,
                background: s === 1 ? 'var(--accent-primary)' : 'var(--fill-tertiary)',
                color: s === 1 ? '#fff' : 'var(--fill-secondary)',
              }}>{s}</div>
            ))}
          </div>

          {/* Name */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 6, color: 'var(--fill-primary)' }}>
              {getString('discovery-domain-name') || 'Domain Name'} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={getString('discovery-name-placeholder') || 'e.g., RNA Modification, Quantum Computing'}
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 6,
                border: '1px solid var(--border-primary)',
                background: 'var(--fill-primary)', color: 'var(--fill-primary)',
                fontSize: 14, boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Keywords */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 6, color: 'var(--fill-primary)' }}>
              {getString('discovery-seed-keywords') || 'Seed Keywords'} *
            </label>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <input
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={handleKeywordKeyDown}
                placeholder={getString('discovery-keyword-placeholder') || 'Type a keyword and press Enter'}
                style={{
                  flex: 1, padding: '8px 12px', borderRadius: 6,
                  border: '1px solid var(--border-primary)',
                  background: 'var(--fill-primary)', color: 'var(--fill-primary)',
                  fontSize: 14, boxSizing: 'border-box',
                }}
              />
              <button
                onClick={handleAddKeyword}
                disabled={!keywordInput.trim()}
                style={{
                  padding: '8px 14px', borderRadius: 6,
                  border: '1px solid var(--border-primary)',
                  background: keywordInput.trim() ? 'var(--accent-primary)' : 'var(--fill-tertiary)',
                  color: keywordInput.trim() ? '#fff' : 'var(--fill-secondary)',
                  cursor: keywordInput.trim() ? 'pointer' : 'default',
                  fontSize: 13, fontWeight: 500,
                }}
              >
                {getString('discovery-add') || 'Add'}
              </button>
            </div>
            {keywords.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {keywords.map((kw) => (
                  <span key={kw} style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    padding: '4px 10px', borderRadius: 14,
                    background: 'var(--fill-tertiary)',
                    fontSize: 12, color: 'var(--fill-primary)',
                  }}>
                    {kw}
                    <button
                      onClick={() => handleRemoveKeyword(kw)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px', fontSize: 14, color: 'var(--fill-secondary)', lineHeight: 1 }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Scope */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 6, color: 'var(--fill-primary)' }}>
              {getString('discovery-scope') || 'Scope Notes (optional)'}
            </label>
            <textarea
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              placeholder={getString('discovery-scope-placeholder') || 'Describe the scope of this domain. What aspects are you interested in? Any specific constraints?'}
              rows={4}
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 6,
                border: '1px solid var(--border-primary)',
                background: 'var(--fill-primary)', color: 'var(--fill-primary)',
                fontSize: 14, boxSizing: 'border-box', resize: 'vertical',
              }}
            />
          </div>

          {error && (
            <div style={{ color: '#dc2626', fontSize: 13, marginBottom: 12, padding: '8px 12px', background: '#fef2f2', borderRadius: 6 }}>
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border-primary)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            onClick={onCancel}
            style={{
              padding: '8px 20px', borderRadius: 6,
              border: '1px solid var(--border-primary)',
              background: 'var(--fill-primary)', color: 'var(--fill-primary)',
              cursor: 'pointer', fontSize: 13,
            }}
          >
            {getString('discovery-cancel') || 'Cancel'}
          </button>
          <button
            onClick={handleNext}
            style={{
              padding: '8px 20px', borderRadius: 6, border: 'none',
              background: 'var(--accent-primary)', color: '#fff',
              cursor: 'pointer', fontSize: 13, fontWeight: 500,
            }}
          >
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
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 8px', color: 'var(--fill-secondary)', fontSize: 18 }}
          >
            ←
          </button>
          <div className="leadero-header-title">
            {getString('discovery-review-title') || 'Review & Confirm'}
          </div>
          <div style={{ width: 32 }} />
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
          {/* Step indicator */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 24, justifyContent: 'center' }}>
            {([1, 2, 3] as Step[]).map((s) => (
              <div key={s} style={{
                width: 28, height: 28, borderRadius: 14,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 600,
                background: s <= 2 ? 'var(--accent-primary)' : 'var(--fill-tertiary)',
                color: s <= 2 ? '#fff' : 'var(--fill-secondary)',
              }}>{s}</div>
            ))}
          </div>

          {/* Summary card */}
          <div style={{
            padding: 20, borderRadius: 8,
            border: '1px solid var(--border-primary)',
            background: 'var(--fill-primary)',
            marginBottom: 16,
          }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 12px', color: 'var(--fill-primary)' }}>
              {name}
            </h3>

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--fill-tertiary)', marginBottom: 4, textTransform: 'uppercase' }}>
                {getString('discovery-seed-keywords') || 'Seed Keywords'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {keywords.map((kw) => (
                  <span key={kw} style={{
                    padding: '3px 10px', borderRadius: 12,
                    background: 'var(--fill-tertiary)',
                    fontSize: 12, color: 'var(--fill-primary)',
                  }}>{kw}</span>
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
          <div style={{
            padding: 16, borderRadius: 8,
            background: '#f0f9ff', border: '1px solid #bae6fd',
            marginBottom: 16,
          }}>
            <div style={{ fontSize: 13, fontWeight: 500, color: '#0369a1', marginBottom: 4 }}>
              {getString('discovery-mining-info-title') || 'What happens next?'}
            </div>
            <div style={{ fontSize: 12, color: '#0c4a6e', lineHeight: 1.5 }}>
              {getString('discovery-mining-info-desc') || 'AI will scan the research landscape across 11 dimensions: researchers, journals, technologies, labs, institutions, companies, conferences, funding agencies, datasets, open-source projects, and key papers. This may take several minutes.'}
            </div>
          </div>

          {error && (
            <div style={{ color: '#dc2626', fontSize: 13, marginBottom: 12, padding: '8px 12px', background: '#fef2f2', borderRadius: 6 }}>
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border-primary)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            onClick={() => setStep(1)}
            style={{
              padding: '8px 20px', borderRadius: 6,
              border: '1px solid var(--border-primary)',
              background: 'var(--fill-primary)', color: 'var(--fill-primary)',
              cursor: 'pointer', fontSize: 13,
            }}
          >
            ← {getString('discovery-back') || 'Back'}
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            style={{
              padding: '8px 20px', borderRadius: 6, border: 'none',
              background: submitting ? 'var(--fill-tertiary)' : 'var(--accent-primary)',
              color: submitting ? 'var(--fill-secondary)' : '#fff',
              cursor: submitting ? 'default' : 'pointer',
              fontSize: 13, fontWeight: 500,
            }}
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
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 40,
        textAlign: 'center',
      }}>
        <div style={{ fontSize: 32, marginBottom: 16, animation: 'spin 2s linear infinite' }}>⚙️</div>
        <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--fill-primary)', marginBottom: 8 }}>
          {(getString('discovery-mining-domain') || 'Mining domain: {name}').replace('{name}', name)}
        </div>
        <div style={{ fontSize: 13, color: 'var(--fill-secondary)' }}>
          {getString('discovery-mining-wait') || 'The mining process runs in the background. You can view progress in the domain detail page.'}
        </div>
      </div>
    </div>
  );
};

export default DomainCreateWizard;