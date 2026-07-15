/**
 * FollowingPane — 关注功能区（Phase 5 重写：sub-tab + 左栏右详情）。
 *
 * 顶部 sub-tab（Domain/Item）切换两个关注对象：
 *   - Domain tab：全宽 domain 关注卡片网格（toggle 关注 + 点击跳图谱）
 *   - Item tab：TrackingDashboard（自有列表 + diff 详情，复用整组件）
 *
 * keep-alive：两个 tab 各 lazy mount + display 切换，保留各自状态。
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
import { Badge } from '../ui/Badge';
import { TabBar, type TabConfig } from '../ui/Tab';
import { useToast } from '../ui/Toast';
import { freqToCronOrDefault } from '../../../core/discovery/frequencyConfig';
import type { ResearchDomain, DomainConfig } from '../../../types/discovery';

// ── Helpers ─────────────────────────────────────────────

function parseConfig(raw: string): DomainConfig {
  try { return JSON.parse(raw); } catch { return { cronEnabled: false, cronSchedule: '' }; }
}

function formatTime(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type FollowingTab = 'domain' | 'item';

// ── Domain Following Section ─────────────────────────────

function DomainFollowingSection({ isActive }: { isActive: boolean }): React.ReactElement {
  const toast = useToast();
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
      setDomains([]);
      setError(toErrorMessage(e) || getString('hub-following-load-error'));
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchDomains(); }, [fetchDomains]);
  useEffect(() => { if (isActive) fetchDomains(); }, [isActive]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleFollowing = useCallback(async (domain: ResearchDomain) => {
    const cfg = parseConfig(domain.config);
    setTogglingId(domain.id);
    setError(null);
    try {
      if (cfg.cronEnabled) {
        await hubRequest('discovery.disableTracking', { domainId: domain.id });
        toast.success(getString('hub-following-toggle-off-done'));
      } else {
        const cronExpr = freqToCronOrDefault(cfg.followFrequency);
        const job = await hubRequest('discovery.enableTracking', { domainId: domain.id, cronExpr });
        if (!job) {
          setError(getString('hub-following-toggle-error'));
          return;
        }
        toast.success(getString('hub-following-toggle-on-done'));
      }
      await fetchDomains();
    } catch (e: any) {
      setError(toErrorMessage(e) || getString('hub-following-toggle-error'));
    } finally {
      setTogglingId(null);
    }
  }, [fetchDomains, toast]);

  return (
    <div className="hub-following-domain-content">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {loading ? (
        <div className="leadero-spinner" style={{ margin: 'var(--space-4) auto' }} />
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
                  <Badge tone={isFollowing ? 'success' : 'neutral'}>
                    {isFollowing ? getString('hub-following-status-active') : getString('hub-following-status-inactive')}
                  </Badge>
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
                    variant={isFollowing ? 'outline' : 'solid'}
                    size="md"
                    disabled={togglingId === d.id}
                    loading={togglingId === d.id}
                    loadingText={getString('common-loading')}
                    onClick={() => toggleFollowing(d)}
                  >
                    {isFollowing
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
  );
}

// ── Main FollowingPane ──────────────────────────────────

const FOLLOWING_TABS: TabConfig[] = [
  { id: 'domain', label: getString('hub-following-domains') },
  { id: 'item', label: getString('hub-following-tracking') },
];

export function FollowingPane({ isActive = true }: { isActive?: boolean }): React.ReactElement {
  const [activeTab, setActiveTab] = useState<FollowingTab>('domain');

  // keep-alive：子 tab lazy mount + display 切换，保留 TrackingDashboard 状态
  const [mounted, setMounted] = useState<Set<FollowingTab>>(() => new Set([activeTab]));
  useEffect(() => {
    setMounted(prev => (prev.has(activeTab) ? prev : new Set(prev).add(activeTab)));
  }, [activeTab]);

  return (
    <div className="hub-following-pane">
      <TabBar
        variant="underline"
        activeId={activeTab}
        tabs={FOLLOWING_TABS}
        onChange={id => setActiveTab(id as FollowingTab)}
        className="hub-following-tabs"
      />
      {mounted.has('domain') && (
        <div className={`hub-following-domain-section${activeTab === 'domain' ? '' : ' hidden'}`}>
          <DomainFollowingSection isActive={isActive && activeTab === 'domain'} />
        </div>
      )}
      {mounted.has('item') && (
        <div className={`hub-following-tracking-section${activeTab === 'item' ? '' : ' hidden'}`}>
          <TrackingDashboard isActive={isActive && activeTab === 'item'} />
        </div>
      )}
    </div>
  );
}
