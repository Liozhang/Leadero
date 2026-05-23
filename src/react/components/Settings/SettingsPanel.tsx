/**
 * SettingsPanel — Overlay panel for plugin settings.
 * Reuses ThreadListView overlay pattern (backdrop + right-slide panel).
 */

import React, { useState, useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { addToastAtom } from '../../atoms/chat';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { CloseIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';
import { getString } from '../../utils/locale';
import { AITab } from './AITab';
import { AgentTab } from './AgentTab';
import { ChatTab } from './ChatTab';

export interface SettingsPanelProps {
  onClose: () => void;
}

type SettingsTab = 'ai' | 'agents' | 'chat' | 'about';

const TABS: { key: SettingsTab; labelKey: string }[] = [
  { key: 'ai', labelKey: 'settings-tab-ai' },
  { key: 'agents', labelKey: 'settings-tab-agents' },
  { key: 'chat', labelKey: 'settings-tab-chat' },
  { key: 'about', labelKey: 'settings-tab-about' },
];

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('ai');

  function renderTab() {
    switch (activeTab) {
      case 'ai': return <AITab />;
      case 'agents': return <AgentTab />;
      case 'chat': return <ChatTab />;
      case 'about': return <AboutTab />;
      default: return null;
    }
  }

  return (
    <div className="settings-overlay-container">
      <div className="settings-overlay-backdrop" onClick={onClose} />
      <div className="settings-overlay-panel">
        {/* Header */}
        <div className="settings-header">
          <span className="settings-title">{getString('settings-title')}</span>
          <CloseIcon size={ICON.base} className="cursor-pointer font-color-secondary" onClick={onClose} />
        </div>

        {/* Tabs */}
        <div className="settings-tabs" role="tablist">
          {TABS.map((tab) => (
            <div
              key={tab.key}
              id={`settings-tab-${tab.key}`}
              className={`settings-tab${activeTab === tab.key ? ' active' : ''}`}
              role="tab"
              aria-selected={activeTab === tab.key}
              aria-controls={`settings-panel-${tab.key}`}
              tabIndex={activeTab === tab.key ? 0 : -1}
              onClick={() => setActiveTab(tab.key)}
              onKeyDown={(e) => {
                const idx = TABS.findIndex((t) => t.key === tab.key);
                let nextIdx: number | undefined;
                if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
                else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
                if (nextIdx !== undefined) {
                  e.preventDefault();
                  setActiveTab(TABS[nextIdx].key);
                  document.getElementById(`settings-tab-${TABS[nextIdx].key}`)?.focus();
                }
              }}
            >
              {getString(tab.labelKey)}
            </div>
          ))}
        </div>

        {/* Content */}
        <div className="settings-tab-content" role="tabpanel" id={`settings-panel-${activeTab}`} aria-labelledby={`settings-tab-${activeTab}`}>
          {renderTab()}
        </div>
      </div>
    </div>
  );
}

function AboutTab() {
  const addToast = useSetAtom(addToastAtom);
  return (
    <div className="settings-section">
      <div className="settings-section-title">{getString('menuitem-leadero-label')}</div>
      <div className="settings-row">
        <span className="settings-label">{getString('settings-version')}</span>
        <span className="font-color-secondary">0.1.0</span>
      </div>
      <div className="settings-row">
        <span className="settings-label">{getString('settings-description')}</span>
        <span className="font-color-secondary">{getString('settings-description-text')}</span>
      </div>
      <div className="settings-section-title" style={{ marginTop: 16 }}>{getString('settings-actions')}</div>
      <button
        className="settings-btn"
        onClick={() => {
          try { Zotero.openPreferences('extensions.zotero.leadero'); } catch {
            addToast({ message: getString('settings-open-prefs-error'), severity: 'error' });
          }
        }}
      >
        {getString('settings-open-prefs')}
      </button>
    </div>
  );
}
