/**
 * AITab — Feature-model assignment settings.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { getString } from '../../utils/locale';

const FEATURES = [
  { key: 'agent', labelKey: 'settings-feature-agent', descKey: 'settings-feature-agent-desc' },
  { key: 'chat', labelKey: 'settings-feature-chat', descKey: 'settings-feature-chat-desc' },
  { key: 'translation', labelKey: 'settings-feature-translation', descKey: 'settings-feature-translation-desc' },
  { key: 'vision', labelKey: 'settings-feature-vision', descKey: 'settings-feature-vision-desc' },
  { key: 'embedding', labelKey: 'settings-feature-embedding', descKey: 'settings-feature-embedding-desc' },
  { key: 'image-gen', labelKey: 'settings-feature-image-gen', descKey: 'settings-feature-image-gen-desc' },
  { key: 'image-edit', labelKey: 'settings-feature-image-edit', descKey: 'settings-feature-image-edit-desc' },
] as const;

/** Group models by providerId, preserving insertion order. */
function groupByProvider(models: Array<{ id: string; name: string; modelId: string; providerId: string }>) {
  const map = new Map<string, Array<{ id: string; name: string; modelId: string; providerId: string }>>();
  for (const m of models) {
    const list = map.get(m.providerId);
    if (list) {
      list.push(m);
    } else {
      map.set(m.providerId, [m]);
    }
  }
  return map;
}

export function AITab() {
  const api = useLeaderoAPI();
  const [models, setModels] = useState<Array<{ id: string; name: string; modelId: string; providerId: string }>>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const grouped = useMemo(() => groupByProvider(models), [models]);

  useEffect(() => {
    async function load() {
      try {
        const list = await api.model.list();
        setModels(list);
        const map: Record<string, string> = {};
        for (const f of FEATURES) {
          map[f.key] = await api.config.getModelForFeature(f.key) || '';
        }
        setAssignments(map);
      } catch {
        setError(getString('settings-load-error') || 'Failed to load model settings.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [api]);

  async function handleChange(feature: string, modelId: string) {
    const prev = assignments[feature];
    setAssignments((p) => ({ ...p, [feature]: modelId }));
    try {
      await api.config.setModelForFeature(feature, modelId);
    } catch {
      setAssignments((p) => ({ ...p, [feature]: prev }));
    }
  }

  if (loading) {
    return (
      <div className="settings-section">
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>
          {getString('settings-loading') || 'Loading...'}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="settings-section">
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>
          {error}
        </div>
      </div>
    );
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">{getString('settings-feature-model-title')}</div>
      <div className="font-color-secondary" style={{ fontSize: 'var(--text-xs)', marginBottom: 12 }}>
        {getString('settings-ai-desc')}
      </div>
      {FEATURES.map((f) => (
        <div key={f.key} className="settings-feature-card">
          <div className="settings-label">{getString(f.labelKey)}</div>
          <div className="settings-feature-desc">{getString(f.descKey)}</div>
          <select
            className="settings-select"
            value={assignments[f.key] || ''}
            onChange={(e) => handleChange(f.key, e.target.value)}
          >
            <option value="">{getString('settings-default-hint')}</option>
            {[...grouped.entries()].map(([providerId, providerModels]) => (
              <optgroup key={providerId} label={providerId.charAt(0).toUpperCase() + providerId.slice(1)}>
                {providerModels.map((m) => (
                  <option key={m.id} value={m.modelId}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}
