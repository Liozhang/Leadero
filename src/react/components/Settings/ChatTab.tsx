/**
 * ChatTab — Chat preference settings.
 */

import React, { useState, useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { addToastAtom } from '../../atoms/chat';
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
];

export function ChatTab() {
  const api = useLeaderoAPI();
  const addToast = useSetAtom(addToastAtom);
  const [values, setValues] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const map: Record<string, any> = {};
      for (const p of PREFS) {
        map[p.key] = await api.prefs.get(p.key) ?? p.default;
      }
      setValues(map);
    } catch {
      setLoadError(getString('settings-load-error-prefs'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [api]);

  async function handleChange(key: string, value: any) {
    const prev = values[key];
    setValues((v) => ({ ...v, [key]: value }));
    try {
      await api.prefs.setDynamic(key, value);
    } catch {
      setValues((v) => ({ ...v, [key]: prev }));
      addToast({ message: getString('settings-save-error-prefs'), severity: 'error' });
    }
  }

  if (loading) {
    return (
      <div className="settings-section">
        <div className="settings-section-title">{getString('settings-chat-title')}</div>
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>
          {getString('settings-loading')}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="settings-section">
        <div className="settings-section-title">{getString('settings-chat-title')}</div>
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>{loadError}</div>
        <button className="settings-btn" style={{ marginTop: 8, fontSize: 'var(--text-xs)', padding: '4px 12px' }} onClick={load}>
          {getString('settings-retry')}
        </button>
      </div>
    );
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
