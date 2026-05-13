/**
 * AITab — Feature-model assignment settings.
 */

import React, { useState, useEffect } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { getString } from '../../utils/locale';

const FEATURES = [
  { key: 'chat', labelKey: 'settings-feature-chat' },
  { key: 'agent', labelKey: 'settings-feature-agent' },
  { key: 'translation', labelKey: 'settings-feature-translation' },
  { key: 'metadata', labelKey: 'settings-feature-metadata' },
  { key: 'vision', labelKey: 'settings-feature-vision' },
] as const;

export function AITab() {
  const api = useLeaderoAPI();
  const [models, setModels] = useState<Array<{ id: string; name: string; modelId: string; providerId: string }>>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});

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
      } catch {}
    }
    load();
  }, [api]);

  function handleChange(feature: string, modelId: string) {
    api.config.setModelForFeature(feature, modelId);
    setAssignments((prev) => ({ ...prev, [feature]: modelId }));
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">{getString('settings-feature-model-title')}</div>
      {FEATURES.map((f) => (
        <div key={f.key} className="settings-row">
          <span className="settings-label">{getString(f.labelKey)}</span>
          <select
            className="settings-select"
            value={assignments[f.key] || ''}
            onChange={(e) => handleChange(f.key, e.target.value)}
          >
            <option value="">{getString('settings-default')}</option>
            {models.map((m) => (
              <option key={m.id} value={m.modelId}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}
