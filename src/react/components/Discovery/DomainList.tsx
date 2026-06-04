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
import { STATUS_LABELS, STATUS_CLASSES, STATUS_COLORS } from './constants';
import type { ResearchDomain } from '../../../types/discovery';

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
}

export const DomainList: React.FC<Props> = ({ domains, loading, onCreateClick, onSelectDomain, onRefresh }) => {
  return (
    <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
      <div className="leadero-header">
        <div className="leadero-header-title">
          {getString('discovery-title') || 'Domain Discovery'}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            className="leadero-btn-icon"
            onClick={onRefresh}
            title={getString('discovery-refresh') || 'Refresh'}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--fill-secondary)', fontSize: 16 }}
          >
            ↻
          </button>
          <button
            className="leadero-btn-primary"
            onClick={onCreateClick}
            style={{
              padding: '6px 16px',
              borderRadius: 6,
              border: 'none',
              background: 'var(--accent-primary)',
              color: '#fff',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            + {getString('discovery-create-btn') || 'New Domain'}
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--fill-secondary)', fontSize: 14 }}>
            {getString('discovery-loading') || 'Loading...'}
          </div>
        ) : domains.length === 0 ? (
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 60,
            textAlign: 'center',
          }}>
            <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.3 }}>🔬</div>
            <div style={{ fontSize: 16, marginBottom: 8, color: 'var(--fill-primary)', fontWeight: 500 }}>
              {getString('discovery-empty-title') || 'No research domains yet'}
            </div>
            <div style={{ fontSize: 13, color: 'var(--fill-secondary)', marginBottom: 24, maxWidth: 320 }}>
              {getString('discovery-empty-desc') || 'Define a research domain and let AI discover key researchers, papers, technologies, and more across multiple dimensions.'}
            </div>
            <button
              className="leadero-btn-primary"
              onClick={onCreateClick}
              style={{
                padding: '8px 24px',
                borderRadius: 6,
                border: 'none',
                background: 'var(--accent-primary)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              {getString('discovery-create-first') || 'Create Your First Domain'}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {domains.map((d) => (
              <div
                key={d.id}
                className="leadero-discovery-domain-card"
                onClick={() => onSelectDomain(d.id)}
                style={{
                  padding: '12px 16px',
                  borderRadius: 8,
                  border: '1px solid var(--border-primary)',
                  cursor: 'pointer',
                  background: 'var(--fill-primary)',
                  transition: 'box-shadow 0.15s',
                }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 8px rgba(0,0,0,0.08)'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.boxShadow = 'none'; }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fill-primary)' }}>{d.name}</span>
                  <span
                    className={STATUS_CLASSES[d.status] || ''}
                    style={{
                      fontSize: 11,
                      padding: '2px 8px',
                      borderRadius: 10,
                      background: STATUS_COLORS[d.status]?.bg,
                      color: STATUS_COLORS[d.status]?.text,
                    }}
                  >
                    {STATUS_LABELS[d.status] || d.status}
                  </span>
                </div>
                {d.scope && (
                  <div style={{ fontSize: 12, color: 'var(--fill-secondary)', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {d.scope}
                  </div>
                )}
                <div style={{ fontSize: 11, color: 'var(--fill-tertiary)' }}>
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