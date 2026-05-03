/**
 * ChatTab — Chat preference settings.
 */

import React, { useState, useEffect } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { getString } from '../../utils/locale';

interface PrefSetting {
  key: string;
  labelKey: string;
  type: 'toggle' | 'number';
  default: any;
  min?: number;
  max?: number;
}

const PREFS: PrefSetting[] = [
  { key: 'chat.streaming', labelKey: 'settings-chat-streaming', type: 'toggle', default: true },
  { key: 'ai.temperature', labelKey: 'settings-chat-temperature', type: 'number', default: 0.7, min: 0, max: 2 },
  { key: 'ai.maxIterations', labelKey: 'settings-chat-max-iterations', type: 'number', default: 10, min: 1, max: 50 },
];

export function ChatTab() {
  const api = useLeaderoAPI();
  const [values, setValues] = useState<Record<string, any>>({});

  useEffect(() => {
    const map: Record<string, any> = {};
    for (const p of PREFS) {
      map[p.key] = api.prefs.get(p.key) ?? p.default;
    }
    setValues(map);
  }, [api]);

  function handleChange(key: string, value: any) {
    api.prefs.setDynamic(key, value);
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">{getString('settings-chat-title')}</div>
      {PREFS.map((p) => (
        <div key={p.key} className="settings-row">
          <span className="settings-label">{getString(p.labelKey)}</span>
          {p.type === 'toggle' ? (
            <div
              className={`settings-toggle${values[p.key] ? ' active' : ''}`}
              onClick={() => handleChange(p.key, !values[p.key])}
            />
          ) : (
            <input
              className="settings-input"
              type="number"
              value={values[p.key] ?? p.default}
              min={p.min}
              max={p.max}
              onChange={(e) => handleChange(p.key, parseFloat(e.target.value) || p.default)}
            />
          )}
        </div>
      ))}
    </div>
  );
}
