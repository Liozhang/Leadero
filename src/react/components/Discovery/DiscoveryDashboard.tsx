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
import type { ResearchDomain } from '../../../types/discovery';
import { discRequest } from '../../utils/discoveryBridge';

export const DiscoveryDashboard: React.FC = () => {
  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDomains = useCallback(async () => {
    try {
      const result = await discRequest<ResearchDomain[]>('discovery.listDomains');
      if (result) setDomains(result);
    } catch { /* bridge error */ }
    setLoading(false);
  }, []);

  useEffect(() => { fetchDomains(); }, [fetchDomains]);

  const handleCreateDomain = useCallback(async (payload: {
    name: string;
    seedKeywords: string[];
    seedPaperIds: number[];
    scope: string;
  }) => {
    const domain = await discRequest<ResearchDomain>('discovery.createDomain', payload);
    if (domain) {
      await fetchDomains();
      // Start mining immediately after creation
      try {
        await discRequest('discovery.startMining', { domainId: domain.id });
      } catch (e: any) {
        // Mining failed to start — still navigate to detail, user can retry
      }
      setSelectedDomainId(domain.id);
      setView('detail');
    }
    return domain;
  }, [fetchDomains]);

  const handleSelectDomain = useCallback((domainId: string) => {
    setSelectedDomainId(domainId);
    setView('detail');
  }, []);

  const handleBackToList = useCallback(() => {
    setView('list');
    setSelectedDomainId(null);
    fetchDomains();
  }, [fetchDomains]);

  // ── Render ──

  if (view === 'create') {
    return (
      <DomainCreateWizard
        onCreate={handleCreateDomain}
        onCancel={() => setView('list')}
      />
    );
  }

  const handleDeleteDomain = useCallback((_deletedId: string) => {
    setView('list');
    setSelectedDomainId(null);
    fetchDomains();
  }, [fetchDomains]);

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