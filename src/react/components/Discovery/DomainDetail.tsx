/**
 * DomainDetail — Detail view for a single research domain.
 *
 * Uses a grouped sidebar navigation (modeled after Brain's brain-nav pattern)
 * with 3 entity groups (Academic, Industry, Resources) plus an Overview item.
 * Overview shows entity relationship graph and recent activity timeline.
 *
 * @module react/components/Discovery/DomainDetail
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import { EntityCard } from './EntityCard';
import { EntityDetailView } from './EntityDetailView';
import { ManualEntityForm } from './ManualEntityForm';
import { DomainMap } from './DomainMap';
import { ActivityFeed } from './ActivityFeed';
import { StatusBadge } from '../ui/StatusBadge';
import { ContextMenu } from '../ui/ContextMenu';
import type { ContextMenuItem } from '../ui/ContextMenu';
import { getStatusLabel, getEntityTypeLabel, NAV_GROUPS, getEntityColor } from './constants';
import type { ResearchDomain, DomainEntity, EntityType } from '../../../types/discovery';

// This runs inside the iframe. __bridge is set by index.tsx on the iframe window
// when the 'leadero-discovery-init' message is received (not __discoveryBridge which is on the XUL parent).
const bridge = (): PostMessageBridge => (window as any).__bridge;

type FollowFrequency = 'manual' | 'daily' | '7days' | 'monthly' | '3months';
type MiningMode = 'quick-scan' | 'deep-mining';

const FREQ_TO_CRON: Record<string, string> = {
  daily: '0 9 * * *',
  '7days': '0 9 */7 * *',
  monthly: '0 9 1 * *',
  '3months': '0 9 1 1,4,7,10 *',
};

