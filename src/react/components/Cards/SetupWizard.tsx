/**
 * SetupWizard — First-time API key configuration card.
 * Provider pills, API key input, model selector, test/save/skip.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';

export interface SetupWizardProps {
  onComplete: () => void;
  onSkip: () => void;
}

export function SetupWizard({ onComplete, onSkip }: SetupWizardProps) {
  const api = useLeaderoAPI(); // Called once at top level (Hook rule)

  const [providers, setProviders] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedProviderId, setSelectedProviderId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [status, setStatus] = useState({ text: '', cls: '' });
  const [isTesting, setIsTesting] = useState(false);

  // Load providers via bridge API
  useEffect(() => {
    try {
      if (api?.config?.getAllProviders) {
        api.config.getAllProviders().then((all) => {
          const filtered = all.filter((p: any) => !p.authMode || p.authMode === 'api_key').slice(0, 8);
          setProviders(filtered);
          if (filtered.length > 0) {
            setSelectedProviderId(filtered[0].id);
          }
        }).catch(() => {});
      }
    } catch {
      // API not ready
    }
  }, [api]);

  // Load models when provider changes
  const loadModels = useCallback(async (providerId: string) => {
    try {
      if (api?.config?.getModelsByProvider) {
        const ms = await api.config.getModelsByProvider(providerId);
        const safe = Array.isArray(ms) ? ms : [];
        setModels(safe);
        if (safe.length > 0) setSelectedModelId(safe[0].id);
      }
    } catch {
      // API not ready
    }
  }, [api]);

  useEffect(() => {
    if (selectedProviderId) loadModels(selectedProviderId);
  }, [selectedProviderId, loadModels]);

  async function handleTest() {
    if (isTesting) return;
    if (!apiKey.trim()) {
      setStatus({ text: getString('setup-wizard-no-key'), cls: 'status-error' });
      return;
    }
    setIsTesting(true);
    setStatus({ text: getString('setup-wizard-testing'), cls: 'status-loading' });
    try {
      // Test via bridge — the bridge handles provider config + AIProviderRegistry
      if (api?.config?.testApiKey) {
        await api.config.testApiKey(selectedProviderId, apiKey);
        setStatus({ text: getString('setup-wizard-test-success'), cls: 'status-success' });
      } else {
        setStatus({ text: getString('setup-wizard-test-unavailable'), cls: 'status-error' });
      }
    } catch (e: any) {
      setStatus({
        text: getString('setup-wizard-test-failed', {
          args: { error: (e?.message || String(e)).slice(0, 80) },
        }),
        cls: 'status-error',
      });
    } finally {
      setIsTesting(false);
    }
  }

  function handleSave() {
    if (!apiKey.trim()) {
      setStatus({ text: getString('setup-wizard-no-key'), cls: 'status-error' });
      return;
    }
    try {
      if (api?.config?.setApiKeyForProvider) {
        api.config.setApiKeyForProvider(selectedProviderId, apiKey);
      }
      if (selectedModelId && api?.config?.setModelForFeature) {
        api.config.setModelForFeature('chat', selectedModelId);
        api.config.setModelForFeature('agent', selectedModelId);
      }
      onComplete();
    } catch {
      setStatus({ text: getString('setup-wizard-save-failed'), cls: 'status-error' });
    }
  }

  return (
    <div className="setup-wizard" id="setup-wizard-card" role="dialog" aria-label={getString('setup-wizard-header')}>
      <div className="setup-wizard-header">
        <span>{getString('setup-wizard-header')}</span>
        <span className="setup-wizard-progress">{getString('setup-wizard-progress', { args: { current: 1, total: 3 } })}</span>
      </div>
      <div className="setup-wizard-desc">{getString('setup-wizard-desc')}</div>

      <div className="setup-wizard-section-label">{getString('setup-wizard-step-provider')}</div>
      <div className="setup-wizard-providers" role="radiogroup" aria-label={getString('setup-wizard-step-provider')}>
        {providers.map((p) => (
          <div
            key={p.id}
            className={`setup-wizard-provider${p.id === selectedProviderId ? ' selected' : ''}`}
            role="radio"
            aria-checked={p.id === selectedProviderId}
            tabIndex={0}
            onClick={() => setSelectedProviderId(p.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedProviderId(p.id); } }}
          >
            {p.name}
          </div>
        ))}
      </div>

      <div className="setup-wizard-section-label">{getString('setup-wizard-step-apikey')}</div>
      <input
        type="password"
        className="setup-wizard-input"
        aria-label={getString('setup-wizard-enter-key', {
          args: { provider: providers.find((p) => p.id === selectedProviderId)?.name || 'provider' },
        })}
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />

      <div className="setup-wizard-section-label">{getString('setup-wizard-step-model')}</div>
      <div className="setup-wizard-model-row">
        <span className="setup-wizard-model-label">{getString('setup-wizard-model')}</span>
        <select
          className="setup-wizard-select"
          value={selectedModelId}
          onChange={(e) => setSelectedModelId(e.target.value)}
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>

      <div className={`setup-wizard-status ${status.cls}`}>{status.text}</div>

      <div className="setup-wizard-actions">
        <div
          className={`setup-wizard-btn setup-wizard-btn-test${isTesting ? ' opacity-50 pointer-events-none' : ''}`}
          role="button"
          tabIndex={0}
          onClick={handleTest}
        >
          {getString('setup-wizard-test')}
        </div>
        <div
          className="setup-wizard-btn setup-wizard-btn-save"
          role="button"
          tabIndex={0}
          onClick={handleSave}
        >
          {getString('setup-wizard-save')}
        </div>
        <div
          className="setup-wizard-btn setup-wizard-btn-dismiss"
          role="button"
          tabIndex={0}
          onClick={onSkip}
        >
          {getString('setup-wizard-skip')}
        </div>
      </div>
    </div>
  );
}
