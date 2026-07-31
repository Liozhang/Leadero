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

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../utils/locale";
import { formatCount, formatDate } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import { hubRequest } from "../../utils/hubBridge";
import { TrackingDashboard } from "../Tracking/TrackingDashboard";
import { TrackingEventsSection } from "./following/TrackingEventsSection";
import ErrorBanner from "../ui/ErrorBanner";
import Button from "../ui/Button";
import { Badge } from "../ui/Badge";
import { Toggle } from "../ui/Toggle";
import { TabBar, type TabConfig } from "../ui/Tab";
import { useToast } from "../ui/Toast";
import { freqToCronOrDefault } from "../../../core/discovery/frequencyConfig";
import type { ResearchDomain, DomainConfig } from "../../../types/discovery";
import type { HubFunc } from "./hubTypes";
import { useKeepAlive } from "../../hooks/useKeepAlive";

// ── Helpers ─────────────────────────────────────────────

function parseConfig(raw: string): DomainConfig {
  try {
    return JSON.parse(raw);
  } catch {
    return { cronEnabled: false, cronSchedule: "" };
  }
}

/**
 * 频率 → 预期运行间隔天数（用于 cron 健康判断）。
 *   daily=1, 7days=7, monthly=30, 3months=90；manual 无 cron，返回 null（不判断）。
 */
function freqToDays(freq?: string): number | null {
  switch (freq) {
    case "daily":
      return 1;
    case "7days":
      return 7;
    case "monthly":
      return 30;
    case "3months":
      return 90;
    default:
      return null; // manual / 未知：跳过健康判断
  }
}

// ── Domain Following Section ─────────────────────────────