function parseDomainConfig(configStr: string | null | undefined): {
  cronEnabled: boolean; cronSchedule: string;
  miningMode: MiningMode; followFrequency: FollowFrequency;
} {
  try {
    const c = JSON.parse(configStr || '{}');
    return {
      cronEnabled: c.cronEnabled ?? false,
      cronSchedule: c.cronSchedule ?? '',
      miningMode: c.miningMode ?? 'deep-mining',
      followFrequency: c.followFrequency ?? 'manual',
    };
  } catch {
    return { cronEnabled: false, cronSchedule: '', miningMode: 'deep-mining', followFrequency: 'manual' };
  }
}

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
  const [selectedEntityId, setSelectedEntityId] = useState<number | null>(null);
  const [entityError, setEntityError] = useState<string | null>(null);
  const [domainError, setDomainError] = useState<string | null>(null);
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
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

  const handleConfigChange = useCallback(async (field: 'miningMode' | 'followFrequency', value: string) => {
    if (!domain) return;
    setConfigSaving(true);
    setConfigError(null);
    try {
      const config = parseDomainConfig(domain.config);
      const updated = { ...config, [field]: value };

      if (field === 'followFrequency') {
        if (value === 'manual') {
          updated.cronEnabled = false;
          updated.cronSchedule = '';
          await discRequest('discovery.disableTracking', { domainId });
        } else {
          const cronExpr = FREQ_TO_CRON[value];
          updated.cronEnabled = true;
          updated.cronSchedule = cronExpr;
          await discRequest('discovery.enableTracking', { domainId, cronExpr });
        }
      }

      await discRequest('discovery.updateDomainConfig', {
        domainId,
        config: JSON.stringify(updated),
      });

      fetchDomain();
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e);
      setConfigError(msg);
    } finally {
      setConfigSaving(false);
    }
  }, [domain, domainId, fetchDomain]);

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

  const totalEntityCount = useMemo(
    () => Object.values(entityCounts).reduce((a, b) => a + b, 0),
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
      <div className="discovery-detail-layout">
        {/* ── Sidebar Navigation ── */}
        <nav className="discovery-detail-nav" role="navigation" aria-label="Domain navigation">
          {/* Back + domain name */}
          <button className="discovery-nav-back" onClick={onBack}>
            ← {domain.name}
          </button>

          {/* Overview */}
          <button
            className={`discovery-nav-overview${activeTab === 'overview' ? ' active' : ''}`}
            role="tab" aria-selected={activeTab === 'overview'}
            onClick={() => setActiveTab('overview')}
          >
            {getString('discovery-tab-overview')}
          </button>

          {/* Entity groups */}
          {NAV_GROUPS.map((group) => (
            <React.Fragment key={group.id}>
              <div className="discovery-nav-group-label">{getString(group.labelKey)}</div>
              {group.types.map((type) => (
                <button
                  key={type}
                  className={`discovery-nav-item${activeTab === type ? ' active' : ''}`}
                  role="tab" aria-selected={activeTab === type}
                  onClick={() => { setActiveTab(type); setPage(1); }}
                >
                  <span className="discovery-nav-dot" style={{ background: getEntityColor(type) }} />
                  <span>{getEntityTypeLabel(type)}</span>
                  <span className="discovery-nav-count">{entityCounts[type] || 0}</span>
                </button>
              ))}
            </React.Fragment>
          ))}

          {/* Footer stats */}
          <div className="discovery-nav-footer">
            {getString('discovery-entity-total', { count: totalEntityCount })}
          </div>
        </nav>

        {/* ── Content Area ── */}
        <div className="discovery-detail-content">
          {/* Header */}
          <div className="discovery-header">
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

          {/* Content */}
          <div className="discovery-content-area">
            {/* Overview */}
            {activeTab === 'overview' && (
              <>
                <div className="discovery-section-block">
                  <div className="discovery-section-heading">
                    {getString('discovery-entity-graph') || 'Entity Graph'}
                  </div>
                  <DomainMap domainId={domainId} />
                </div>

                {/* Scheduled Mining Config */}
                {(() => {
                  const cfg = parseDomainConfig(domain.config);
                  const isMining = domain.status === 'mining';
                  return (
                    <div className="discovery-section-block">
                      <div className="discovery-section-heading">
                        {getString('discovery-cron-config-title') || 'Scheduled Mining'}
                      </div>
                      <div className="discovery-wizard-config" style={configSaving ? { opacity: 0.6, pointerEvents: 'none' as const } : undefined}>
                        {/* Mining Mode */}
                        <div className="discovery-wizard-config-row">
                          <div className="discovery-wizard-config-label">
                            {getString('discovery-mining-mode-label') || 'Mining Mode'}
                          </div>
                          <div className="discovery-wizard-config-options">
                            {(['quick-scan', 'deep-mining'] as MiningMode[]).map(mode => (
                              <button
                                key={mode}
                                className={`discovery-wizard-config-btn${cfg.miningMode === mode ? ' active' : ''}`}
                                onClick={() => handleConfigChange('miningMode', mode)}
                              >
                                {getString(mode === 'quick-scan' ? 'discovery-mining-mode-quick' : 'discovery-mining-mode-deep') || mode}
                              </button>
                            ))}
                          </div>
                        </div>
                        {cfg.miningMode === 'quick-scan' && (
                          <div className="discovery-wizard-config-hint">
                            {getString('discovery-mining-mode-quick-hint')}
                          </div>
                        )}
                        {cfg.miningMode === 'deep-mining' && (
                          <div className="discovery-wizard-config-hint">
                            {getString('discovery-mining-mode-deep-hint')}
                          </div>
                        )}

                        {/* Follow Frequency */}
                        <div className="discovery-wizard-config-row">
                          <div className="discovery-wizard-config-label">
                            {getString('discovery-follow-frequency-label') || 'Follow-up'}
                          </div>
                          <div className="discovery-wizard-config-options">
                            {(['manual', 'daily', '7days', 'monthly', '3months'] as FollowFrequency[]).map(freq => (
                              <button
                                key={freq}
                                className={`discovery-wizard-config-btn${cfg.followFrequency === freq ? ' active' : ''}`}
                                onClick={() => handleConfigChange('followFrequency', freq)}
                              >
                                {getString(`discovery-follow-${freq}`) || freq}
                              </button>
                            ))}
                          </div>
                        </div>
                        {cfg.followFrequency === 'manual' && (
                          <div className="discovery-wizard-config-hint">
                            {getString('discovery-follow-manual-hint')}
                          </div>
                        )}
                      </div>
                      {/* Manual mine button */}
                      {cfg.followFrequency === 'manual' && !isMining && (
                        <button
                          className="leadero-btn-primary leadero-btn"
                          style={{ marginTop: 8 }}
                          onClick={() => {
                            discRequest('discovery.startMining', { domainId, miningMode: cfg.miningMode })
                              .catch((e: any) => setConfigError(e?.message || String(e)));
                          }}
                        >
                          {getString('discovery-manual-mine-btn') || 'Mine Now'}
                        </button>
                      )}
                      {configError && (
                        <div className="discovery-error-banner" style={{ marginTop: 6 }}>
                          <span>{configError}</span>
                          <button onClick={() => setConfigError(null)} className="discovery-error-banner-close">x</button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="discovery-section-block">
                  <div className="discovery-section-heading">
                    {getString('discovery-recent-activity') || 'Recent Activity'}
                  </div>
                  <ActivityFeed domainId={domainId} maxItems={15} />
                </div>
              </>
            )}

            {/* Entity dimension */}
            {activeTab !== 'overview' && !selectedEntityId && (
              <div>
                {/* Toolbar */}
                <div className="discovery-entity-toolbar">
                  <div className="discovery-entity-count">
                    {totalEntities} {getString('discovery-entities') || 'entities'}
                  </div>
                  <button onClick={() => setShowAddForm(true)} className="leadero-btn">
                    + {getString('discovery-add-entity') || 'Add'}
                  </button>
                </div>

                {/* Entity list */}
                {entityError ? (
                  <div className="discovery-error-state">
                    <div className="discovery-error-text">{entityError}</div>
                    <button onClick={fetchEntities} className="leadero-btn">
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
                        onViewDetail={(ent) => setSelectedEntityId(ent.id)}
                      />
                    ))}

                    {totalPages > 1 && (
                      <div className="leadero-pagination">
                        <button
                          disabled={page <= 1}
                          onClick={() => setPage(p => p - 1)}
                          className="leadero-btn"
                        >
                          ←
                        </button>
                        <span className="leadero-pagination-info">
                          {page} / {totalPages}
                        </span>
                        <button
                          disabled={page >= totalPages}
                          onClick={() => setPage(p => p + 1)}
                          className="leadero-btn"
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
        </div>
      </div>

      {/* Entity Detail View */}
      {selectedEntityId && (
        <div className="discovery-detail-content" style={{ flex: 1, overflow: 'auto' }}>
          <EntityDetailView
            entityId={selectedEntityId}
            domainId={domainId}
            onBack={() => setSelectedEntityId(null)}
          />
        </div>
      )}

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