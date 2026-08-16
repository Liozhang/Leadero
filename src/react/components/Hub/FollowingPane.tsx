/**
 * FollowingPane — 关注功能区（领域 + 追踪对象 + 事件流三 tab）。
 *
 * 顶部 sub-tab（pill）切换三个区：
 *   - Domain tab：全宽 domain 关注卡片列表（toggle 关注 + 点击跳图谱）
 *   - Entities tab：TrackedEntitiesSection（追踪对象按 kind 分组列表）
 *   - Events tab：TrackingEventsSection（统一追踪事件流，unifiedTracking.*）
 *
 * keep-alive：各 tab lazy mount + display 切换，保留各自状态。
 * 阶段 3 迁移：旧 TrackingDashboard 组件文件保留但前端不再暴露入口。
 *
 * @module react/components/Hub/FollowingPane
 */

import React, { useCallback, useState } from "react";
import { getString } from "../../utils/locale";
import { formatCount, formatDate } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import { hubRequest } from "../../utils/hubBridge";
import { TrackingEventsSection } from "./following/TrackingEventsSection";
import { TrackedEntitiesSection } from "./following/TrackedEntitiesSection";
import { useHubResource } from "../../hooks/useHubResource";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/button";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/switch";
import { TabBar, type TabConfig } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/Toast";
import { freqToCronOrDefault } from "../../../core/discovery/frequencyConfig";
import type { ResearchDomain, DomainConfig } from "../../../types/discovery";
import type { HubFunc } from "./hubTypes";
import { useKeepAlive } from "../../hooks/useKeepAlive";
import { Spinner } from "@/components/ui/Spinner";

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
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // useHubResource: 统一 fetch/loading/error/stale-guard/refresh-on-activate。
  const {
    data: domainsRaw,
    loading,
    error,
    refresh: fetchDomains,
  } = useHubResource<ResearchDomain[]>("discovery.listDomains", {
    isActive,
    timeoutMs: 6000,
  });
  const domains = Array.isArray(domainsRaw) ? domainsRaw : [];

  const toggleFollowing = useCallback(
    async (domain: ResearchDomain) => {
      const cfg = parseConfig(domain.config);
      setTogglingId(domain.id);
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
            toast.error(getString("hub-following-toggle-error"));
            return;
          }
          toast.success(getString("hub-following-toggle-on-done"));
        }
        await fetchDomains();
      } catch (e: unknown) {
        toast.error(
          toErrorMessage(e) || getString("hub-following-toggle-error"),
        );
      } finally {
        setTogglingId(null);
      }
    },
    [fetchDomains, toast],
  );

  return (
    <div className="hub-following-domain-content">
      {error && <ErrorBanner message={error} onRetry={fetchDomains} />}
      {loading ? (
        <EmptyState busy icon={<Spinner size={20} />} />
      ) : domains.length === 0 ? (
        <EmptyState
          title={getString("hub-following-empty")}
          desc={getString("hub-following-empty-desc")}
        >
          <Button
            variant="default"
            size="default"
            onClick={() => onSwitchFunc?.("graph")}
          >
            {getString("hub-following-empty-cta")}
          </Button>
        </EmptyState>
      ) : (
        <div className="hub-following-domain-list hub-card">
          {domains.map((d, di) => {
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
              <div
                key={d.id}
                className={`hub-following-row${di > 0 ? " has-divider" : ""}`}
              >
                <span className="hub-following-avatar" aria-hidden="true">
                  {(d.name || "?").slice(0, 2).toUpperCase()}
                </span>
                <div className="hub-following-main">
                  <span className="hub-following-card-name">
                    {d.name || getString("common-untitled")}
                  </span>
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
                </div>
                {/* 健康状态 pill：关注中显示 healthy/overdue，未关注显示状态文案 */}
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
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main FollowingPane ──────────────────────────────────

type FollowingTab = "domain" | "entities" | "events";

export function FollowingPane({
  isActive = true,
  onSwitchFunc,
}: {
  isActive?: boolean;
  onSwitchFunc?: (func: HubFunc) => void;
}): React.ReactElement {
  // 阶段 3 迁移:移除旧 targets/changes tab(旧 TrackingDashboard + tracking.* RPC)。
  // 统一追踪事件流(events tab + unifiedTracking.* RPC)已完整覆盖其功能。
  // 旧 TrackingDashboard 组件文件保留,但前端不再暴露入口。
  const FOLLOWING_TABS: TabConfig[] = [
    { id: "domain", label: getString("hub-following-domains") },
    { id: "entities", label: getString("tracking-tab-entities") },
    { id: "events", label: getString("tracking-tab-events") },
  ];
  const [activeTab, setActiveTab] = useState<FollowingTab>("domain");
  // 实体→事件联动：点实体/Check Now 后切 events tab 并聚焦该实体事件
  const [focusEntityId, setFocusEntityId] = useState<number | null>(null);

  const { mounted } = useKeepAlive<FollowingTab>(activeTab);

  const focusEvents = (entityId: number | null) => {
    setFocusEntityId(entityId);
    setActiveTab("events");
  };

  return (
    <div className="hub-following-pane">
      {/* 页头（透明 page-header，无卡片） */}
      <section className="hub-following-header">
        <h1 className="hub-following-title">
          {getString("hub-tab-following")}
        </h1>
        <p className="hub-following-sub">{getString("hub-following-page-sub")}</p>
      </section>

      {/* 视图切换（控制面 pill） */}
      <TabBar
        variant="pill"
        activeId={activeTab}
        tabs={FOLLOWING_TABS}
        onChange={(id) => setActiveTab(id as FollowingTab)}
        className="hub-following-tabs"
        ariaLabel={getString("tracking-tab-domain")}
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
      {mounted.has("entities") && (
        <div
          className={`hub-following-entities-section${activeTab === "entities" ? "" : " hidden"}`}
        >
          <TrackedEntitiesSection
            isActive={isActive && activeTab === "entities"}
            onFocusEvents={focusEvents}
          />
        </div>
      )}
      {mounted.has("events") && (
        <div
          className={`hub-following-events-section${activeTab === "events" ? "" : " hidden"}`}
        >
          <TrackingEventsSection
            isActive={isActive && activeTab === "events"}
            focusEntityId={focusEntityId}
          />
        </div>
      )}
    </div>
  );
}
