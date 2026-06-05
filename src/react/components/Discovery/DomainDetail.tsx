/**
 * DomainDetail — Detail view for a single research domain.
 *
 * Shows domain header with status, tab bar for 11 entity dimensions,
 * entity cards with pagination, and the manual entity form modal.
 * Overview tab shows domain stats and recent activities.
 *
 * @module react/components/Discovery/DomainDetail
 */

import React, { useState, useEffect, useCallback } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import { EntityCard } from './EntityCard';
import { ManualEntityForm } from './ManualEntityForm';
import { DomainMap } from './DomainMap';
import { ActivityFeed } from './ActivityFeed';
import { STATUS_LABELS, STATUS_COLORS, ENTITY_TABS } from './constants';
import type { ResearchDomain, DomainEntity, EntityType } from '../../../types/discovery';

const bridge = (): PostMessageBridge => (window as any).__bridge;

interface Props {
  domainId: string;
  onBack: () => void;
  onDeleteDomain?: (domainId: string) => void;
}

export const DomainDetail: React.FC<Props> = ({ domainId, onBack, onDeleteDomain }) => {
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
    try {
      const result = await discRequest<{ items: DomainEntity[]; total: number }>(
        'discovery.getEntities',
        { domainId, entityType: activeTab, page, pageSize: PAGE_SIZE, sortBy: 'confidence' },
      );
      if (result) {
        setEntities(result.items);
        setTotalEntities(result.total);
      }
    } catch { /* ignore */ }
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
    const confirmed = window.confirm(
      (getString('discovery-delete-domain-confirm') || 'Delete domain "{name}" and all its entities? This cannot be undone.')
        .replace('{name}', domain?.name || ''),
    );
    if (!confirmed) return;
    try {
      await discRequest('discovery.deleteDomain', { id: domainId });
      onDeleteDomain?.(domainId);
    } catch { /* ignore — discRequest handles errors */ }
  }, [domainId, domain?.name, onDeleteDomain]);

  const totalPages = Math.ceil(totalEntities / PAGE_SIZE);

  if (!domain) {
    return (
      <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
        <div className="leadero-header">
          <button onClick={onBack} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 8px', color: 'var(--fill-secondary)', fontSize: 18 }}>←</button>
          <div className="leadero-header-title">{getString('discovery-loading') || 'Loading...'}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
      {/* Header */}
      <div className="leadero-header">
        <button
          onClick={onBack}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 8px', color: 'var(--fill-secondary)', fontSize: 18 }}
        >
          ←
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--fill-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {domain.name}
          </div>
        </div>
        <span style={{
          fontSize: 11, padding: '2px 10px', borderRadius: 10, flexShrink: 0,
          background: STATUS_COLORS[domain.status]?.bg,
          color: STATUS_COLORS[domain.status]?.text,
        }}>
          {STATUS_LABELS[domain.status] || domain.status}
        </span>
        {onDeleteDomain && (
          <div style={{ position: 'relative', marginLeft: 6 }}>
            <button
              onClick={() => setHeaderMenuOpen(!headerMenuOpen)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 6px', fontSize: 14, color: 'var(--fill-secondary)' }}
            >
              ⋯
            </button>
            {headerMenuOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 9 }} onClick={() => setHeaderMenuOpen(false)} />
                <div style={{
                  position: 'absolute', right: 0, top: '100%', zIndex: 10,
                  background: 'var(--fill-primary)', border: '1px solid var(--border-primary)',
                  borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.1)', minWidth: 140, overflow: 'hidden',
                }}>
                  {domain.status === 'active' && (
                    <button
                      onClick={() => { setHeaderMenuOpen(false); discRequest('discovery.pauseDomain', { id: domainId }); fetchDomain(); }}
                      style={{ display: 'block', width: '100%', padding: '8px 14px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--fill-primary)', textAlign: 'left' }}
                    >
                      {getString('discovery-pause') || 'Pause'}
                    </button>
                  )}
                  {domain.status === 'paused' && (
                    <button
                      onClick={() => { setHeaderMenuOpen(false); discRequest('discovery.resumeDomain', { id: domainId }); fetchDomain(); }}
                      style={{ display: 'block', width: '100%', padding: '8px 14px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--fill-primary)', textAlign: 'left' }}
                    >
                      {getString('discovery-resume') || 'Resume'}
                    </button>
                  )}
                  <button
                    onClick={handleDeleteDomain}
                    style={{ display: 'block', width: '100%', padding: '8px 14px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 12, color: '#dc2626', textAlign: 'left' }}
                  >
                    {getString('discovery-delete-domain') || 'Delete Domain'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Tab bar */}
      <div style={{
        display: 'flex', gap: 2, padding: '0 12px',
        borderBottom: '1px solid var(--border-primary)',
        overflow: 'auto', flexShrink: 0,
      }}>
        {ENTITY_TABS.map((tab) => {
          const count = tab.type === 'overview' ? null : entityCounts[tab.type];
          const isActive = activeTab === tab.type;
          return (
            <button
              key={tab.type}
              onClick={() => { setActiveTab(tab.type); setPage(1); }}
              style={{
                padding: '8px 12px',
                border: 'none',
                borderBottom: isActive ? '2px solid var(--accent-primary)' : '2px solid transparent',
                background: 'none',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: isActive ? 600 : 400,
                color: isActive ? 'var(--fill-primary)' : 'var(--fill-secondary)',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {tab.labelKey}
              {count != null && (
                <span style={{ marginLeft: 4, fontSize: 10, color: 'var(--fill-tertiary)' }}>{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div>
            {/* Stats */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8, marginBottom: 16 }}>
              {ENTITY_TABS.filter(t => t.type !== 'overview').map((tab) => (
                <div
                  key={tab.type}
                  onClick={() => setActiveTab(tab.type)}
                  style={{
                    padding: 12, borderRadius: 8,
                    border: '1px solid var(--border-primary)',
                    background: 'var(--fill-primary)',
                    cursor: 'pointer',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--fill-primary)' }}>
                    {entityCounts[tab.type] || 0}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--fill-secondary)' }}>{tab.labelKey}</div>
                </div>
              ))}
            </div>

            {/* Entity Graph */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fill-primary)', marginBottom: 8 }}>
                {getString('discovery-entity-graph') || 'Entity Graph'}
              </div>
              <DomainMap domainId={domainId} />
            </div>

            {/* Recent activities */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fill-primary)', marginBottom: 8 }}>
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--fill-secondary)' }}>
                {totalEntities} {getString('discovery-entities') || 'entities'}
              </div>
              <button
                onClick={() => setShowAddForm(true)}
                style={{
                  padding: '5px 12px', borderRadius: 6,
                  border: '1px solid var(--accent-primary)',
                  background: 'var(--fill-primary)',
                  color: 'var(--accent-primary)',
                  cursor: 'pointer', fontSize: 12, fontWeight: 500,
                }}
              >
                + {getString('discovery-add-entity') || 'Add'}
              </button>
            </div>

            {/* Entity list */}
            {loading ? (
              <div style={{ textAlign: 'center', padding: 30, color: 'var(--fill-secondary)', fontSize: 13 }}>
                {getString('discovery-loading') || 'Loading...'}
              </div>
            ) : entities.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 40, color: 'var(--fill-secondary)', fontSize: 13 }}>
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
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginTop: 12 }}>
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage(p => p - 1)}
                      style={{
                        padding: '4px 10px', borderRadius: 4,
                        border: '1px solid var(--border-primary)',
                        background: page <= 1 ? 'var(--fill-tertiary)' : 'var(--fill-primary)',
                        color: page <= 1 ? 'var(--fill-tertiary)' : 'var(--fill-primary)',
                        cursor: page <= 1 ? 'default' : 'pointer',
                        fontSize: 12,
                      }}
                    >
                      ←
                    </button>
                    <span style={{ padding: '4px 8px', fontSize: 12, color: 'var(--fill-secondary)' }}>
                      {page} / {totalPages}
                    </span>
                    <button
                      disabled={page >= totalPages}
                      onClick={() => setPage(p => p + 1)}
                      style={{
                        padding: '4px 10px', borderRadius: 4,
                        border: '1px solid var(--border-primary)',
                        background: page >= totalPages ? 'var(--fill-tertiary)' : 'var(--fill-primary)',
                        color: page >= totalPages ? 'var(--fill-tertiary)' : 'var(--fill-primary)',
                        cursor: page >= totalPages ? 'default' : 'pointer',
                        fontSize: 12,
                      }}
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