/**
 * DiscoveryDashboard — Main entry component for Domain Discovery.
 *
 * Manages view state: 'list' | 'create' | 'detail'
 * Communicates with DiscoveryWindowBridge via PostMessageBridge.
 *
 * @module react/components/Discovery/DiscoveryDashboard
 */

import React, { useState, useCallback, useEffect } from 'react';
import { DomainList } from './DomainList';
import { DomainCreateWizard } from './DomainCreateWizard';
import { DomainDetail } from './DomainDetail';
import { getString } from '../../utils/locale';
import type { ResearchDomain } from '../../../types/discovery';
import { discRequest } from '../../utils/discoveryBridge';

export const DiscoveryDashboard: React.FC = () => {
  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDomains = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await discRequest<ResearchDomain[]>('discovery.listDomains');
      if (result) {
        if (Array.isArray(result)) {
          setDomains(result);
        } else {
          setDomains([]);
        }
      }
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || 'Failed to load domains'));
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchDomains(); }, [fetchDomains]);

  const handleCreateDomain = useCallback(async (payload: {
    name: string;
    seedKeywords: string[];
    seedPaperIds: number[];
    scope: string;
  }) => {
    setError(null);
    try {
      const domain = await discRequest<ResearchDomain>('discovery.createDomain', payload);
      if (domain) {
        await fetchDomains();
        try {
          await discRequest('discovery.startMining', { domainId: domain.id });
        } catch {
          // Mining failed to start — still navigate to detail, user can retry
        }
        setSelectedDomainId(domain.id);
        setView('detail');
      }
      return domain;
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e || 'Failed to create domain');
      setError(msg);
      return null;
    }
  }, [fetchDomains]);

  const handleSelectDomain = useCallback((domainId: string) => {
    setError(null);
    setSelectedDomainId(domainId);
    setView('detail');
  }, []);

  const handleBackToList = useCallback(() => {
    setError(null);
    setView('list');
    setSelectedDomainId(null);
    fetchDomains();
  }, [fetchDomains]);

  const handleDeleteDomain = useCallback((_deletedId: string) => {
    setError(null);
    setView('list');
    setSelectedDomainId(null);
    fetchDomains();
  }, [fetchDomains]);

  // ── Error state ──
  if (error) {
    return (
      <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
        <div className="leadero-header">
          <div className="leadero-header-title">
            {getString('discovery-title') || 'Domain Discovery'}
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 40, textAlign: 'center' }}>
          <div style={{ fontSize: 14, color: '#dc2626', marginBottom: 12 }}>
            {error}
          </div>
          <button
            onClick={fetchDomains}
            style={{ padding: '8px 20px', borderRadius: 6, border: '1px solid var(--border-primary)', background: 'var(--fill-primary)', color: 'var(--fill-primary)', cursor: 'pointer', fontSize: 13 }}
          >
            {getString('discovery-refresh') || 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  // ── View routing ──

  if (view === 'create') {
    return (
      <DomainCreateWizard
        onCreate={handleCreateDomain}
        onCancel={() => setView('list')}
      />
    );
  }

  if (view === 'detail' && selectedDomainId) {
    return (
      <DomainDetail
        domainId={selectedDomainId}
        onBack={handleBackToList}
        onDeleteDomain={handleDeleteDomain}
      />
    );
  }

  return (
    <DomainList
      domains={domains}
      loading={loading}
      onCreateClick={() => setView('create')}
      onSelectDomain={handleSelectDomain}
      onRefresh={fetchDomains}
    />
  );
};

export default DiscoveryDashboard;
