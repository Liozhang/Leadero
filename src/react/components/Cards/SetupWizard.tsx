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
      const api = useLeaderoAPI();
      if (api.config?.getAllProviders) {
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
  }, []);

  // Load models when provider changes
  const loadModels = useCallback(async (providerId: string) => {
    try {
      const api = useLeaderoAPI();
      if (api.config?.getModelsByProvider) {
        const ms = await api.config.getModelsByProvider(providerId);
        const safe = Array.isArray(ms) ? ms : [];
        setModels(safe);
        if (safe.length > 0) setSelectedModelId(safe[0].id);
      }
    } catch {
      // API not ready
    }
  }, []);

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
      const api = useLeaderoAPI();
      // Test via bridge — the bridge handles provider config + AIProviderRegistry
      if (api.config?.testApiKey) {
        await api.config.testApiKey(selectedProviderId, apiKey);
        setStatus({ text: getString('setup-wizard-test-success'), cls: 'status-success' });
      } else {
        setStatus({ text: 'Test not available via bridge', cls: 'status-error' });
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
      const api = useLeaderoAPI();
      if (api.config?.setApiKeyForProvider) {
        api.config.setApiKeyForProvider(selectedProviderId, apiKey);
      }
      if (selectedModelId && api.config?.setModelForFeature) {
        api.config.setModelForFeature('chat', selectedModelId);
        api.config.setModelForFeature('agent', selectedModelId);
      }
      onComplete();
    } catch {
      setStatus({ text: 'Save failed', cls: 'status-error' });
    }
  }

  return (
    <div className="setup-wizard" id="setup-wizard-card">
      <div className="setup-wizard-header">{getString('setup-wizard-header')}</div>
      <div className="setup-wizard-desc">{getString('setup-wizard-desc')}</div>

      <div className="setup-wizard-providers">
        {providers.map((p) => (
          <div
            key={p.id}
            className={`setup-wizard-provider${p.id === selectedProviderId ? ' selected' : ''}`}
            onClick={() => setSelectedProviderId(p.id)}
          >
            {p.name}
          </div>
        ))}
      </div>

      <input
        type="password"
        className="setup-wizard-input"
        placeholder={getString('setup-wizard-enter-key', {
          args: { provider: providers.find((p) => p.id === selectedProviderId)?.name || 'provider' },
        })}
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />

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
