/**
 * BackgroundTasksSection — 后台任务总览（D5，独立窗口操作面板内）。
 *
 * 显示 cron / feeds / tracking 三子系统的聚合状态：任务数、未读数、失败数、
 * 服务健康度。可展开查看 cron 任务列表（手动触发/启停）和 feeds 列表（刷新）。
 *
 * 数据获取：mount 时 fetchOverview()，30s 轮询；展开时 fetch 对应详情。
 * 完成通知（runComplete/refreshComplete）自动触发刷新。
 *
 * @module react/components/Sidebar/BackgroundTasksSection
 */

import { useState, useEffect } from "react";
import type {
  BackgroundTaskOverview,
  CronTaskSummary,
} from "../../../types/backgroundTasks";
import {
  fetchOverview,
  fetchCronList,
  runCronNow,
  toggleCron,
  fetchFeedsList,
  refreshFeed,
  onOverview,
  onCronList,
  onCronRunComplete,
  onFeedsList,
  onFeedsRefreshComplete,
} from "../../utils/backgroundTasksBridge";
import { getString } from "../../utils/locale";
import { ICON } from "../../utils/iconSizes";
import {
  ChevronDownIcon,
  RefreshIcon,
  BoltIcon,
  RssIcon,
} from "../../utils/icons";
import Button from "@/components/ui/button";

const POLL_INTERVAL_MS = 30_000;

