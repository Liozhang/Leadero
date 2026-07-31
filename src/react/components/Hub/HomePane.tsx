/**
 * HomePane — Hub 落地仪表盘。
 *
 * 接 hub.getHomeStats RPC 返回的真实聚合数据。所有显示的数字都有
 * 后端字段支撑（totalLibraryItems/totalKnowledge/recentNew/
 * processedThisWeek/activeResearchRuns/trackedDomainsCount/staleDomainsCount）。
 *
 * Today's focus 只放有数据支撑的项：逾期域、活跃运行、本周新概念。
 * 不显示 token 卡（usage.getStats({from}) 的按周聚合行为未确认，不造假）。
 * 不显示活动 feed / 阅读进度（Q1/Q2 数据缺失）。
 *
 * @module react/components/Hub/HomePane
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { HubFunc } from "./hubTypes";
import { getString } from "../../utils/locale";
import { hubRequest } from "../../utils/hubBridge";
import { toErrorMessage } from "../../utils/error";
import ErrorBanner from "../ui/ErrorBanner";
import EmptyState from "../ui/EmptyState";
import { formatCount } from "../../utils/format";
import {
  ShareNetworkIconSvg,
  SearchIconSvg,
  FlaskIconSvg,
  RssIconSvg,
} from "../../utils/icons";
import type { FluentMessageId } from "../../../../typings/i10n";

interface HomeStats {
  totalPapers: number;
  totalConcepts: number;
  recentNewConcepts: number;
  processedThisWeek: number;
  activeResearchRuns: number;
  trackedDomainsCount: number;
  staleDomainsCount: number;
}

interface QuickAction {
  func: HubFunc;
  labelKey: FluentMessageId;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

interface FocusItem {
  key: string;
  show: boolean;
  count: number;
  labelKey: FluentMessageId;
  tone: "warning" | "info" | "success";
  onClick: () => void;
}

const QUICK_ACTIONS: QuickAction[] = [
  { func: "graph", labelKey: "hub-tab-graph", icon: ShareNetworkIconSvg },
  { func: "search", labelKey: "hub-tab-search", icon: SearchIconSvg },
  { func: "research", labelKey: "hub-tab-research", icon: FlaskIconSvg },
  { func: "following", labelKey: "hub-tab-following", icon: RssIconSvg },
];

export interface HomePaneProps {
  isActive?: boolean;
  onSwitchFunc?: (func: HubFunc) => void;
}

export function HomePane({
  isActive = true,
  onSwitchFunc,
}: HomePaneProps): React.ReactElement {
  const [stats, setStats] = useState<HomeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // reqIdRef：keep-alive 下 isActive 反复切换会触发多个并发 fetch（6s 超时），
  // 旧请求回来会覆盖新数据/loading。自增 id 守卫：await 后判断是否过期，过期则丢弃。
  // 模式参照 GraphPane.tsx:216-291（模范实现）。
  const reqIdRef = useRef(0);
  const fetchStats = useCallback(async () => {
    const myId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await hubRequest<HomeStats>(
        "hub.getHomeStats",
        undefined,
        6000,
      );
      if (myId !== reqIdRef.current) return; // 过期丢弃
      setStats(data ?? null);
    } catch (e: any) {
      if (myId !== reqIdRef.current) return;
      setStats(null);
      setError(toErrorMessage(e) || getString("hub-home-load-error"));
    } finally {
      if (myId === reqIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);
  // mountedRef：跳过首次（挂载时上面的 effect 已触发一次）。否则首次渲染 isActive=true
  // 会让两个 effect 都发请求，首屏重复请求。模式参照 UsageDashboard.tsx:272-291。
  const mountedRef = useRef(false);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (isActive) fetchStats();
  }, [isActive]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusItems: FocusItem[] = stats
    ? (
        [
          {
            key: "stale",
            show: stats.staleDomainsCount > 0,
            count: stats.staleDomainsCount,
            labelKey: "hub-home-focus-stale",
            tone: "warning",
            onClick: () => onSwitchFunc?.("following"),
          },
          {
            key: "runs",
            show: stats.activeResearchRuns > 0,
            count: stats.activeResearchRuns,
            labelKey: "hub-home-focus-runs",
            tone: "info",
            onClick: () => onSwitchFunc?.("research"),
          },
          {
            key: "concepts",
            show: stats.recentNewConcepts > 0,
            count: stats.recentNewConcepts,
            labelKey: "hub-home-focus-concepts",
            tone: "success",
            onClick: () => onSwitchFunc?.("brain"),
          },
        ] satisfies FocusItem[]
      ).filter((it) => it.show)
    : [];

  // 全零判断：库为空 / 无概念 / 无运行 / 无关注域时，用 EmptyState 引导新用户，
  // 而非渲染 4 张值为 0 的统计卡（视觉信息密度为零、无引导价值）。
  // stats===null（RPC 失败）由上方 ErrorBanner 承载，此处只处理"加载成功但全 0"。
  const isEmpty =
    !loading &&
    !error &&
    stats &&
    stats.totalPapers === 0 &&
    stats.totalConcepts === 0 &&
    stats.activeResearchRuns === 0 &&
    stats.trackedDomainsCount === 0;

  return (
    <div className="hub-home-pane">
      <section className="hub-home-hero">
        <div className="hub-home-hero-glow" aria-hidden="true" />
        <h1 className="hub-home-title">{getString("hub-home-welcome")}</h1>
        <p className="hub-home-sub">{getString("hub-home-welcome-sub")}</p>
      </section>

      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {/* 统计卡：4 个有真实数据支撑的指标。
          全 0（新用户/空库）时降级为 EmptyState 引导，而非渲染 4 张 0 卡。 */}
      {isEmpty ? (
        <section className="hub-home-section">
          <EmptyState
            title={getString("hub-home-empty-title")}
            desc={getString("hub-home-empty-desc")}
          />
        </section>
      ) : (
        <section className="hub-home-section">
          <h2 className="hub-home-section-title">
            {getString("hub-home-stats-title")}
          </h2>
          <div className="hub-home-stats">
            {loading ? (
              <>
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
              </>
            ) : (
              <>
                <StatCard
                  label={getString("hub-home-stat-papers")}
                  value={stats?.totalPapers ?? 0}
                />
                <StatCard
                  label={getString("hub-home-stat-concepts")}
                  value={stats?.totalConcepts ?? 0}
                />
                <StatCard
                  label={getString("hub-home-stat-runs")}
                  value={stats?.activeResearchRuns ?? 0}
                />
                <StatCard
                  label={getString("hub-home-stat-domains")}
                  value={stats?.trackedDomainsCount ?? 0}
                />
              </>
            )}
          </div>
        </section>
      )}

      {/* Today's focus：只显示有内容且数据真实支撑的关注项 */}
      {!loading && focusItems.length > 0 && (
        <section className="hub-home-section">
          <h2 className="hub-home-section-title">
            {getString("hub-home-focus-title")}
          </h2>
          <div className="hub-home-focus-list">
            {focusItems.map((it) => (
              <button
                key={it.key}
                type="button"
                className={`hub-home-focus-item tone-${it.tone}`}
                onClick={it.onClick}
              >
                <span className="hub-home-focus-count">
                  {formatCount(it.count)}
                </span>
                <span className="hub-home-focus-label">
                  {getString(it.labelKey)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 快捷操作 */}
      <section className="hub-home-section">
        <h2 className="hub-home-section-title">
          {getString("hub-home-quick-actions")}
        </h2>
        <div className="hub-home-quickactions">
          {QUICK_ACTIONS.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.func}
                type="button"
                className="hub-home-qa"
                onClick={() => onSwitchFunc?.(qa.func)}
              >
                <span className="hub-home-qa-icon">
                  <Icon className="hub-home-qa-icon-svg" />
                </span>
                <span className="hub-home-qa-label">
                  {getString(qa.labelKey)}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** 单个统计卡：标签 + 大号数字（display 字体） */
function StatCard({
  label,
  value,
}: {
  label: string;
  value: number;
}): React.ReactElement {
  return (
    <div className="hub-home-stat">
      <div className="hub-home-stat-label">{label}</div>
      <div className="hub-home-stat-value">{formatCount(value)}</div>
    </div>
  );
}

/** 统计卡骨架（加载态） */
function StatCardSkeleton(): React.ReactElement {
  return (
    <div className="hub-home-stat is-loading">
      <div className="hub-home-stat-label">{"\u00A0"}</div>
      <div className="hub-home-stat-value hub-home-skeleton-bar" />
    </div>
  );
}
