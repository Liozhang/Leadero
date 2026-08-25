/**
 * TrackedEntitiesSection — 追踪对象清单（修复 E3 可见性缺口）。
 *
 * 统一追踪系统的事件流（TrackingEventsSection）展示"发生了什么变化"，但用户
 * 看不到"我在追踪哪些实体"——哪个是学者、哪个是论文（监控引用）、哪个是网页。
 * 本组件补上这个可见性出口：列出所有追踪实体，按 kind 分组，显示追踪源类型。
 *
 * 引用追踪（E3）的后端已完整：paper entity 经 resolveEntity 自动挂上
 * semantic_scholar_citations 策略 → CitationBackend 检测 citationCount delta →
 * 事件流入 feed。但用户此前无法看到"哪些论文在被监控引用"——本组件解决了这点。
 *
 * @module react/components/Hub/following/TrackedEntitiesSection
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ICON } from "../../../utils/iconSizes";
import { getString } from "../../../utils/locale";
import {
  unifiedTrack,
  type UnifiedEntity,
} from "../../../utils/trackingBridge";
import { toErrorMessage } from "../../../utils/error";
import { formatDate } from "../../../utils/format";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import SectionHeader from "@/components/ui/SectionHeader";
import { Spinner } from "@/components/ui/Spinner";
import { zoteroNotify } from "@/utils/zoteroNotification";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  UserIconSvg,
  BookIconSvg,
  GlobeIconSvg,
  FileTextIconSvg,
  TagIconSvg,
  RssIconSvg,
  PlusIconSvg,
  PauseIconSvg,
  PlayIconSvg,
  TrashIconSvg,
} from "../../../utils/icons";
import Button from "@/components/ui/button";
import { AddTrackerDialog } from "./AddTrackerDialog";

/** kind → 图标 + 本地化标签 key 映射。 */
const KIND_META: Record<
  string,
  { icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; labelKey: string }
> = {
  person: { icon: UserIconSvg, labelKey: "tracking-kind-person" },
  organization: { icon: GlobeIconSvg, labelKey: "tracking-kind-organization" },
  venue: { icon: BookIconSvg, labelKey: "tracking-kind-venue" },
  work: { icon: FileTextIconSvg, labelKey: "tracking-kind-work" },
  item: { icon: FileTextIconSvg, labelKey: "tracking-kind-item" },
  topic: { icon: TagIconSvg, labelKey: "tracking-kind-topic" },
  custom: { icon: TagIconSvg, labelKey: "tracking-kind-custom" },
  method: { icon: TagIconSvg, labelKey: "tracking-kind-method" },
};

const DEFAULT_META = { icon: RssIconSvg, labelKey: "tracking-kind-other" };

/** 追踪源 → 本地化标签 key。 */
const SOURCE_LABEL: Record<string, string> = {
  url: "tracking-source-url",
  github: "tracking-source-github",
  orcid: "tracking-source-orcid",
  openalex_author: "tracking-source-openalex-author",
  openalex_institution: "tracking-source-openalex-institution",
  openalex_venue: "tracking-source-openalex-venue",
  arxiv: "tracking-source-arxiv",
  semantic_scholar: "tracking-source-semantic-scholar",
  semantic_scholar_citations: "tracking-source-citations",
  patent: "tracking-source-patent",
  rss: "tracking-source-rss",
  pypi: "tracking-source-pypi",
  huggingface: "tracking-source-huggingface",
  clinicaltrials: "tracking-source-clinicaltrials",
  library_watch: "tracking-source-library-watch",
  custom: "tracking-source-custom",
  llm: "tracking-source-llm",
};

/** 按 kind 分组（保持 KIND_META 定义顺序；未知 kind 归"其他"）。 */
function groupByKind(entities: UnifiedEntity[]): {
  kind: string;
  labelKey: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  items: UnifiedEntity[];
}[] {
  const map = new Map<string, UnifiedEntity[]>();
  for (const e of entities) {
    const arr = map.get(e.kind) ?? [];
    arr.push(e);
    map.set(e.kind, arr);
  }
  const groups: {
    kind: string;
    labelKey: string;
    icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
    items: UnifiedEntity[];
  }[] = [];
  for (const kind of Object.keys(KIND_META)) {
    const items = map.get(kind);
    if (items && items.length) {
      const meta = KIND_META[kind];
      groups.push({ kind, labelKey: meta.labelKey, icon: meta.icon, items });
    }
  }
  // 未知 kind
  for (const [kind, items] of map) {
    if (!KIND_META[kind] && items.length) {
      groups.push({
        kind,
        labelKey: DEFAULT_META.labelKey,
        icon: DEFAULT_META.icon,
        items,
      });
    }
  }
  return groups;
}

