/**
 * ChatTab — Chat preference settings.
 */

import React, { useState, useEffect } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { notifyMarkdownThemeChange } from '../Markdown/MarkdownRenderer';

interface PrefSetting {
  key: string;
  label: string;
  type: 'toggle' | 'number' | 'select';
  default: any;
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
}

const PREFS: PrefSetting[] = [
  { key: 'chat.streaming', label: 'Stream Responses', type: 'toggle', default: true },
  { key: 'ai.temperature', label: 'Temperature', type: 'number', default: 0.7, min: 0, max: 2 },
  { key: 'ai.maxIterations', label: 'Max Agent Iterations', type: 'number', default: 10, min: 1, max: 50 },
  {
    key: 'chat.markdownTheme',
    label: 'Markdown 主题',
    type: 'select',
    default: 'default',
    options: [
      { value: 'default', label: '默认' },
      { value: 'github', label: 'GitHub' },
      { value: 'ds', label: 'DeepSeek' },
    ],
  },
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
    if (key === 'chat.markdownTheme') {
      notifyMarkdownThemeChange(value);
    }
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">Chat Preferences</div>
      {PREFS.map((p) => (
        <div key={p.key} className="settings-row">
          <span className="settings-label">{p.label}</span>
          {p.type === 'toggle' ? (
            <div
              className={`settings-toggle${values[p.key] ? ' active' : ''}`}
              onClick={() => handleChange(p.key, !values[p.key])}
            />
          ) : p.type === 'select' ? (
            <select
              className="settings-select"
              value={values[p.key] ?? p.default}
              onChange={(e) => handleChange(p.key, e.target.value)}
            >
              {p.options?.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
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
