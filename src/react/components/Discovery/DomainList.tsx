/**
 * DomainList — Displays the list of research domains.
 *
 * Shows domain name, status badge, entity summary, and last updated time.
 * Empty state guides users to create their first domain.
 *
 * @module react/components/Discovery/DomainList
 */

import React, { useState } from 'react';
import { getString } from '../../utils/locale';
import { StatusBadge } from '../ui/StatusBadge';
import { MicroscopeIcon } from '../../utils/icons';
import { formatTimeAgo } from '../../utils/formatTime';
import type { ResearchDomain } from '../../../types/discovery';
import Button from '../ui/Button';

interface Props {
  domains: ResearchDomain[];
  loading: boolean;
  onCreateClick: () => void;
  onSelectDomain: (id: string) => void;
  onRefresh: () => void;
  onDeleteDomain?: (id: string) => void;
}

export const DomainList: React.FC<Props> = ({ domains, loading, onCreateClick, onSelectDomain, onRefresh, onDeleteDomain }) => {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const handleDeleteClick = (e: React.MouseEvent, domainId: string) => {
    e.stopPropagation();
    if (pendingDeleteId === domainId) {
      setPendingDeleteId(null);
      onDeleteDomain?.(domainId);
    } else {
      setPendingDeleteId(domainId);
      setTimeout(() => setPendingDeleteId(null), 3000);
    }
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
            title={getString('discovery-refresh')}
          >
            ↻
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
          <div className="leadero-empty">
            <div className="leadero-spinner" />
            <div className="leadero-empty-title">
              {getString('discovery-loading')}
            </div>
          </div>
        ) : domains.length === 0 ? (
          <div className="leadero-empty">
            <MicroscopeIcon size={32} className="leadero-empty-icon" />
            <div className="leadero-empty-title">
              {getString('discovery-empty-title')}
            </div>
            <div className="leadero-empty-desc">
              {getString('discovery-empty-desc')}
            </div>
            <Button
              variant="solid"
              size="md"
              onClick={onCreateClick}
            >
              {getString('discovery-create-first')}
            </Button>
          </div>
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
                    {onDeleteDomain && (
                      <button
                        className={`discovery-card-delete-btn${pendingDeleteId === d.id ? ' confirming' : ''}`}
                        title={pendingDeleteId === d.id ? getString('discovery-delete-domain-confirm-again') : getString('discovery-delete-domain')}
                        onClick={(e) => handleDeleteClick(e, d.id)}
                      >
                        ×
                      </button>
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
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default DomainList;