export const TrackedEntitiesSection: React.FC<{
  isActive?: boolean;
  onFocusEvents?: (entityId: number | null, name?: string) => void;
}> = ({ isActive = true, onFocusEvents }) => {
  const [entities, setEntities] = useState<UnifiedEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const confirm = useConfirm();

  // Only show the loading spinner on the very first mount. Keep-alive
  // re-activations silently refresh in the background when data already exists.
  const initialMountRef = useRef(true);

  const refresh = useCallback(async () => {
    if (initialMountRef.current) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await unifiedTrack.getEntities();
      setEntities(res?.items ?? []);
    } catch (e: unknown) {
      setError(toErrorMessage(e, getString("tracking-entities-load-failed")));
    } finally {
      if (initialMountRef.current) initialMountRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (isActive) refresh();
  }, [isActive, refresh]);

  const handleCheckNow = useCallback(
    async (entityId: number, name: string) => {
      try {
        await unifiedTrack.checkNow(entityId);
        zoteroNotify(
          getString("tracking-entities-check-sent", { args: { name } }),
        );
        onFocusEvents?.(entityId, name);
      } catch (e: unknown) {
        zoteroNotify(toErrorMessage(e));
      }
    },
    [onFocusEvents],
  );

  const handleTogglePause = useCallback(
    async (entity: UnifiedEntity) => {
      const paused = entity.status === "paused";
      try {
        await unifiedTrack.setEntityStatus(
          entity.id,
          paused ? "active" : "paused",
        );
        zoteroNotify(
          getString(paused ? "tracker-resumed" : "tracker-paused", {
            args: { name: entity.name },
          }),
        );
        await refresh();
      } catch (e: unknown) {
        zoteroNotify(toErrorMessage(e));
      }
    },
    [refresh],
  );

  const handleDelete = useCallback(
    async (entity: UnifiedEntity) => {
      const ok = await confirm({
        title: getString("tracker-confirm-delete", {
          args: { name: entity.name },
        }),
        message: getString("tracker-confirm-delete-message"),
        danger: true,
      });
      if (!ok) return;
      try {
        await unifiedTrack.deleteTracker(entity.id);
        zoteroNotify(
          getString("tracker-deleted", { args: { name: entity.name } }),
        );
        await refresh();
      } catch (e: unknown) {
        zoteroNotify(toErrorMessage(e, getString("tracker-delete-failed")));
      }
    },
    [confirm, refresh],
  );

  /** 卸载单条策略（≥2 条时可用；最后一条走删除，避免实体变成不可见孤儿）。 */
  const handleUntrackSource = useCallback(
    async (entity: UnifiedEntity, strategyId: string, sourceLabel: string) => {
      try {
        await unifiedTrack.untrackEntity(entity.id, strategyId);
        zoteroNotify(
          getString("tracker-source-removed", {
            args: { source: sourceLabel },
          }),
        );
        await refresh();
      } catch (e: unknown) {
        zoteroNotify(toErrorMessage(e));
      }
    },
    [refresh],
  );

  const groups = useMemo(() => groupByKind(entities), [entities]);
  const totalCount = entities.length;

  return (
    <div className="hub-tracking-entities-section">
      <SectionHeader
        level="overline"
        className="items-center gap-[var(--space-2)]"
        title={
          <>
            {getString("tracking-entities-title")}
            {totalCount > 0 && (
              <span className="hub-section-count">{totalCount}</span>
            )}
          </>
        }
        action={
          // 全页唯一黑色实心主按钮（单色制：一个主动作一个黑按钮）
          <Button variant="default" size="sm" onClick={() => setAddOpen(true)}>
            <PlusIconSvg size={ICON.sm} aria-hidden="true" />
            {getString("tracker-add-title")}
          </Button>
        }
      />
      <AddTrackerDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={() => void refresh()}
      />

      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {loading ? (
        <EmptyState icon={<Spinner size={16} />} busy />
      ) : entities.length === 0 ? (
        /* v1.63 视觉审计批：原 EmptyState（p-8+两行文字 ≈ 130px 居中块）在
           稀疏页里放大成"坑洞"——压成单行左对齐提示条（标题主 + 描述次），
           与节头 Add 按钮同屏不再拉断垂直节奏。 */
        <div className="hub-empty-slim" role="status">
          <span className="hub-empty-slim-title">
            {getString("tracking-entities-empty-title")}
          </span>
          <span className="hub-empty-slim-desc">
            {getString("tracking-entities-empty-desc")}
          </span>
        </div>
      ) : (
        <div className="hub-tracking-entities-groups">
          {groups.map((group) => {
            const GroupIcon = group.icon;
            return (
              <div className="hub-tracking-entity-group" key={group.kind}>
                <div className="hub-tracking-entity-group-label">
                  <GroupIcon className="hub-tracking-entity-group-icon" />
                  <span>{getString(group.labelKey)}</span>
                  <span className="hub-section-count">
                    {group.items.length}
                  </span>
                </div>
                {/* v1.43 无盒分节试点（§22.2）：列表不装箱 */}
                <ul className="hub-tracking-entity-list">
                  {group.items.map((entity) => {
                    const enabledStrategies = (entity.strategies ?? []).filter(
                      (s: any) => s.enabled,
                    );
                    const isPaused = entity.status === "paused";
                    return (
                      <li key={entity.id} className="hub-tracking-entity-item">
                        {/* 信息列：名字按钮（点=看事件）+ 策略徽章行（点=卸载）。
                            拆开避免 button 嵌 button 的非法结构。 */}
                        <div className="hub-tracking-entity-info">
                          {/* eslint-disable-next-line no-restricted-syntax -- 立法豁免：与 check-ui-adoption ALLOWED_RAW 同步 */}
                          <button
                            className="hub-tracking-entity-main"
                            title={getString("tracking-tab-events")}
                            aria-label={getString("tracking-tab-events")}
                            onClick={() =>
                              onFocusEvents?.(entity.id, entity.name)
                            }
                          >
                            <div className="hub-tracking-entity-name">
                              {entity.name}
                            </div>
                            <div className="hub-tracking-entity-time-row">
                              {isPaused && (
                                <span className="hub-status" data-tone="inactive">
                                  <span
                                    className="hub-status-dot"
                                    aria-hidden="true"
                                  />
                                  {getString("tracker-state-paused")}
                                </span>
                              )}
                              {entity.lastActiveAt && (
                                <span className="hub-tracking-entity-time">
                                  {formatDate(entity.lastActiveAt)}
                                </span>
                              )}
                            </div>
                          </button>
                          <div className="hub-tracking-entity-meta">
                            {enabledStrategies.map((s: any, i: number) => {
                              const srcKey =
                                SOURCE_LABEL[s.source] ??
                                "tracking-source-other";
                              const sourceLabel = getString(srcKey);
                              const canUntrack = enabledStrategies.length > 1;
                              return (
                                <Button
                                  key={`${s.source}-${i}`}
                                  variant="ghost"
                                  size="sm"
                                  className="hub-tracking-source-badge"
                                  disabled={!canUntrack}
                                  tooltip={
                                    canUntrack
                                      ? getString("tracker-untrack-source", {
                                          args: { source: sourceLabel },
                                        })
                                      : undefined
                                  }
                                  ariaLabel={
                                    canUntrack
                                      ? getString("tracker-untrack-source", {
                                          args: { source: sourceLabel },
                                        })
                                      : sourceLabel
                                  }
                                  onClick={() =>
                                    canUntrack &&
                                    handleUntrackSource(
                                      entity,
                                      s.id,
                                      sourceLabel,
                                    )
                                  }
                                >
                                  {/* 策略源 = 幽灵文字（去盒化；引文监控源用品牌红文字区分） */}
                                  {sourceLabel}
                                </Button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="hub-tracking-entity-actions">
                          {/* 行内动作 = ghost（安静化：边框只留给主按钮） */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              handleCheckNow(entity.id, entity.name)
                            }
                            tooltip={getString("tracking-entities-check-now")}
                          >
                            {getString("tracking-entities-check-now")}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            ariaLabel={
                              isPaused
                                ? getString("tracker-resume")
                                : getString("tracker-pause")
                            }
                            tooltip={
                              isPaused
                                ? getString("tracker-resume")
                                : getString("tracker-pause")
                            }
                            onClick={() => handleTogglePause(entity)}
                          >
                            {isPaused ? (
                              <PlayIconSvg aria-hidden="true" />
                            ) : (
                              <PauseIconSvg aria-hidden="true" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            ariaLabel={getString("tracker-delete")}
                            tooltip={getString("tracker-delete")}
                            onClick={() => handleDelete(entity)}
                          >
                            <TrashIconSvg aria-hidden="true" />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
