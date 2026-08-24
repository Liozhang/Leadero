/**
 * FollowingPane — 关注功能区（单页三节：领域 + 追踪对象 + 事件流）。
 *
 * 2026-08-17 三 tab 合并为单滚动页（沿 stats/search 合并先例）：
 *   - 领域节：domain 关注卡片列表（toggle 关注 + 点击跳图谱）
 *   - 追踪对象节：TrackedEntitiesSection（追踪对象按 kind 分组列表）
 *   - 事件流节：TrackingEventsSection（统一追踪事件流，unifiedTracking.*）
 * 点追踪对象 / Check Now → 滚动到事件流节并按该实体过滤（带可清除的筛选提示条）。
 *
 * 三节常驻（页级 lazy mount 由 HubMainArea 负责），不再有 sub-tab。
 * 旧 TrackingDashboard 组件文件保留但前端不再暴露入口。
 *
 * @module react/components/Hub/FollowingPane
 */

import React, { useCallback, useRef, useState } from "react";
import { getString } from "../../utils/locale";
import { formatCount, formatDate } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import { hubRequest } from "../../utils/hubBridge";
import { TrackingEventsSection } from "./following/TrackingEventsSection";
import { TrackedEntitiesSection } from "./following/TrackedEntitiesSection";
import { CronManagerPanel } from "./CronManagerPanel";
import { ToggleField, NumberField } from "./settings/shared/PrefFields";
import { useHubResource, HUB_RESOURCE_TIMEOUT_MS } from "../../hooks/useHubResource";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import SectionHeader from "@/components/ui/SectionHeader";
import Button from "@/components/ui/button";
import { Toggle } from "@/components/ui/switch";
import { zoteroNotify } from "@/utils/zoteroNotification";
import { freqToCronOrDefault } from "../../../core/discovery/frequencyConfig";
import type { ResearchDomain, DomainConfig } from "../../../types/discovery";
import type { HubFunc } from "./hubTypes";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";
import { safeDebug } from "../../../utils/logger";

// ── Helpers ─────────────────────────────────────────────

function parseConfig(raw: string): DomainConfig {
  try {
    return JSON.parse(raw);
  } catch (e) {
    safeDebug("[Leadero] FollowingPane: " + e);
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
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // useHubResource: 统一 fetch/loading/error/stale-guard/refresh-on-activate。
  const {
    data: domainsRaw,
    loading,
    error,
    refresh: fetchDomains,
  } = useHubResource<ResearchDomain[]>("discovery.listDomains", {
    isActive,
    timeoutMs: HUB_RESOURCE_TIMEOUT_MS,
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
          zoteroNotify(getString("hub-following-toggle-off-done"));
        } else {
          const cronExpr = freqToCronOrDefault(cfg.followFrequency);
          const job = await hubRequest("discovery.enableTracking", {
            domainId: domain.id,
            cronExpr,
          });
          if (!job) {
            zoteroNotify(getString("hub-following-toggle-error"));
            return;
          }
          zoteroNotify(getString("hub-following-toggle-on-done"));
        }
        await fetchDomains();
      } catch (e: unknown) {
        zoteroNotify(
          toErrorMessage(e) || getString("hub-following-toggle-error"),
        );
      } finally {
        setTogglingId(null);
      }
    },
    [fetchDomains],
  );

  return (
    <div className="hub-following-domain-section">
      {/* 节标题行：overline 制式（密集控制页，§22.2 两制式）+ 右轨 tabular 计数 */}
      <SectionHeader
        level="overline"
        className="items-center gap-[var(--space-2)]"
        title={getString("hub-following-domains")}
        action={
          domains.length > 0 ? (
            <span className="hub-section-count">{domains.length}</span>
          ) : undefined
        }
      />
      {error && <ErrorBanner message={error} onRetry={fetchDomains} />}
      {loading ? (
        <EmptyState busy icon={<Spinner size={ICON.md} />} />
      ) : domains.length === 0 ? (
        <EmptyState
          title={getString("hub-following-empty")}
          desc={getString("hub-following-empty-desc")}
        >
          <Button
            variant="outline"
            size="default"
            onClick={() => onSwitchFunc?.("graph")}
          >
            {getString("hub-following-empty-cta")}
          </Button>
        </EmptyState>
      ) : (
        <div className="hub-following-domain-list">
          {/* v1.43 无盒分节试点（§22.2）：列表不装箱——行分割线承担分隔 */}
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
                        })}{/* 状态由右列点+文字承担（v1.52：重复超期标签删除） */}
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
                {/* 健康状态：色点 + 纯文字（去盒化，语义色只出现在点与文字） */}
                {isFollowing ? (
                  <span
                    className="hub-status"
                    data-tone={isStale ? "warn" : "ok"}
                  >
                    <span className="hub-status-dot" aria-hidden="true" />
                    {isStale
                      ? getString("hub-following-stale")
                      : getString("hub-following-health-ok")}
                  </span>
                ) : (
                  <span className="hub-status" data-tone="inactive">
                    <span className="hub-status-dot" aria-hidden="true" />
                    {getString("hub-following-status-inactive")}
                  </span>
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

export function FollowingPane({
  isActive = true,
  onSwitchFunc,
}: {
  isActive?: boolean;
  onSwitchFunc?: (func: HubFunc) => void;
}): React.ReactElement {
  // 实体→事件联动：点实体/Check Now 后滚动到事件流节并按该实体过滤。
  // name 供事件流节的筛选提示条展示；置 null = 清除过滤。
  const [focusEntity, setFocusEntity] = useState<{
    id: number;
    name?: string;
  } | null>(null);
  const eventsRef = useRef<HTMLDivElement>(null);

  const focusEvents = (entityId: number | null, name?: string) => {
    setFocusEntity(entityId == null ? null : { id: entityId, name });
    // 事件节常驻，滚动不依赖过滤态渲染完成，可同步触发
    eventsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="hub-following-pane">
      {/* 单页三节：领域 → 追踪对象 → 事件流（唯一滚动容器；
          三节常驻，页级 lazy mount 由 HubMainArea 负责） */}
      <div className="hub-following-body hub-sections">
        <DomainFollowingSection
          isActive={isActive}
          onSwitchFunc={onSwitchFunc}
        />
        <TrackedEntitiesSection
          isActive={isActive}
          onFocusEvents={focusEvents}
        />
        <section className="hub-following-cron-section">
          <div className="hub-following-cron-prefs">
            <ToggleField prefKey="cron.enabled" labelKey="pref-cron-enabled" />
            <NumberField
              prefKey="cron.pollInterval"
              labelKey="pref-cron-poll-interval"
              defaultValue={60000}
              min={1000}
              max={3600000}
              step={1000}
            />
          </div>
          <CronManagerPanel />
        </section>
        <div ref={eventsRef}>
          <TrackingEventsSection
            isActive={isActive}
            focusEntityId={focusEntity?.id ?? null}
            focusEntityName={focusEntity?.name}
            onClearFocus={() => setFocusEntity(null)}
          />
        </div>
      </div>
    </div>
  );
}
