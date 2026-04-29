/**
 * SettingsPanel — Overlay panel for plugin settings.
 * Reuses ThreadListView overlay pattern (backdrop + right-slide panel).
 */

import React, { useState, useEffect } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { CloseIcon } from '../../utils/icons';
import { AITab } from './AITab';
import { SoulTab } from './SoulTab';
import { ChatTab } from './ChatTab';

export interface SettingsPanelProps {
  onClose: () => void;
}

type SettingsTab = 'ai' | 'soul' | 'chat' | 'about';

const TABS: { key: SettingsTab; label: string }[] = [
  { key: 'ai', label: 'AI' },
  { key: 'soul', label: 'Soul' },
  { key: 'chat', label: 'Chat' },
  { key: 'about', label: 'About' },
];

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('ai');

  function renderTab() {
    switch (activeTab) {
      case 'ai': return <AITab />;
      case 'soul': return <SoulTab />;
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
          <span className="settings-title">Settings</span>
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
              {tab.label}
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
      <div className="settings-section-title">Leadero</div>
      <div className="settings-row">
        <span className="settings-label">Version</span>
        <span className="font-color-secondary">0.1.0</span>
      </div>
      <div className="settings-row">
        <span className="settings-label">Description</span>
        <span className="font-color-secondary">Leading open academic agent for Zotero</span>
      </div>
      <div className="settings-section-title" style={{ marginTop: 16 }}>Actions</div>
      <button
        className="settings-btn"
        onClick={() => {
          try { Zotero.openPreferences('extensions.zotero.leadero'); } catch {}
        }}
      >
        Open Zotero Preferences
      </button>
    </div>
  );
}
