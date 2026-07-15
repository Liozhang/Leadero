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
import { formatCount } from '../../utils/format';
import { toErrorMessage } from '../../utils/error';
import { hubRequest } from '../../utils/hubBridge';
import { TrackingDashboard } from '../Tracking/TrackingDashboard';
import ErrorBanner from '../ui/ErrorBanner';
import Button from '../ui/Button';
import { freqToCronOrDefault } from '../../../core/discovery/frequencyConfig';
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

function DomainFollowingSection({ isActive = true }: { isActive?: boolean }): React.ReactElement {
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const fetchDomains = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await hubRequest<ResearchDomain[]>('discovery.listDomains', undefined, 6000);
      setDomains(Array.isArray(list) ? list : []);
    } catch (e: any) {
      // 加载失败：保留 error 供 UI 反馈，而非静默伪装成"暂无关注"
      setDomains([]);
      setError(toErrorMessage(e) || getString('hub-following-load-error'));
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchDomains(); }, [fetchDomains]);

  // Hub keep-alive：切回关注功能区时刷新领域列表
  useEffect(() => { if (isActive) fetchDomains(); }, [isActive]);

  const toggleFollowing = useCallback(async (domain: ResearchDomain) => {
    const cfg = parseConfig(domain.config);
    setTogglingId(domain.id);
    setError(null);
    try {
      if (cfg.cronEnabled) {
        await hubRequest('discovery.disableTracking', { domainId: domain.id });
      } else {
        // 用 followFrequency 映射 cron（manual/缺失回退 daily），不再用 id 长度取模
        const cronExpr = freqToCronOrDefault(cfg.followFrequency);
        const job = await hubRequest('discovery.enableTracking', { domainId: domain.id, cronExpr });
        // enableTracking 内部失败时返回 null 且不抛异常，必须显式检测才能给用户反馈
        if (!job) {
          setError(getString('hub-following-toggle-error'));
          return;
        }
      }
      await fetchDomains();
    } catch (e: any) {
      setError(toErrorMessage(e) || getString('hub-following-toggle-error'));
    } finally {
      setTogglingId(null);
    }
  }, [fetchDomains]);

  return (
    <section className="hub-following-domain-section">
      <div className="hub-following-section-header">
        <h3>{getString('hub-following-domains')}</h3>
        <Button variant="ghost" size="compact" aria-label={getString('btn-refresh')} title={getString('btn-refresh')} onClick={fetchDomains}>↻</Button>
      </div>
      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}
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
                      <span>{getString('discovery-follow-' + cfg.followFrequency)}</span>
                    )}
                    {d.last_mining_at && (
                      <span>{getString('hub-following-last-mined')}: {formatTime(d.last_mining_at)}</span>
                    )}
                    {d.entityCount != null && (
                      <span>{formatCount(d.entityCount)} {getString('hub-following-entities')}</span>
                    )}
                  </div>
                  <div className="hub-following-card-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      disabled={togglingId === d.id}
                      aria-busy={togglingId === d.id}
                      onClick={() => toggleFollowing(d)}
                    >
                      {togglingId === d.id
                        ? <span className="leadero-spinner leadero-spinner-sm" />
                        : isFollowing
                          ? getString('hub-following-toggle-off')
                          : getString('hub-following-toggle-on')}
                    </Button>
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

export function FollowingPane({ isActive = true }: { isActive?: boolean }): React.ReactElement {
  return (
    <div className="hub-following-pane">
      <DomainFollowingSection isActive={isActive} />
      <div className="hub-following-divider">
        <span className="hub-following-divider-text">{getString('hub-following-section-relation')}</span>
      </div>
      <div className="hub-following-tracking-section">
        <TrackingDashboard isActive={isActive} />
      </div>
    </div>
  );
}
