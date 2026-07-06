/**
 * DomainList — Displays the list of research domains.
 *
 * Shows domain name, status badge, entity summary, and last updated time.
 * Empty state guides users to create their first domain.
 *
 * @module react/components/Discovery/DomainList
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { StatusBadge } from '../ui/StatusBadge';
import { MicroscopeIcon, RefreshIcon, SettingsIcon } from '../../utils/icons';
import { formatTimeAgo } from '../../utils/formatTime';
import type { ResearchDomain } from '../../../types/discovery';
import Button from '../ui/Button';
import ConfirmButton from '../ui/ConfirmButton';
import EmptyState from '../ui/EmptyState';

interface Props {
  domains: ResearchDomain[];
  loading: boolean;
  onCreateClick: () => void;
  onSelectDomain: (id: string) => void;
  onRefresh: () => void;
  onDeleteDomain?: (id: string) => void;
  onOpenConfig?: (id: string) => void;
}

export const DomainList: React.FC<Props> = ({ domains, loading, onCreateClick, onSelectDomain, onRefresh, onDeleteDomain, onOpenConfig }) => {
  const handleConfigClick = (e: React.MouseEvent, domainId: string) => {
    e.stopPropagation();
    onOpenConfig?.(domainId);
  };

  return (
    <div className="discovery-dashboard" data-window="">
      <div className="discovery-header">
        <div className="discovery-header-title">
          {getString('discovery-title')}
        </div>
        <div className="discovery-header-actions">
          <Button
            variant="outline"
            size="md"
            onClick={onRefresh}
            title={getString('btn-refresh')}
          >
            <RefreshIcon />
          </Button>
          <Button
            variant="solid"
            size="md"
            onClick={onCreateClick}
          >
            + {getString('discovery-create-btn')}
          </Button>
        </div>
      </div>

      <div className="discovery-content-area">
        {loading ? (
          <EmptyState icon={<div className="leadero-spinner" />} title={getString('common-loading')} />
        ) : domains.length === 0 ? (
          <EmptyState
            icon={<MicroscopeIcon size={32} />}
            title={getString('discovery-empty-title')}
            desc={getString('discovery-empty-desc')}
          >
            <Button
              variant="solid"
              size="md"
              onClick={onCreateClick}
            >
              {getString('discovery-create-first')}
            </Button>
          </EmptyState>
        ) : (
          <div className="discovery-domain-list">
            {domains.map((d) => (
              <div
                key={d.id}
                className="discovery-domain-card"
                role="button"
                tabIndex={0}
                onClick={() => onSelectDomain(d.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectDomain(d.id); } }}
              >
                <div className="discovery-domain-card-header">
                  <span className="discovery-domain-name">{d.name || '(unnamed)'}</span>
                  <div className="discovery-domain-card-actions">
                    <StatusBadge status={d.status} />
                    {onOpenConfig && (
                      <button
                        className="discovery-card-config-btn"
                        title={getString('discovery-mining-config')}
                        aria-label={getString('discovery-mining-config')}
                        onClick={(e) => handleConfigClick(e, d.id)}
                      >
                        <SettingsIcon />
                      </button>
                    )}
                    {onDeleteDomain && (
                      <ConfirmButton
                        variant="ghost"
                        size="compact"
                        className="discovery-card-delete-btn"
                        title={getString('discovery-delete-domain')}
                        confirmMessage={getString('discovery-delete-domain-confirm', { name: d.name })}
                        confirmLabel={getString('btn-delete')}
                        cancelLabel={getString('btn-cancel')}
                        onConfirm={() => onDeleteDomain(d.id)}
                      >
                        {'×'}
                      </ConfirmButton>
                    )}
                  </div>
                </div>
                {d.scope && (
                  <div className="discovery-domain-scope">
                    {d.scope}
                  </div>
                )}
                <div className="discovery-domain-meta">
                  {getString('discovery-updated')}: {formatTimeAgo(d.updated_at)}
                </div>
                {(d.entityCount != null || d.relationCount != null || d.paperCount != null) && (
                  <div className="discovery-domain-stats">
                    <span className="discovery-domain-stat" title={getString('discovery-stats-papers')}>📄 {d.paperCount ?? 0}</span>
                    <span className="discovery-domain-stat" title={getString('discovery-stats-entities')}>👤 {d.entityCount ?? 0}</span>
                    <span className="discovery-domain-stat" title={getString('discovery-stats-relations')}>🔗 {d.relationCount ?? 0}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default DomainList;
