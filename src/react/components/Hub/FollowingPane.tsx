/**
 * FollowingPane — 关注功能区。
 *
 * 上半部分：Domain 关注管理（列表 + 启用/暂停关注）
 * 下半部分：Item 追踪（复用 TrackingDashboard）
 *
 * @module react/components/Hub/FollowingPane
 */

import React, { useCallback, useEffect, useState } from 'react';
import { getString } from '../../utils/locale';
import { hubRequest } from '../../utils/hubBridge';
import { TrackingDashboard } from '../Tracking/TrackingDashboard';
import type { ResearchDomain, DomainConfig } from '../../../types/discovery';

// ── Helpers ─────────────────────────────────────────────────────

function parseConfig(raw: string): DomainConfig {
  try { return JSON.parse(raw); } catch { return { cronEnabled: false, cronSchedule: '' }; }
}

function formatTime(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ── Domain Following Section ─────────────────────────────────────

function DomainFollowingSection(): React.ReactElement {
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const fetchDomains = useCallback(async () => {
    setLoading(true);
    try {
      const list = await hubRequest<ResearchDomain[]>('discovery.listDomains', undefined, 8000);
      setDomains(Array.isArray(list) ? list : []);
    } catch {
      setDomains([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchDomains(); }, [fetchDomains]);

  const toggleFollowing = useCallback(async (domain: ResearchDomain) => {
    const cfg = parseConfig(domain.config);
    setTogglingId(domain.id);
    try {
      if (cfg.cronEnabled) {
        await hubRequest('discovery.disableTracking', { domainId: domain.id });
      } else {
        const cronExpr = domain.id ? `0 0 * * ${domain.id.length % 7}` : '0 0 * * 0';
        await hubRequest('discovery.enableTracking', { domainId: domain.id, cronExpr });
      }
      await fetchDomains();
    } catch {
      // 静默失败，fetchDomains 会刷新状态
    } finally {
      setTogglingId(null);
    }
  }, [fetchDomains]);

  return (
    <section className="hub-following-domain-section">
      <div className="hub-following-section-header">
        <h3>{getString('hub-following-domains')}</h3>
        <button className="sb-refresh" aria-label={getString('btn-refresh')} title={getString('btn-refresh')} onClick={fetchDomains}>↻</button>
      </div>
      <div className="hub-following-domain-content">
        {loading ? (
          <div className="leadero-spinner" />
        ) : domains.length === 0 ? (
          <div className="hub-following-empty">
            <p className="hub-following-empty-text">{getString('hub-following-empty')}</p>
            <p className="hub-following-empty-desc">{getString('hub-following-empty-desc')}</p>
          </div>
        ) : (
          <div className="hub-following-domain-list">
            {domains.map(d => {
              const cfg = parseConfig(d.config);
              const isFollowing = cfg.cronEnabled;
              return (
                <div key={d.id} className="hub-following-card">
                  <div className="hub-following-card-header">
                    <span className="hub-following-card-name">{d.name || getString('common-untitled')}</span>
                    <span className={`hub-following-status hub-following-status-${isFollowing ? 'active' : 'inactive'}`}>
                      {isFollowing ? getString('hub-following-status-active') : getString('hub-following-status-inactive')}
                    </span>
                  </div>
                  <div className="hub-following-card-meta">
                    {cfg.followFrequency && (
                      <span>{getString('hub-following-frequency-' + cfg.followFrequency)}</span>
                    )}
                    {d.last_mining_at && (
                      <span>{getString('hub-following-last-mined')}: {formatTime(d.last_mining_at)}</span>
                    )}
                    {d.entityCount != null && (
                      <span>{d.entityCount} {getString('hub-following-entities')}</span>
                    )}
                  </div>
                  <div className="hub-following-card-actions">
                    <button
                      type="button"
                      className="hub-flow-btn"
                      disabled={togglingId === d.id}
                      onClick={() => toggleFollowing(d)}
                    >
                      {togglingId === d.id
                        ? '…'
                        : isFollowing
                          ? getString('hub-following-toggle-off')
                          : getString('hub-following-toggle-on')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Main FollowingPane ──────────────────────────────────────────

export function FollowingPane(): React.ReactElement {
  return (
    <div className="hub-following-pane">
      <DomainFollowingSection />
      <div className="hub-following-divider" />
      <div className="hub-following-tracking-section">
        <TrackingDashboard />
      </div>
    </div>
  );
}
