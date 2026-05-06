/**
 * SettingsPanel — Overlay panel for plugin settings.
 * Reuses ThreadListView overlay pattern (backdrop + right-slide panel).
 */

import React, { useState, useEffect } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { CloseIcon } from '../../utils/icons';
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
    }
  }

  return (
    <div className="settings-overlay-container">
      <div className="settings-overlay-backdrop" onClick={onClose} />
      <div className="settings-overlay-panel">
        {/* Header */}
        <div className="settings-header">
          <span className="settings-title">{getString('settings-title')}</span>
          <CloseIcon size={14} className="cursor-pointer font-color-secondary" onClick={onClose} />
        </div>

        {/* Tabs */}
        <div className="settings-tabs">
          {TABS.map((tab) => (
            <div
              key={tab.key}
              className={`settings-tab${activeTab === tab.key ? ' active' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              {getString(tab.labelKey)}
            </div>
          ))}
        </div>

        {/* Content */}
        <div className="settings-tab-content">
          {renderTab()}
        </div>
      </div>
    </div>
  );
}

function AboutTab() {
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
          try { Zotero.openPreferences('extensions.zotero.leadero'); } catch {}
        }}
      >
        {getString('settings-open-prefs')}
      </button>
    </div>
  );
}
