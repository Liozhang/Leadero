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
import { MicroscopeIcon } from '../../utils/icons';
import type { ResearchDomain } from '../../../types/discovery';
import Button from '../ui/Button';

function formatTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return d.toLocaleDateString();
}

interface Props {
  domains: ResearchDomain[];
  loading: boolean;
  onCreateClick: () => void;
  onSelectDomain: (id: string) => void;
  onRefresh: () => void;
  onDeleteDomain?: (id: string) => void;
}

export const DomainList: React.FC<Props> = ({ domains, loading, onCreateClick, onSelectDomain, onRefresh, onDeleteDomain }) => {
  return (
    <div className="discovery-dashboard" data-window="">
      <div className="discovery-header">
        <div className="discovery-header-title">
          {getString('discovery-title') || 'Domain Discovery'}
        </div>
        <div className="discovery-header-actions">
          <Button
            variant="outline"
            size="md"
            onClick={onRefresh}
            title={getString('discovery-refresh') || 'Refresh'}
          >
            ↻
          </Button>
          <Button
            variant="solid"
            size="md"
            onClick={onCreateClick}
          >
            + {getString('discovery-create-btn') || 'New Domain'}
          </Button>
        </div>
      </div>

      <div className="discovery-content-area">
        {loading ? (
          <div className="leadero-empty">
            <div className="leadero-spinner" />
            <div className="leadero-empty-title">
              {getString('discovery-loading') || 'Loading...'}
            </div>
          </div>
        ) : domains.length === 0 ? (
          <div className="leadero-empty">
            <MicroscopeIcon size={32} className="leadero-empty-icon" />
            <div className="leadero-empty-title">
              {getString('discovery-empty-title') || 'No research domains yet'}
            </div>
            <div className="leadero-empty-desc">
              {getString('discovery-empty-desc') || 'Define a research domain and let AI discover key researchers, papers, technologies, and more across multiple dimensions.'}
            </div>
            <Button
              variant="solid"
              size="md"
              onClick={onCreateClick}
            >
              {getString('discovery-create-first') || 'Create Your First Domain'}
            </Button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2-5)' }}>
            {domains.map((d) => (
              <div
                key={d.id}
                className="discovery-domain-card"
                role="button"
                tabIndex={0}
                onClick={() => onSelectDomain(d.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectDomain(d.id); } }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-1, 4px)' }}>
                  <span className="discovery-domain-name">{d.name || '(unnamed)'}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1-5)' }}>
                    <StatusBadge status={d.status} />
                    {onDeleteDomain && (
                      <button
                        className="discovery-card-delete-btn"
                        title={getString('discovery-delete-domain') || 'Delete'}
                        onClick={(e) => {
                          e.stopPropagation();
                          const confirmed = window.confirm(
                            (getString('discovery-delete-domain-confirm') || 'Delete this domain? This cannot be undone.')
                          );
                          if (!confirmed) return;
                          onDeleteDomain(d.id);
                        }}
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
                  {getString('discovery-updated') || 'Updated'}: {formatTime(d.updated_at)}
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
