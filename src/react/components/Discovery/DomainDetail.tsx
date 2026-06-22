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
 * Data loading + bridge subscriptions live in useDomainData; entity CRUD and
 * mining control live in useEntityActions. This file owns layout + JSX.
 *
 * @module react/components/Discovery/DomainDetail
 */

import React, { useState, useMemo } from 'react';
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
import EmptyState from '../ui/EmptyState';
import { ContextMenu } from '../ui/ContextMenu';
import type { ContextMenuItem } from '../ui/ContextMenu';
import { getStatusLabel, getEntityTypeLabel, NAV_GROUPS, getEntityColor } from './constants';
import type { DomainEntity, EntityType } from '../../../types/discovery';
import { TaskOverviewView } from './TaskOverviewView';
import { useDomainData, PAGE_SIZE } from './useDomainData';
import { useEntityActions } from './useEntityActions';

interface Props {
  domainId: string;
  onBack: () => void;
  onDeleteDomain?: (domainId: string) => void;
  miningWarning?: string | null;
}

export const DomainDetail: React.FC<Props> = ({ domainId, onBack, onDeleteDomain, miningWarning }) => {
  const [activeTab, setActiveTab] = useState<EntityType | 'overview'>('overview');
  const [page, setPage] = useState(1);
  const [showAddForm, setShowAddForm] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [editEntity, setEditEntity] = useState<DomainEntity | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<number | null>(null);
  const [domainError, setDomainError] = useState<string | null>(null);
  const [miningConfigOpen, setMiningConfigOpen] = useState(false);

  const {
    domain,
    entities,
    entityCounts,
    loading,
    totalEntities,
    entityError,
    activeTaskSession,
    setActiveTaskSession,
    fetchDomain,
    fetchEntities,
    totalEntityCount,
    miningError,
    setMiningError,
  } = useDomainData(domainId, activeTab, page);

  const {
    cancellingMining,
    pendingDeleteDomain,
    handleSaveEntity,
    handleDeleteEntityClick,
    handleDeleteDomainClick,
    handleCancelMining,
  } = useEntityActions(
    domainId,
    editEntity,
    fetchEntities,
    fetchDomain,
    setEditEntity,
    setShowAddForm,
    setHeaderMenuOpen,
    setDomainError,
    onDeleteDomain,
  );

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
          {miningError && (
            <div className="discovery-error-banner">
              <span>{miningError}</span>
              <button onClick={() => setMiningError(null)} className="discovery-error-banner-close" title={getString('discovery-error-close')}>x</button>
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
                  <EmptyState icon={<div className="leadero-spinner" />} title={getString('discovery-loading')} />
                ) : entities.length === 0 ? (
                  <EmptyState desc={getString('discovery-no-entities')} />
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
        <div className="discovery-detail-content discovery-entity-detail-overlay">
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