export function BackgroundTasksSection(): React.ReactElement | null {
  const [overview, setOverview] = useState<BackgroundTaskOverview | null>(null);
  const [expanded, setExpanded] = useState<"none" | "cron" | "feeds">("none");

  // Subscribe to overview updates + poll
  useEffect(() => {
    fetchOverview();
    const unsub = onOverview((o) => setOverview(o));
    const timer = setInterval(fetchOverview, POLL_INTERVAL_MS);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  if (!overview) return null;

  const hasActivity =
    overview.cron.enabled > 0 ||
    overview.feeds.unread > 0 ||
    overview.tracking.unread > 0;

  return (
    <div className="leadero-bg-tasks">
      <div className="leadero-bg-tasks-header">
        <span className="leadero-bg-tasks-title">
          {getString("bg-tasks-title")}
        </span>
        {overview.cron.failing > 0 && (
          <span className="leadero-bg-tasks-badge tone-error">
            {overview.cron.failing}
          </span>
        )}
      </div>

      <div className="leadero-bg-tasks-summary">
        {/* Cron */}
        <Button
          variant="ghost"
          size="sm"
          className="leadero-bg-tasks-row"
          onClick={() => {
            const next = expanded === "cron" ? "none" : "cron";
            setExpanded(next);
            if (next === "cron") fetchCronList();
          }}
          aria-expanded={expanded === "cron"}
        >
          <BoltIcon size={ICON.sm} />
          <span className="leadero-bg-tasks-row-label">
            {getString("bg-tasks-cron")}
          </span>
          <span className="leadero-bg-tasks-row-meta">
            {overview.cron.enabled}/{overview.cron.total}
            {overview.cron.failing > 0 && (
              <span className="leadero-bg-tasks-fail">
                {" "}
                · {overview.cron.failing}⚠
              </span>
            )}
          </span>
          <ChevronDownIcon
            size={ICON.xs}
            style={{
              transform: expanded === "cron" ? "rotate(180deg)" : "none",
            }}
          />
        </Button>
        {expanded === "cron" && <CronDetails />}

        {/* Feeds */}
        <Button
          variant="ghost"
          size="sm"
          className="leadero-bg-tasks-row"
          onClick={() => {
            const next = expanded === "feeds" ? "none" : "feeds";
            setExpanded(next);
            if (next === "feeds") fetchFeedsList();
          }}
          aria-expanded={expanded === "feeds"}
        >
          <RssIcon size={ICON.sm} />
          <span className="leadero-bg-tasks-row-label">
            {getString("bg-tasks-feeds")}
          </span>
          <span className="leadero-bg-tasks-row-meta">
            {overview.feeds.unread > 0 ? (
              <span className="leadero-bg-tasks-unread">
                {overview.feeds.unread}
              </span>
            ) : (
              overview.feeds.total
            )}
          </span>
          <ChevronDownIcon
            size={ICON.xs}
            style={{
              transform: expanded === "feeds" ? "rotate(180deg)" : "none",
            }}
          />
        </Button>
        {expanded === "feeds" && <FeedsDetails />}

        {/* Tracking (read-only summary, details in Hub TrackingDashboard) */}
        <div className="leadero-bg-tasks-row leadero-bg-tasks-row-static">
          <RefreshIcon size={ICON.sm} />
          <span className="leadero-bg-tasks-row-label">
            {getString("bg-tasks-tracking")}
          </span>
          <span className="leadero-bg-tasks-row-meta">
            {overview.tracking.unread > 0 ? (
              <span className="leadero-bg-tasks-unread">
                {overview.tracking.unread}
              </span>
            ) : (
              overview.tracking.totalEntities
            )}
          </span>
        </div>
      </div>

      {/* Service health */}
      {(overview.services.cron === "failed" ||
        overview.services.tracking === "failed") && (
        <div className="leadero-bg-tasks-services">
          {overview.services.cron === "failed" && (
            <span className="leadero-bg-tasks-service-fail">
              {getString("bg-tasks-service-cron")}
            </span>
          )}
          {overview.services.tracking === "failed" && (
            <span className="leadero-bg-tasks-service-fail">
              {getString("bg-tasks-service-tracking")}
            </span>
          )}
        </div>
      )}

      {!hasActivity && (
        <div className="leadero-bg-tasks-empty">
          {getString("bg-tasks-empty")}
        </div>
      )}
    </div>
  );
}

/** Cron task list with manual run / toggle. */
function CronDetails(): React.ReactElement {
  const [tasks, setTasks] = useState<CronTaskSummary[]>([]);
  const [running, setRunning] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onCronList((t) => setTasks(t));
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = onCronRunComplete((_id, _success) => {
      setRunning(null);
      fetchCronList(); // refresh after run
    });
    return unsub;
  }, []);

  if (tasks.length === 0) {
    return (
      <div className="leadero-bg-tasks-sub-empty">
        {getString("bg-tasks-cron-empty")}
      </div>
    );
  }

  return (
    <div className="leadero-bg-tasks-sub-list">
      {tasks.map((task) => (
        <div key={task.id} className="leadero-bg-tasks-cron-item">
          <div className="leadero-bg-tasks-cron-info">
            <span
              className={`leadero-bg-tasks-cron-name${task.enabled ? "" : " is-disabled"}`}
            >
              {task.name}
            </span>
            <span className="leadero-bg-tasks-cron-schedule">
              {task.scheduleText}
            </span>
            {task.lastStatus === "error" && task.lastError && (
              <span
                className="leadero-bg-tasks-cron-error"
                title={task.lastError}
              >
                ⚠ {task.lastError.slice(0, 40)}
              </span>
            )}
          </div>
          <div className="leadero-bg-tasks-cron-actions">
            <Button
              variant="ghost"
              size="icon"
              className="leadero-bg-tasks-icon-btn"
              onClick={() => {
                setRunning(task.id);
                runCronNow(task.id);
              }}
              disabled={running === task.id}
              tooltip={getString("bg-tasks-run-now")}
              aria-label={getString("bg-tasks-run-now")}
            >
              {running === task.id ? "…" : <BoltIcon size={ICON.xs} />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="leadero-bg-tasks-icon-btn"
              onClick={() => toggleCron(task.id, !task.enabled)}
              tooltip={
                task.enabled
                  ? getString("bg-tasks-disable")
                  : getString("bg-tasks-enable")
              }
              aria-label={
                task.enabled
                  ? getString("bg-tasks-disable")
                  : getString("bg-tasks-enable")
              }
            >
              {task.enabled ? "●" : "○"}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Feeds list with refresh. */
function FeedsDetails(): React.ReactElement {
  const [feeds, setFeeds] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onFeedsList((f) => setFeeds(f));
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = onFeedsRefreshComplete((_key, _success) => {
      setRefreshing(null);
      fetchFeedsList();
    });
    return unsub;
  }, []);

  if (feeds.length === 0) {
    return (
      <div className="leadero-bg-tasks-sub-empty">
        {getString("bg-tasks-feeds-empty")}
      </div>
    );
  }

  return (
    <div className="leadero-bg-tasks-sub-list">
      {feeds.map((feed) => (
        <div key={feed.key} className="leadero-bg-tasks-feed-item">
          <div className="leadero-bg-tasks-feed-info">
            <span className="leadero-bg-tasks-feed-name">{feed.name}</span>
            {feed.unreadCount > 0 && (
              <span className="leadero-bg-tasks-feed-unread">
                {feed.unreadCount}
              </span>
            )}
            {feed.lastError && (
              <span className="leadero-bg-tasks-feed-error">⚠</span>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="leadero-bg-tasks-icon-btn"
            onClick={() => {
              setRefreshing(feed.key);
              refreshFeed(feed.key);
            }}
            disabled={refreshing === feed.key}
            tooltip={getString("bg-tasks-refresh-feed")}
            aria-label={getString("bg-tasks-refresh-feed")}
          >
            {refreshing === feed.key ? "…" : <RefreshIcon size={ICON.xs} />}
          </Button>
        </div>
      ))}
    </div>
  );
}
