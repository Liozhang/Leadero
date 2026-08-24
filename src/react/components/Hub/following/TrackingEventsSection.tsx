/**
 * TrackingEventsSection — unified tracking event feed (修复"断裂 1")。
 *
 * 展示统一追踪系统产生的事件流(学者新论文/网页变化/仓库发版/预印本)。
 * 这是追踪→用户可见的出口:用户配置了追踪源后,在这里看到产出。
 *
 * 数据来自 unifiedTracking.* RPC(leadero_tracking_events 表),而非旧的
 * tracking.* (leadero_item_changes)。旧 UI(TrackingDashboard)保留在
 * targets/changes tab,本组件是新的统一事件流视图。
 *
 * @module react/components/Hub/following/TrackingEventsSection
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getString } from "../../../utils/locale";
import { unifiedTrack, type UnifiedEvent } from "../../../utils/trackingBridge";
import { toErrorMessage } from "../../../utils/error";
import { formatDate } from "../../../utils/format";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import SectionHeader from "@/components/ui/SectionHeader";
import { Spinner } from "@/components/ui/Spinner";
import { zoteroNotify } from "@/utils/zoteroNotification";
import Button from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { safeDebug } from "../../../../utils/logger";

/** 事件重要性 → hub-status data-tone（high=红 / medium=蓝 / low·未知=undefined=默认灰）。
 *  v1.52 S1 迁移收尾（2026-08-24）：旧词表的 success/warning 在旧 CSS 本无规则
 *  （渲染为默认灰），故此处不产生对应 tone，维持现状。 */
const IMPORTANCE_TONE: Record<string, "danger" | "info" | undefined> = {
  high: "danger",
  medium: "info",
  low: undefined,
};

/** Importance values offered in the filter (IMPORTANCE_TONE keys). */
const IMPORTANCE_OPTIONS = ["high", "medium", "low"] as const;

/**
 * 把事件 detail（any）渲染成单行小字摘要。
 * - string → 直接使用（超长时截断 ~200 字符避免撑爆布局）
 * - object → 优先取常见关键字段；否则 JSON.stringify 截断到 ~120 字符
 * - null/undefined/空 → 返回 null（不渲染）
 */
function formatEventDetail(detail: unknown): string | null {
  if (detail == null) return null;
  if (typeof detail === "string") {
    const s = detail.trim();
    if (!s) return null;
    return s.length > 200 ? `${s.slice(0, 197)}...` : s;
  }
  if (typeof detail === "number" || typeof detail === "boolean") {
    return String(detail);
  }
  if (typeof detail === "object") {
    try {
      const obj = detail as Record<string, unknown>;
      const candidates = [
        "summary",
        "message",
        "text",
        "description",
        "detail",
        "note",
        "diff",
        "value",
        "title",
      ];
      for (const k of candidates) {
        const v = obj?.[k];
        if (typeof v === "string" && v.trim()) {
          const s = v.trim();
          return s.length > 200 ? `${s.slice(0, 197)}...` : s;
        }
      }
      // 回退：JSON 摘要，截断到 ~120 字符
      let s = JSON.stringify(detail);
      if (s.length > 120) s = `${s.slice(0, 117)}...`;
      return s;
    } catch (e) {
      safeDebug("[Leadero] TrackingEventsSection: " + e);
      return null;
    }
  }
  return null;
}

