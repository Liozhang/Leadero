/**
 * AgentTab — Hierarchical agent profile with collapsible personality section.
 *
 * Shows: agent list → details (routes, tools, collapsible personality).
 * Loads both agents and their bound souls in one view.
 */

import React, { useState, useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { agentsAtom, bindingsAtom, soulsAtom } from '../../atoms/sidebar';
import { addToastAtom } from '../../atoms/chat';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { getString, getSoulName } from '../../utils/locale';
import type { AgentInfo, BindingInfo } from '../../atoms/sidebar';

/** Translate route match rules to natural language. */
function describeRoute(match: Record<string, string>): string {
  const parts: string[] = [];
  if (match.context === 'reader') {
    parts.push(getString('settings-agents-route-reader'));
  } else if (match.context === 'collection') {
    parts.push(getString('settings-agents-route-collection'));
  } else if (match.context === 'chat') {
    parts.push(getString('settings-agents-route-chat'));
  } else if (match.context === 'library') {
    parts.push(getString('settings-agents-route-library'));
  } else if (match.context === 'command') {
    parts.push(getString('settings-agents-route-command'));
  }
  if (match.channel) {
    parts.push(getString('settings-agents-route-channel', { args: { channel: match.channel } }) || `${match.channel} channel`);
  }
  if (match.command) {
    parts.push(getString('settings-agents-route-command-keyword', { args: { keyword: match.command } }) || `/${match.command}`);
  }
  return parts.join(' + ') || JSON.stringify(match);
}

export function AgentTab() {
  const api = useLeaderoAPI();
  const agents = useAtomValue(agentsAtom);
  const bindings = useAtomValue(bindingsAtom);
  const souls = useAtomValue(soulsAtom);
  const setAgents = useSetAtom(agentsAtom);
  const setBindings = useSetAtom(bindingsAtom);
  const setSouls = useSetAtom(soulsAtom);
  const addToast = useSetAtom(addToastAtom);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [styleExpanded, setStyleExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settingDefault, setSettingDefault] = useState<string | null>(null);

  async function loadData() {
    if (!api) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [agentList, bindingList, soulList] = await Promise.all([
        api.agent.listAgents(),
        api.agent.listBindings(),
        api.soul.list(),
      ]);
      setAgents(agentList);
      setBindings(bindingList);
      setSouls(soulList);
      const defaultAgent = agentList.find((a: AgentInfo) => a.default);
      if (defaultAgent) setSelectedId(defaultAgent.id);
    } catch {
      setLoadError(getString('settings-load-error-agents'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData(); }, [api, setAgents, setBindings, setSouls]);

  // Reset style expansion when selection changes
  useEffect(() => { setStyleExpanded(false); }, [selectedId]);

  const selectedAgent = agents.find((a) => a.id === selectedId) ?? null;
  const agentBindings = bindings.filter((b) => b.agentId === selectedId);
  const agentSoul = selectedAgent ? souls.find((s) => s.id === selectedAgent.soulId) : null;

  async function handleSetDefault(id: string) {
    if (!api) return;
    setSettingDefault(id);
    try {
      const ok = await api.agent.updateAgent(id, { default: true });
      if (ok) {
        setAgents((prev) => prev.map((a) => ({ ...a, default: a.id === id })));
      }
    } catch {
      addToast({ message: getString('settings-save-error-agent'), severity: 'error' });
    } finally {
      setSettingDefault(null);
    }
  }

  if (loading) {
    return (
      <div className="settings-section">
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>
          {getString('settings-loading')}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="settings-section">
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>{loadError}</div>
        <button className="settings-btn" style={{ marginTop: 8, fontSize: 'var(--text-xs)', padding: '4px 12px' }} onClick={loadData}>
          {getString('settings-retry')}
        </button>
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <div className="settings-section">
        <div className="font-color-secondary" style={{ padding: '12px 0' }}>{getString('settings-no-agents')}</div>
      </div>
    );
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">{getString('settings-agents-title')}</div>
      <div className="font-color-secondary" style={{ fontSize: 'var(--text-xs)', marginBottom: 12 }}>
        {getString('settings-agents-desc')}
      </div>

      {/* Agent list */}
      {agents.map((agent) => (
        <div
          key={agent.id}
          className={`settings-soul-item${selectedId === agent.id ? ' active' : ''}`}
          onClick={() => setSelectedId(agent.id)}
        >
          <div className="settings-soul-name">
            {getSoulName(agent.soulId || agent.id, agent.name)}
            {agent.default && (
              <span style={{ marginLeft: 6, fontSize: 'var(--text-xs)', opacity: 0.6 }}>
                {getString('settings-agents-default')}
              </span>
            )}
          </div>
          {agent.description && (
            <div className="settings-soul-desc">{agent.description.substring(0, 80)}</div>
          )}
        </div>
      ))}

      {/* Agent details */}
      {selectedAgent && (
        <>
          <div className="settings-section-title" style={{ marginTop: 16 }}>
            {selectedAgent.name}
          </div>

          {/* Default button */}
          {!selectedAgent.default && (
            <div style={{ marginBottom: 8 }}>
              <button
                className="settings-btn"
                style={{ fontSize: 'var(--text-xs)', padding: '4px 12px' }}
                onClick={() => handleSetDefault(selectedAgent.id)}
                disabled={settingDefault !== null}
              >
                {settingDefault === selectedAgent.id ? getString('settings-loading') : getString('settings-agents-set-default')}
              </button>
            </div>
          )}

          {/* Route rules */}
          {agentBindings.length > 0 && (
            <div className="settings-detail">
              <div className="settings-detail-label">{getString('settings-agents-routes')}</div>
              <div className="settings-detail-value" style={{ fontSize: 'var(--text-xs)' }}>
                {agentBindings.map((b: BindingInfo) => (
                  <div key={b.id} style={{ marginBottom: 2 }}>
                    {b.comment || describeRoute(b.match)}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tools */}
          {selectedAgent.skills && selectedAgent.skills.length > 0 && (
            <div className="settings-detail">
              <div className="settings-detail-label">
                {getString('settings-agents-tools')} ({selectedAgent.skills.length})
              </div>
              <div className="settings-detail-value" style={{ fontFamily: 'monospace', fontSize: 'var(--text-xs)' }}>
                {selectedAgent.skills.join(', ')}
              </div>
            </div>
          )}

          {/* Collapsible personality section */}
          <div className="settings-detail" style={{ marginTop: 8 }}>
            <div
              className="settings-detail-label"
              style={{ cursor: 'pointer', userSelect: 'none' }}
              onClick={() => setStyleExpanded(!styleExpanded)}
            >
              {styleExpanded ? '\u25BC' : '\u25B6'} {getString('settings-agents-style')}
            </div>
            {styleExpanded && agentSoul && (
              <div className="settings-detail-value" style={{ fontSize: 'var(--text-xs)' }}>
                {agentSoul.personality && (
                  <div style={{ marginBottom: 6 }}>
                    <div style={{ fontWeight: 500, marginBottom: 2, fontSize: 'var(--text-xs)' }}>{getString('settings-soul-personality')}</div>
                    <div style={{ opacity: 0.8 }}>{agentSoul.personality}</div>
                  </div>
                )}
                {agentSoul.values && (
                  <div style={{ marginBottom: 6 }}>
                    <div style={{ fontWeight: 500, marginBottom: 2, fontSize: 'var(--text-xs)' }}>{getString('settings-soul-values')}</div>
                    <div style={{ opacity: 0.8 }}>{agentSoul.values}</div>
                  </div>
                )}
                {agentSoul.constraints && (
                  <div>
                    <div style={{ fontWeight: 500, marginBottom: 2, fontSize: 'var(--text-xs)' }}>{getString('settings-soul-constraints')}</div>
                    <div style={{ opacity: 0.8 }}>{agentSoul.constraints}</div>
                  </div>
                )}
              </div>
            )}
            {styleExpanded && !agentSoul && (
              <div className="settings-detail-value font-color-secondary" style={{ fontSize: 'var(--text-xs)' }}>
                {getString('settings-agents-no-style')}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
