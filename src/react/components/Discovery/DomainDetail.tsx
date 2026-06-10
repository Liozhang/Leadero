/**
 * DomainDetail — Detail view for a single research domain.
 *
 * Shows domain header with status, tab bar for 11 entity dimensions,
 * entity cards with pagination, and the manual entity form modal.
 * Overview tab shows domain stats and recent activities.
 *
 * @module react/components/Discovery/DomainDetail
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import { EntityCard } from './EntityCard';
import { ManualEntityForm } from './ManualEntityForm';
import { DomainMap } from './DomainMap';
import { ActivityFeed } from './ActivityFeed';
import { TabBar } from '../ui/TabBar';
import type { TabItem } from '../ui/TabBar';
import { StatMiniCard } from '../ui/StatMiniCard';
import { StatusBadge } from '../ui/StatusBadge';
import { ContextMenu } from '../ui/ContextMenu';
import type { ContextMenuItem } from '../ui/ContextMenu';
import { getStatusLabel, ENTITY_TABS } from './constants';
import type { ResearchDomain, DomainEntity, EntityType } from '../../../types/discovery';

// This runs inside the iframe. __bridge is set by index.tsx on the iframe window
// when the 'leadero-discovery-init' message is received (not __discoveryBridge which is on the XUL parent).
const bridge = (): PostMessageBridge => (window as any).__bridge;

interface Props {
  domainId: string;
  onBack: () => void;
  onDeleteDomain?: (domainId: string) => void;
  miningWarning?: string | null;
}

export const DomainDetail: React.FC<Props> = ({ domainId, onBack, onDeleteDomain, miningWarning }) => {
  const [domain, setDomain] = useState<ResearchDomain | null>(null);
  const [activeTab, setActiveTab] = useState<EntityType | 'overview'>('overview');
  const [entities, setEntities] = useState<DomainEntity[]>([]);
  const [entityCounts, setEntityCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalEntities, setTotalEntities] = useState(0);
  const [showAddForm, setShowAddForm] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [editEntity, setEditEntity] = useState<DomainEntity | null>(null);
  const [entityError, setEntityError] = useState<string | null>(null);
  const [domainError, setDomainError] = useState<string | null>(null);
  const PAGE_SIZE = 20;

  const fetchDomain = useCallback(async () => {
    const state = await discRequest<any>('discovery.getDomainState', { domainId });
    if (state) {
      setDomain(state.domain);
      setEntityCounts(state.entityCounts || {});
    }
  }, [domainId]);

  const fetchEntities = useCallback(async () => {
    if (activeTab === 'overview') return;
    setLoading(true);
    setEntityError(null);
    try {
      const result = await discRequest<{ items: DomainEntity[]; total: number }>(
        'discovery.getEntities',
        { domainId, entityType: activeTab, page, pageSize: PAGE_SIZE, sortBy: 'confidence' },
      );
      if (result) {
        setEntities(result.items);
        setTotalEntities(result.total);
      }
    } catch (e: any) {
      setEntityError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-entities-load-error') || 'Failed to load entities'));
    }
    setLoading(false);
  }, [domainId, activeTab, page]);

  useEffect(() => { fetchDomain(); }, [fetchDomain]);
  useEffect(() => { fetchEntities(); }, [fetchEntities]);

  // Listen for mining progress notifications
  useEffect(() => {
    const b = bridge();
    if (!b) return;
    const unsub = b.on('discovery.miningProgress', (payload: any) => {
      if (payload?.domainId === domainId) {
        fetchDomain();
        if (activeTab !== 'overview') fetchEntities();
      }
    });
    const unsub2 = b.on('discovery.miningComplete', (payload: any) => {
      if (payload?.domainId === domainId) {
        fetchDomain();
        if (activeTab !== 'overview') fetchEntities();
      }
    });
    return () => { unsub(); unsub2(); };
  }, [domainId, activeTab, fetchDomain, fetchEntities]);

  const handleSaveEntity = useCallback(async (data: {
    domainId: string;
    entityType: EntityType;
    name: string;
    description: string;
    metadata: Record<string, any>;
  }) => {
    if (editEntity) {
      // Edit mode — call updateEntity (W5)
      const ok = await discRequest<any>('discovery.updateEntity', {
        entityId: editEntity.id,
        patch: {
          name: data.name,
          description: data.description,
          metadata: JSON.stringify(data.metadata),
        },
      });
      if (ok) {
        setEditEntity(null);
        fetchEntities();
        fetchDomain();
        return true;
      }
      return false;
    }
    // Add mode
    const result = await discRequest<any>('discovery.addEntity', data);
    if (result) {
      setShowAddForm(false);
      fetchEntities();
      fetchDomain();
      return true;
    }
    return false;
  }, [editEntity, fetchEntities, fetchDomain]);

  const handleDeleteEntity = useCallback(async (entity: DomainEntity) => {
    const confirmed = window.confirm(
      (getString('discovery-delete-confirm') || 'Delete "{name}"? This cannot be undone.')
        .replace('{name}', entity.name),
    );
    if (!confirmed) return;
    await discRequest('discovery.deleteEntity', { entityId: entity.id });
    // Always refresh — discRequest may return null for success-only responses
    fetchEntities();
    fetchDomain();
  }, [fetchEntities, fetchDomain]);

  const handleDeleteDomain = useCallback(async () => {
    setHeaderMenuOpen(false);
    setDomainError(null);
    const confirmed = window.confirm(
      (getString('discovery-delete-domain-confirm') || 'Delete domain "{name}" and all its entities? This cannot be undone.')
        .replace('{name}', domain?.name || ''),
    );
    if (!confirmed) return;
    try {
      await discRequest('discovery.deleteDomain', { id: domainId });
      // Navigate back to list — do NOT call onDeleteDomain(domainId) here,
      // because onDeleteDomain is DiscoveryDashboard.handleDeleteDomain which
      // sends a second deleteDomain request, causing double deletion.
      onBack();
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-delete-domain-error') || 'Failed to delete domain');
      setDomainError(msg);
    }
  }, [domainId, domain?.name, onBack]);

  const totalPages = Math.ceil(totalEntities / PAGE_SIZE);

  // Hooks must be called before any conditional return (Rules of Hooks).
  // Guard internals with domain null-check.
  const headerMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!domain) return [];
    const items: ContextMenuItem[] = [];
    if (domain.status === 'active') {
      items.push({
        label: getString('discovery-pause') || 'Pause',
        onClick: () => { discRequest('discovery.pauseDomain', { id: domainId }); fetchDomain(); },
      });
    }
    if (domain.status === 'paused') {
      items.push({
        label: getString('discovery-resume') || 'Resume',
        onClick: () => { discRequest('discovery.resumeDomain', { id: domainId }); fetchDomain(); },
      });
    }
    items.push({
      label: getString('discovery-delete-domain') || 'Delete Domain',
      onClick: handleDeleteDomain,
      danger: true,
    });
    return items;
  }, [domain, domainId, fetchDomain, handleDeleteDomain]);

  const tabBarTabs = useMemo<TabItem[]>(() =>
    ENTITY_TABS.map((tab) => ({
      key: tab.type,
      label: getString(tab.labelKey),
      count: tab.type === 'overview' ? null : (entityCounts[tab.type] ?? null),
    })),
    [entityCounts],
  );

  if (!domain) {
    return (
      <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
        <div className="discovery-header">
          <button onClick={onBack} className="discovery-back-btn">←</button>
          <div className="discovery-header-title">{getString('discovery-loading') || 'Loading...'}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
      {/* Header */}
      <div className="discovery-header">
        <button onClick={onBack} className="discovery-back-btn">←</button>
        <div className="discovery-header-title" style={{ flex: 1, minWidth: 0 }}>
          <div className="discovery-domain-name">{domain.name}</div>
        </div>
        <StatusBadge status={domain.status} label={getStatusLabel(domain.status)} />
        {onDeleteDomain && (
          <div className="discovery-header-actions">
            <button
              onClick={() => setHeaderMenuOpen(!headerMenuOpen)}
              className="discovery-back-btn"
              style={{ padding: '4px 6px', fontSize: 14 }}
            >
              ⋯
            </button>
            {headerMenuOpen && (
              <ContextMenu
                items={headerMenuItems}
                onClose={() => setHeaderMenuOpen(false)}
              />
            )}
          </div>
        )}
      </div>

      {/* Warning / Error banners */}
      {miningWarning && (
        <div className="discovery-warning-banner">
          {getString('discovery-mining-start-failed') || 'Mining failed to start'}: {miningWarning}
        </div>
      )}
      {domainError && (
        <div className="discovery-error-banner">
          <span>{domainError}</span>
          <button onClick={() => setDomainError(null)} className="discovery-error-banner-close">x</button>
        </div>
      )}

      {/* Tab bar */}
      <TabBar
        tabs={tabBarTabs}
        activeKey={activeTab}
        onChange={(key) => { setActiveTab(key as EntityType | 'overview'); setPage(1); }}
      />

      {/* Content */}
      <div className="discovery-content-area">
        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div>
            {/* Stats */}
            <div className="discovery-stats-grid">
              {ENTITY_TABS.filter(t => t.type !== 'overview').map((tab) => (
                <StatMiniCard
                  key={tab.type}
                  value={entityCounts[tab.type] || 0}
                  label={getString(tab.labelKey)}
                  onClick={() => setActiveTab(tab.type)}
                />
              ))}
            </div>

            {/* Entity Graph */}
            <div className="discovery-section-block">
              <div className="discovery-section-heading">
                {getString('discovery-entity-graph') || 'Entity Graph'}
              </div>
              <DomainMap domainId={domainId} />
            </div>

            {/* Recent activities */}
            <div className="discovery-section-block">
              <div className="discovery-section-heading">
                {getString('discovery-recent-activity') || 'Recent Activity'}
              </div>
              <ActivityFeed domainId={domainId} maxItems={15} />
            </div>
          </div>
        )}

        {/* Entity Tabs */}
        {activeTab !== 'overview' && (
          <div>
            {/* Toolbar */}
            <div className="discovery-entity-toolbar">
              <div className="discovery-entity-count">
                {totalEntities} {getString('discovery-entities') || 'entities'}
              </div>
              <button
                onClick={() => setShowAddForm(true)}
                className="brain-btn"
              >
                + {getString('discovery-add-entity') || 'Add'}
              </button>
            </div>

            {/* Entity list */}
            {entityError ? (
              <div className="discovery-error-state">
                <div className="discovery-error-text">{entityError}</div>
                <button
                  onClick={fetchEntities}
                  className="brain-btn"
                >
                  {getString('discovery-refresh') || 'Retry'}
                </button>
              </div>
            ) : loading ? (
              <div className="discovery-loading-state">
                {getString('discovery-loading') || 'Loading...'}
              </div>
            ) : entities.length === 0 ? (
              <div className="discovery-empty-state">
                {getString('discovery-no-entities') || 'No entities found in this dimension.'}
              </div>
            ) : (
              <>
                {entities.map((e) => (
                  <EntityCard
                    key={e.id}
                    entity={e}
                    onEdit={setEditEntity}
                    onDelete={handleDeleteEntity}
                  />
                ))}

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="brain-pagination">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage(p => p - 1)}
                      className="brain-btn"
                    >
                      ←
                    </button>
                    <span className="brain-pagination-info">
                      {page} / {totalPages}
                    </span>
                    <button
                      disabled={page >= totalPages}
                      onClick={() => setPage(p => p + 1)}
                      className="brain-btn"
                    >
                      →
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {(showAddForm || editEntity) && (
        <ManualEntityForm
          domainId={domainId}
          entity={editEntity}
          onSave={handleSaveEntity}
          onCancel={() => { setShowAddForm(false); setEditEntity(null); }}
        />
      )}
    </div>
  );
};

export default DomainDetail;