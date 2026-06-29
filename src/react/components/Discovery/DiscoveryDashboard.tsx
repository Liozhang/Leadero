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
import { MiningConfigModal } from './MiningConfigModal';
import { getString } from '../../utils/locale';
import type { ResearchDomain } from '../../../types/discovery';
import { discRequest } from '../../utils/discoveryBridge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorBanner from '../ui/ErrorBanner';
import ErrorBoundary from '../ui/ErrorBoundary';

export const DiscoveryDashboard: React.FC = () => {
  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [miningWarning, setMiningWarning] = useState<string | null>(null);
  const [configModalDomainId, setConfigModalDomainId] = useState<string | null>(null);

  const fetchDomains = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await discRequest<ResearchDomain[]>('discovery.listDomains', undefined, 8000);
      if (result) {
        if (Array.isArray(result)) {
          setDomains(result);
        } else {
          setDomains([]);
        }
      } else {
        setDomains([]);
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
    setMiningWarning(null);
    try {
      const domain = await discRequest<ResearchDomain>('discovery.createDomain', payload);
      if (domain) {
        await fetchDomains();
        try {
          await discRequest('discovery.startMining', { domainId: domain.id });
        } catch (mineErr: any) {
          const mineMsg = typeof mineErr?.message === 'string' ? mineErr.message
            : String(mineErr?.message || mineErr || getString('discovery-mining-start-failed') || 'Mining failed to start');
          setMiningWarning(mineMsg);
        }
        setSelectedDomainId(domain.id);
        setView('detail');
      }
      return domain;
    } catch (e: any) {
      // Re-throw: wizard's handleSubmit catch(e) displays the specific error
      // while preserving form state (wizard stays mounted)
      throw e;
    }
  }, [fetchDomains]);

  const handleSelectDomain = useCallback((domainId: string) => {
    setError(null);
    setMiningWarning(null);
    setSelectedDomainId(domainId);
    setView('detail');
  }, []);

  const handleBackToList = useCallback(() => {
    setError(null);
    setMiningWarning(null);
    setView('list');
    setSelectedDomainId(null);
    fetchDomains();
  }, [fetchDomains]);

  const handleDeleteDomain = useCallback(async (domainId: string) => {
    if (!domainId) return;
    setError(null);
    try {
      await discRequest('discovery.deleteDomain', { id: domainId });
      setView('list');
      setSelectedDomainId(null);
      fetchDomains();
    } catch (e: any) {
      setError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-delete-domain-error') || 'Failed to delete domain'));
    }
  }, [fetchDomains]);

  const handleOpenConfig = useCallback((domainId: string) => {
    setConfigModalDomainId(domainId);
  }, []);

  // ── Error state ──
  if (error) {
    return (
      <ErrorBoundary>
        <div className="discovery-dashboard" data-window="">
          <div className="discovery-header">
            <div className="discovery-header-title">
              {getString('discovery-title')}
            </div>
          </div>
          <EmptyState>
            <ErrorBanner message={error} />
            <Button variant="outline" size="md" onClick={fetchDomains}>
              {getString('discovery-refresh')}
            </Button>
          </EmptyState>
        </div>
      </ErrorBoundary>
    );
  }

  // ── View routing ──

  if (view === 'create') {
    return (
      <ErrorBoundary>
        <DomainCreateWizard
          onCreate={handleCreateDomain}
          onCancel={() => setView('list')}
        />
      </ErrorBoundary>
    );
  }

  if (view === 'detail' && selectedDomainId) {
    return (
      <ErrorBoundary>
        <DomainDetail
          domainId={selectedDomainId}
          onBack={handleBackToList}
          onDeleteDomain={handleDeleteDomain}
          miningWarning={miningWarning}
        />
      </ErrorBoundary>
    );
  }

  const configDomain = configModalDomainId ? domains.find(d => d.id === configModalDomainId) : null;

  return (
    <ErrorBoundary>
      <>
        <DomainList
          domains={domains}
          loading={loading}
          onCreateClick={() => setView('create')}
          onSelectDomain={handleSelectDomain}
          onRefresh={fetchDomains}
          onDeleteDomain={handleDeleteDomain}
          onOpenConfig={handleOpenConfig}
        />
        {configModalDomainId && configDomain && (
          <MiningConfigModal
            domainId={configModalDomainId}
            domainConfig={configDomain.config}
            domainStatus={configDomain.status}
            onClose={() => setConfigModalDomainId(null)}
            onConfigChanged={fetchDomains}
          />
        )}
      </>
    </ErrorBoundary>
  );
};

export default DiscoveryDashboard;