export const TrackingEventsSection: React.FC<{
  isActive?: boolean;
  focusEntityId?: number | null;
  /** 筛选提示条展示的实体名（与 focusEntityId 配对，来自追踪对象节的点击）。 */
  focusEntityName?: string;
  /** 清除实体过滤（回到全量事件流）。 */
  onClearFocus?: () => void;
}> = ({
  isActive = true,
  focusEntityId = null,
  focusEntityName,
  onClearFocus,
}) => {
  const [events, setEvents] = useState<UnifiedEvent[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // 客户端筛选（events 已加载，用 useMemo 派生）
  const [importanceFilter, setImportanceFilter] = useState<string>("all");
  const [readFilter, setReadFilter] = useState<"all" | "unread" | "read">(
    "all",
  );

  const filteredEvents = useMemo(() => {
    if (importanceFilter === "all" && readFilter === "all") return events;
    return events.filter((e) => {
      if (importanceFilter !== "all" && e.importance !== importanceFilter)
        return false;
      if (readFilter === "unread" && e.read) return false;
      if (readFilter === "read" && !e.read) return false;
      return true;
    });
  }, [events, importanceFilter, readFilter]);

  // Only show the loading spinner on the very first mount. Keep-alive
  // re-activations silently refresh in the background when data already exists.
  const initialMountRef = useRef(true);

  const refresh = useCallback(async () => {
    if (initialMountRef.current) {
      setLoading(true);
    }
    setError(null);
    try {
      const [eventsRes, countRes] = await Promise.all([
        unifiedTrack.getEvents(focusEntityId ?? undefined, 50),
        unifiedTrack.unreadCount(),
      ]);
      const items = eventsRes?.items ?? [];
      setEvents(items);
      setUnreadCount(countRes?.count ?? 0);
      setHasMore(items.length >= 50);
    } catch (e: unknown) {
      setError(toErrorMessage(e, getString("tracking-events-load-failed")));
    } finally {
      if (initialMountRef.current) initialMountRef.current = false;
      setLoading(false);
    }
  }, [focusEntityId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // 激活时刷新(keep-alive 重入)
  useEffect(() => {
    if (isActive) refresh();
  }, [isActive, refresh]);

  const handleMarkRead = useCallback(
    async (eventId: string) => {
      try {
        await unifiedTrack.markRead(eventId);
        setEvents((prev) =>
          prev.map((e) => (e.id === eventId ? { ...e, read: true } : e)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch (e: unknown) {
        zoteroNotify(toErrorMessage(e));
      }
    },
    [],
  );

  const handleMarkAllRead = useCallback(async () => {
    try {
      await unifiedTrack.markRead();
      setEvents((prev) => prev.map((e) => ({ ...e, read: true })));
      setUnreadCount(0);
    } catch (e: unknown) {
      zoteroNotify(toErrorMessage(e));
    }
  }, []);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      const res = await unifiedTrack.getEvents(
        focusEntityId ?? undefined,
        50,
        events.length,
      );
      const next = res?.items ?? [];
      setEvents((prev) => [...prev, ...next]);
      if (next.length < 50) setHasMore(false);
    } catch (e: unknown) {
      zoteroNotify(toErrorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  }, [focusEntityId, events.length]);

  return (
    <div className="hub-tracking-events-section">
      <SectionHeader
        level="overline"
        className="items-center gap-[var(--space-2)]"
        title={
          <>
            {getString("tracking-events-title")}
            {unreadCount > 0 && (
              <span className="hub-section-count is-unread">{unreadCount}</span>
            )}
          </>
        }
        action={
          !loading && events.length > 0 ? (
            <div className="flex items-center justify-end gap-[var(--space-2)] flex-wrap">
              {/* v1.52 S18（§5.4）：筛选 = ToggleGroup filter 唯一形态
                （原 Select + TabBar 双方言收编；importance 标签走 locale 高/中/低） */}
              <ToggleGroup
                variant="filter"
                value={[importanceFilter]}
                onValueChange={(v) => setImportanceFilter(v[0] ?? "all")}
                aria-label={getString("tracking-events-importance")}
              >
                <ToggleGroupItem value="all">
                  {getString("tracking-events-filter-all")}
                </ToggleGroupItem>
                {IMPORTANCE_OPTIONS.map((k) => (
                  <ToggleGroupItem key={k} value={k}>
                    {getString(`tracking-events-importance-${k}`)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <ToggleGroup
                variant="filter"
                value={[readFilter]}
                onValueChange={(v) => setReadFilter((v[0] ?? "all") as "all" | "unread" | "read")}
                aria-label={getString("tracking-events-filter-unread")}
              >
                <ToggleGroupItem value="all">
                  {getString("tracking-events-filter-all")}
                </ToggleGroupItem>
                <ToggleGroupItem value="unread">
                  {getString("tracking-events-filter-unread")}
                </ToggleGroupItem>
                <ToggleGroupItem value="read">
                  {getString("tracking-events-filter-read")}
                </ToggleGroupItem>
              </ToggleGroup>
              {unreadCount > 0 && (
                <Button variant="ghost" size="sm" onClick={handleMarkAllRead}>
                  {getString("tracking-events-mark-all-read")}
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {/* 实体筛选提示条：过滤态必须可见（尤其该实体 0 事件时，
          否则用户不知道列表为何是空的）。去盒化：品牌红文字 chip + ghost 清除。 */}
      {focusEntityId != null && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="hub-status" data-tone="brand">
            <span className="hub-status-dot" aria-hidden="true" />
            {getString("tracking-events-filtered-by", {
              args: { name: focusEntityName ?? String(focusEntityId) },
            })}
          </span>
          <Button variant="ghost" size="sm" onClick={onClearFocus}>
            {getString("tracking-events-show-all")}
          </Button>
        </div>
      )}

      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {loading ? (
        <EmptyState icon={<Spinner size={16} />} busy />
      ) : events.length === 0 ? (
        <EmptyState
          title={getString("tracking-events-empty-title")}
          desc={getString("tracking-events-empty-desc")}
        />
      ) : (
        /* v1.43 无盒分节试点（§22.2）：列表不装箱 */
        <ul className="hub-tracking-events-list">
          {filteredEvents.map((evt) => {
            const detailText = formatEventDetail(evt.detail);
            return (
              <li
                key={evt.id}
                className={`hub-tracking-event-item${evt.read ? "" : " is-unread"}`}
              >
                <div className="hub-tracking-event-main">
                  {!evt.read && (
                    <span
                      className="hub-tracking-event-dot"
                      aria-hidden="true"
                    />
                  )}
                  <div className="hub-tracking-event-content">
                    <div className="hub-tracking-event-summary">
                      {evt.summary}
                    </div>
                    {detailText && (
                      <div className="hub-tracking-event-detail break-words">
                        {detailText}
                      </div>
                    )}
                    {/* 批量论文载荷：新发文 / 新引用（detail.papers，最多 5 条） */}
                    {Array.isArray(evt.detail?.papers) &&
                      (evt.detail.papers as any[]).length > 0 && (
                        <ul className="hub-tracking-event-papers">
                          {(evt.detail.papers as any[]).map((p, i) => {
                            const label = `${p.title}${p.year ? ` (${p.year})` : ""}`;
                            return (
                              <li key={i}>
                                {typeof p.url === "string" &&
                                /^https?:\/\//.test(p.url) ? (
                                  <a
                                    href={p.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="hub-tracking-event-paper"
                                  >
                                    {label}
                                  </a>
                                ) : (
                                  <span className="hub-tracking-event-paper">
                                    {label}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    <div className="hub-tracking-event-meta">
                      {/* 事件类型 = 色点 + 文字（去盒化；语义色点按重要度） */}
                      <span
                        className="hub-status"
                        data-tone={IMPORTANCE_TONE[evt.importance]}
                      >
                        <span
                          className="hub-status-dot"
                          aria-hidden="true"
                        />
                        {getString(`tracking-change-type-${evt.changeType}`)}
                      </span>
                      <span className="hub-tracking-event-time">
                        {formatDate(evt.detectedAt)}
                      </span>
                    </div>
                  </div>
                </div>
                {!evt.read && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleMarkRead(evt.id)}
                    tooltip={getString("tracking-events-mark-read")}
                  >
                    {getString("tracking-events-mark-read")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {hasMore && (
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={loadMore}
            loading={loadingMore}
          >
            {getString("tracking-events-load-more")}
          </Button>
        </div>
      )}
    </div>
  );
};