function DomainFollowingSection({
  isActive,
  onSwitchFunc,
}: {
  isActive: boolean;
  onSwitchFunc?: (func: HubFunc) => void;
}): React.ReactElement {
  const toast = useToast();
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // reqIdRef：keep-alive 下 isActive 反复切换会触发多个并发 fetch（6s 超时），
  // 旧请求回来会覆盖新数据/loading。自增 id 守卫：await 后判断是否过期，过期则丢弃。
  // 模式参照 GraphPane.tsx:216-291（模范实现）。
  const reqIdRef = useRef(0);
  const fetchDomains = useCallback(async () => {
    const myId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const list = await hubRequest<ResearchDomain[]>(
        "discovery.listDomains",
        undefined,
        6000,
      );
      if (myId !== reqIdRef.current) return; // 过期丢弃
      setDomains(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (myId !== reqIdRef.current) return;
      setDomains([]);
      setError(toErrorMessage(e) || getString("hub-following-load-error"));
    } finally {
      if (myId === reqIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDomains();
  }, [fetchDomains]);
  // mountedRef：跳过首次（挂载时上面的 effect 已触发一次）。否则首次渲染 isActive=true
  // 会让两个 effect 都发请求，首屏重复请求。模式参照 UsageDashboard.tsx:272-291。
  const mountedRef = useRef(false);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (isActive) fetchDomains();
  }, [isActive]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleFollowing = useCallback(
    async (domain: ResearchDomain) => {
      const cfg = parseConfig(domain.config);
      setTogglingId(domain.id);
      setError(null);
      try {
        if (cfg.cronEnabled) {
          await hubRequest("discovery.disableTracking", {
            domainId: domain.id,
          });
          toast.success(getString("hub-following-toggle-off-done"));
        } else {
          const cronExpr = freqToCronOrDefault(cfg.followFrequency);
          const job = await hubRequest("discovery.enableTracking", {
            domainId: domain.id,
            cronExpr,
          });
          if (!job) {
            setError(getString("hub-following-toggle-error"));
            return;
          }
          toast.success(getString("hub-following-toggle-on-done"));
        }
        await fetchDomains();
      } catch (e: any) {
        setError(toErrorMessage(e) || getString("hub-following-toggle-error"));
      } finally {
        setTogglingId(null);
      }
    },
    [fetchDomains, toast],
  );

  return (
    <div className="hub-following-domain-content">
      {error && (
        <ErrorBanner
          message={error}
          onDismiss={() => setError(null)}
          onRetry={fetchDomains}
        />
      )}
      {loading ? (
        <div
          className="leadero-spinner"
          style={{ margin: "var(--space-4) auto" }}
        />
      ) : domains.length === 0 ? (
        <div className="hub-following-empty">
          <p className="hub-following-empty-text">
            {getString("hub-following-empty")}
          </p>
          <p className="hub-following-empty-desc">
            {getString("hub-following-empty-desc")}
          </p>
          <Button
            variant="solid"
            size="md"
            onClick={() => onSwitchFunc?.("graph")}
          >
            {getString("hub-following-empty-cta")}
          </Button>
        </div>
      ) : (
        <div className="hub-following-domain-list">
          {domains.map((d) => {
            const cfg = parseConfig(d.config);
            const isFollowing = cfg.cronEnabled;
            // cron 健康判断：距上次运行天数 vs 频率对应天数。
            // 仅当 cronEnabled + last_mining_at + 可识别频率齐备时计算。
            const freqDays = freqToDays(cfg.followFrequency);
            const daysSince =
              isFollowing && d.last_mining_at
                ? Math.max(
                    0,
                    Math.floor((Date.now() - d.last_mining_at) / 86400000),
                  )
                : null;
            const isStale =
              daysSince != null && freqDays != null && daysSince > freqDays;
            return (
              <div key={d.id} className="hub-following-card">
                <div className="hub-following-card-header">
                  <span className="hub-following-card-name">
                    {d.name || getString("common-untitled")}
                  </span>
                  <Toggle
                    checked={isFollowing}
                    loading={togglingId === d.id}
                    ariaLabel={
                      isFollowing
                        ? getString("hub-following-toggle-off")
                        : getString("hub-following-toggle-on")
                    }
                    onChange={() => toggleFollowing(d)}
                  />
                </div>
                <div className="hub-following-card-meta">
                  {cfg.followFrequency && (
                    <span>
                      {getString("discovery-follow-" + cfg.followFrequency)}
                    </span>
                  )}
                  {d.last_mining_at && (
                    <span>
                      {getString("hub-following-last-mined")}:{" "}
                      {formatDate(d.last_mining_at)}
                    </span>
                  )}
                  {/* cron 健康指示：距上次运行的相对天数。超过频率周期时用警告色 + 超期标签。 */}
                  {isFollowing && daysSince != null && freqDays != null && (
                    <span
                      className={
                        isStale ? "hub-following-card-stale" : undefined
                      }
                      title={
                        isStale ? getString("hub-following-stale") : undefined
                      }
                    >
                      {getString("hub-following-run-ago", {
                        args: { days: daysSince },
                      })}
                      {isStale && ` · ${getString("hub-following-stale")}`}
                    </span>
                  )}
                  {d.entityCount != null && (
                    <span>
                      {formatCount(d.entityCount)}{" "}
                      {getString("hub-following-entities")}
                    </span>
                  )}
                </div>
                {/* 健康状态 pill：关注中显示 healthy/overdue，未关注显示状态文案 */}
                <div className="hub-following-card-foot">
                  {isFollowing ? (
                    <Badge tone={isStale ? "warning" : "success"}>
                      {isStale
                        ? `● ${getString("hub-following-stale")}`
                        : `● ${getString("hub-following-health-ok")}`}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">
                      {getString("hub-following-status-inactive")}
                    </Badge>
                  )}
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

type FollowingTab = "domain" | "events" | "targets" | "changes";

export function FollowingPane({
  isActive = true,
  onSwitchFunc,
}: {
  isActive?: boolean;
  onSwitchFunc?: (func: HubFunc) => void;
}): React.ReactElement {
  // Defer getString to render time (module-level call may run before locale init)
  const FOLLOWING_TABS: TabConfig[] = [
    { id: "domain", label: getString("hub-following-domains") },
    { id: "events", label: getString("tracking-tab-events") },
    { id: "targets", label: getString("tracking-tab-targets") },
    { id: "changes", label: getString("tracking-tab-changelog") },
  ];
  const [activeTab, setActiveTab] = useState<FollowingTab>("domain");

  // keep-alive：子 tab lazy mount + display 切换，保留状态。
  // mounted Set + effect 由 useKeepAlive hook 统一提供。
  const { mounted } = useKeepAlive<FollowingTab>(activeTab);

  // tracking embedded view: 'targets' → 'list', 'changes' → 'changelog'
  const trackingEmbedded =
    activeTab === "targets"
      ? "list"
      : activeTab === "changes"
        ? "changelog"
        : undefined;
  const showTracking = activeTab === "targets" || activeTab === "changes";

  return (
    <div className="hub-following-pane">
      <TabBar
        variant="underline"
        activeId={activeTab}
        tabs={FOLLOWING_TABS}
        onChange={(id) => setActiveTab(id as FollowingTab)}
        className="hub-following-tabs"
      />
      {mounted.has("domain") && (
        <div
          className={`hub-following-domain-section${activeTab === "domain" ? "" : " hidden"}`}
        >
          <DomainFollowingSection
            isActive={isActive && activeTab === "domain"}
            onSwitchFunc={onSwitchFunc}
          />
        </div>
      )}
      {mounted.has("events") && (
        <div
          className={`hub-following-events-section${activeTab === "events" ? "" : " hidden"}`}
        >
          <TrackingEventsSection isActive={isActive && activeTab === "events"} />
        </div>
      )}
      {(mounted.has("targets") || mounted.has("changes")) && (
        <div
          className={`hub-following-tracking-section${showTracking ? "" : " hidden"}`}
        >
          <TrackingDashboard
            isActive={isActive && showTracking}
            embeddedView={trackingEmbedded}
          />
        </div>
      )}
    </div>
  );
}
