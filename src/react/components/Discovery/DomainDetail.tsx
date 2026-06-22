/**
 * DomainDetail — Detail view for a single research domain.
 *
 * Uses a grouped sidebar navigation (modeled after Brain's brain-nav pattern)
 * with 3 entity groups (Academic, Industry, Resources) plus an Overview item.
 * Overview shows entity relationship graph and recent activity timeline.
 *
 * When an active research task is running in this domain, Overview switches to
 * show task execution progress (phases, sub-tasks). When completed, it shows
 * the research report with bibliography.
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
import { MiningConfigModal } from './MiningConfigModal';
import { DomainMap } from './DomainMap';
import { ActivityFeed } from './ActivityFeed';
import { StatusBadge } from '../ui/StatusBadge';
import Button from '../ui/Button';
import { ContextMenu } from '../ui/ContextMenu';
import type { ContextMenuItem } from '../ui/ContextMenu';
import { getStatusLabel, getEntityTypeLabel, NAV_GROUPS, getEntityColor } from './constants';
import type { ResearchDomain, DomainEntity, EntityType } from '../../../types/discovery';
import { TaskOverviewView } from './TaskOverviewView';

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
  const [selectedEntityId, setSelectedEntityId] = useState<number | null>(null);
  const [entityError, setEntityError] = useState<string | null>(null);
  const [domainError, setDomainError] = useState<string | null>(null);
  const [cancellingMining, setCancellingMining] = useState(false);
  const [miningConfigOpen, setMiningConfigOpen] = useState(false);
  const [activeTaskSession, setActiveTaskSession] = useState<any>(null);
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
      setEntityError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-entities-load-error')));
    }
    setLoading(false);
  }, [domainId, activeTab, page]);

  useEffect(() => { fetchDomain(); }, [fetchDomain]);
  useEffect(() => { fetchEntities(); }, [fetchEntities]);

  // Clear activeTaskSession when switching domains
  useEffect(() => { setActiveTaskSession(null); }, [domainId]);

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

  // Listen for task progress — auto-set activeTaskSession when a task starts
  useEffect(() => {
    const b = bridge();
    if (!b) return;
    const unsub = b.on('discovery.taskProgress', (payload: any) => {
      if (payload?.domainId === domainId && payload?.sessionId) {
        setActiveTaskSession(prev => {
          if (prev?.sessionId === payload.sessionId) return prev;
          return { sessionId: payload.sessionId, domainId };
        });
        // Clear on completion or error
        if (payload.stage === 'done' || payload.stage === 'error') {
          // Don't clear immediately — let user see the completed report
        }
      }
    });
    return () => { unsub(); };
  }, [domainId]);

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
    try {
      await discRequest('discovery.deleteEntity', { entityId: entity.id });
      fetchEntities();
      fetchDomain();
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e);
      setDomainError(msg);
    }
  }, [fetchEntities, fetchDomain]);

  const [pendingDeleteEntityId, setPendingDeleteEntityId] = useState<number | null>(null);
  const handleDeleteEntityClick = useCallback((entity: DomainEntity) => {
    if (pendingDeleteEntityId === entity.id) {
      setPendingDeleteEntityId(null);
      handleDeleteEntity(entity);
    } else {
      setPendingDeleteEntityId(entity.id);
      setTimeout(() => setPendingDeleteEntityId(null), 3000);
    }
  }, [pendingDeleteEntityId, handleDeleteEntity]);

  const [pendingDeleteDomain, setPendingDeleteDomain] = useState(false);
  const handleDeleteDomainClick = useCallback(() => {
    setHeaderMenuOpen(false);
    if (pendingDeleteDomain) {
      setPendingDeleteDomain(false);
      onDeleteDomain?.(domainId);
    } else {
      setPendingDeleteDomain(true);
      setTimeout(() => setPendingDeleteDomain(false), 3000);
    }
  }, [pendingDeleteDomain, onDeleteDomain, domainId]);

  const handleCancelMining = useCallback(async () => {
    if (cancellingMining) return;
    setCancellingMining(true);
    setDomainError(null);
    try {
      await discRequest('discovery.cancelMining', { domainId });
      await fetchDomain();
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e);
      setDomainError(msg);
    } finally {
      setCancellingMining(false);
    }
  }, [cancellingMining, domainId, fetchDomain]);

  const totalPages = Math.ceil(totalEntities / PAGE_SIZE);

  // Hooks must be called before any conditional return (Rules of Hooks).
  // Guard internals with domain null-check.
  const headerMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!domain) return [];
    const items: ContextMenuItem[] = [];
    if (domain.status === 'active') {
      items.push({
        label: getString('discovery-pause'),
        onClick: () => { discRequest('discovery.pauseDomain', { id: domainId }); fetchDomain(); },
      });
    }
    if (domain.status === 'paused') {
      items.push({
        label: getString('discovery-resume'),
        onClick: () => { discRequest('discovery.resumeDomain', { id: domainId }); fetchDomain(); },
      });
    }
    items.push({
      label: pendingDeleteDomain ? getString('discovery-delete-domain-confirm-again') : getString('discovery-delete-domain'),
      onClick: handleDeleteDomainClick,
      danger: true,
    });
    return items;
  }, [domain, domainId, fetchDomain, handleDeleteDomainClick, pendingDeleteDomain]);

  const totalEntityCount = useMemo(
    () => Object.values(entityCounts).reduce((a, b) => a + b, 0),
    [entityCounts],
  );

  if (!domain) {
    return (
      <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
        <div className="discovery-header">
          <button onClick={onBack} className="discovery-back-btn">←</button>
          <div className="discovery-header-title">{getString('discovery-loading')}</div>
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
            <div className="discovery-header-title">
              <div className="discovery-domain-name">{domain.name}</div>
            </div>
            <StatusBadge status={domain.status} label={getStatusLabel(domain.status)} />
            <Button
              size="md"
              variant="solid"
              className="discovery-header-research-btn"
              onClick={() => {
                discRequest('discovery.startDeepResearch', {
                  domainId,
                  domainName: domain.name,
                  topicName: domain.name,
                  question: `Comprehensive research on: ${domain.name}`,
                });
              }}
            >
              {getString('discovery-start-research')}
            </Button>
            {domain.status === 'mining' && (
              <Button
                size="md"
                variant="outline"
                className="discovery-header-cancel-mining-btn"
                loading={cancellingMining}
                disabled={cancellingMining}
                onClick={handleCancelMining}
              >
                {getString('discovery-cancel-mining')}
              </Button>
            )}
            {onDeleteDomain && (
              <div className="discovery-header-actions">
                <button
                  onClick={() => setHeaderMenuOpen(!headerMenuOpen)}
                  className="discovery-back-btn"
                  title={getString('discovery-domain-menu')}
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
              {getString('discovery-mining-start-failed')}: {miningWarning}
            </div>
          )}
          {domainError && (
            <div className="discovery-error-banner">
              <span>{domainError}</span>
              <button onClick={() => setDomainError(null)} className="discovery-error-banner-close" title={getString('discovery-error-close')}>x</button>
            </div>
          )}

          {/* Content */}
          <div className="discovery-content-area">
            {/* Overview */}
            {activeTab === 'overview' && (
              activeTaskSession ? (
                <TaskOverviewView
                  domainId={domainId}
                  sessionId={activeTaskSession.sessionId}
                  onCancel={() => setActiveTaskSession(null)}
                  // Mining sessions use the 4-phase research-project pipeline
                  // (sessionId starts with 'research-project-'); deep-research
                  // sessions use the 5-phase research-task pipeline.
                  isMining={typeof activeTaskSession.sessionId === 'string'
                    && activeTaskSession.sessionId.startsWith('research-project-')}
                />
              ) : (
                <>
                  <div className="discovery-section-block">
                    <div className="discovery-section-heading">
                      {getString('discovery-entity-graph')}
                    </div>
                    <DomainMap domainId={domainId} />
                  </div>

                  <div className="discovery-section-block">
                    <div className="discovery-section-heading">
                      {getString('discovery-recent-activity')}
                    </div>
                    <ActivityFeed domainId={domainId} maxItems={15} />
                  </div>
                </>
              )
            )}

            {/* Entity dimension */}
            {activeTab !== 'overview' && !selectedEntityId && (
              <div>
                {/* Toolbar */}
                <div className="discovery-entity-toolbar">
                  <div className="discovery-entity-count">
                    {totalEntities} {getString('discovery-entities')}
                  </div>
                  <div className="discovery-entity-toolbar-actions">
                    <Button
                      size="md"
                      onClick={() => setMiningConfigOpen(true)}
                      variant="outline"
                    >
                      {getString('discovery-mining-config')}
                    </Button>
                    <Button size="md" onClick={() => setShowAddForm(true)} variant="outline">
                      + {getString('discovery-add-entity')}
                    </Button>
                  </div>
                </div>

                {/* Entity list */}
                {entityError ? (
                  <div className="discovery-error-state">
                    <div className="discovery-error-text">{entityError}</div>
                    <Button size="md" onClick={fetchEntities} variant="outline">
                      {getString('discovery-refresh')}
                    </Button>
                  </div>
                ) : loading ? (
                  <div className="leadero-empty">
                    {getString('discovery-loading')}
                  </div>
                ) : entities.length === 0 ? (
                  <div className="leadero-empty">
                    {getString('discovery-no-entities')}
                  </div>
                ) : (
                  <>
                    {entities.map((e) => (
                      <EntityCard
                        key={e.id}
                        entity={e}
                        onEdit={setEditEntity}
                        onDelete={handleDeleteEntityClick}
                        onViewDetail={(ent) => setSelectedEntityId(ent.id)}
                      />
                    ))}

                    {totalPages > 1 && (
                      <div className="leadero-pagination">
                        <Button
                          size="md"
                          disabled={page <= 1}
                          onClick={() => setPage(p => p - 1)}
                          variant="outline"
                        >
                          ←
                        </Button>
                        <span className="leadero-pagination-info">
                          {page} / {totalPages}
                        </span>
                        <Button
                          size="md"
                          disabled={page >= totalPages}
                          onClick={() => setPage(p => p + 1)}
                          variant="outline"
                        >
                          →
                        </Button>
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
        <div className="discovery-detail-content discovery-detail-content-scroll">
          <EntityDetailView
            entityId={selectedEntityId}
            domainId={domainId}
            onBack={() => setSelectedEntityId(null)}
            domainConfig={domain?.config || '{}'}
            domainStatus={domain?.status || 'draft'}
            onConfigChanged={fetchDomain}
            onResearchStarted={(sessionId) => {
              setActiveTaskSession({ sessionId, domainId });
              setSelectedEntityId(null);
              setActiveTab('overview');
            }}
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

      {/* Mining Config Modal */}
      {miningConfigOpen && domain && (
        <MiningConfigModal
          domainId={domainId}
          domainConfig={domain.config}
          domainStatus={domain.status}
          onClose={() => setMiningConfigOpen(false)}
          onConfigChanged={fetchDomain}
        />
      )}
    </div>
  );
};

export default DomainDetail;