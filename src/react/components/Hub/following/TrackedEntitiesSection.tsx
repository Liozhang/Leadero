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
import { getString } from "../../../utils/locale";
import {
  unifiedTrack,
  type UnifiedEntity,
} from "../../../utils/trackingBridge";
import { toErrorMessage } from "../../../utils/error";
import { formatDate } from "../../../utils/format";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  UserIconSvg,
  BookIconSvg,
  GlobeIconSvg,
  FileTextIconSvg,
  TagIconSvg,
  RssIconSvg,
} from "../../../utils/icons";
import Button from "@/components/ui/button";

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
  arxiv: "tracking-source-arxiv",
  semantic_scholar: "tracking-source-semantic-scholar",
  semantic_scholar_citations: "tracking-source-citations",
  patent: "tracking-source-patent",
  rss: "tracking-source-rss",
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
  onFocusEvents?: (entityId: number | null) => void;
}> = ({ isActive = true, onFocusEvents }) => {
  const [entities, setEntities] = useState<UnifiedEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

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
        toast.success(
          getString("tracking-entities-check-sent", { args: { name } }),
        );
        // Check Now 后跳 events tab 看结果（旧代码 fire-and-forget 无反馈链路）
        onFocusEvents?.(entityId);
      } catch (e: unknown) {
        toast.error(toErrorMessage(e));
      }
    },
    [toast, onFocusEvents],
  );

  const groups = useMemo(() => groupByKind(entities), [entities]);
  const totalCount = entities.length;

  return (
    <div className="hub-tracking-entities-section">
      <div className="hub-tracking-entities-header">
        <span className="hub-tracking-entities-title">
          {getString("tracking-entities-title")}
          {totalCount > 0 && (
            <Badge tone="neutral" size="sm">
              {totalCount}
            </Badge>
          )}
        </span>
      </div>

      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {loading ? (
        <div className="hub-settings-empty-line">
          {getString("tracking-entities-loading")}
        </div>
      ) : entities.length === 0 ? (
        <EmptyState
          title={getString("tracking-entities-empty-title")}
          desc={getString("tracking-entities-empty-desc")}
        />
      ) : (
        <div className="hub-tracking-entities-groups">
          {groups.map((group) => {
            const GroupIcon = group.icon;
            return (
              <div className="hub-tracking-entity-group" key={group.kind}>
                <div className="hub-tracking-entity-group-label">
                  <GroupIcon className="hub-tracking-entity-group-icon" />
                  <span>{getString(group.labelKey)}</span>
                  <Badge tone="neutral" size="sm">
                    {group.items.length}
                  </Badge>
                </div>
                <ul className="hub-tracking-entity-list hub-card">
                  {group.items.map((entity) => {
                    const enabledStrategies = (entity.strategies ?? []).filter(
                      (s: any) => s.enabled,
                    );
                    return (
                      <li key={entity.id} className="hub-tracking-entity-item">
                        <div
                          className="hub-tracking-entity-main"
                          role="button"
                          tabIndex={0}
                          style={{ cursor: "pointer" }}
                          title={getString("tracking-tab-events")}
                          onClick={() => onFocusEvents?.(entity.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onFocusEvents?.(entity.id);
                            }
                          }}
                        >
                          <div className="hub-tracking-entity-name">
                            {entity.name}
                          </div>
                          <div className="hub-tracking-entity-meta">
                            {enabledStrategies.map((s: any, i: number) => {
                              const srcKey =
                                SOURCE_LABEL[s.source] ??
                                "tracking-source-other";
                              return (
                                <Badge
                                  key={`${s.source}-${i}`}
                                  tone={
                                    s.source === "semantic_scholar_citations"
                                      ? "brand"
                                      : "neutral"
                                  }
                                  size="sm"
                                  title={s.identifier}
                                >
                                  {getString(srcKey)}
                                </Badge>
                              );
                            })}
                            {entity.lastActiveAt && (
                              <span className="hub-tracking-entity-time">
                                {formatDate(entity.lastActiveAt)}
                              </span>
                            )}
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCheckNow(entity.id, entity.name)}
                          tooltip={getString("tracking-entities-check-now")}
                        >
                          {getString("tracking-entities-check-now")}
                        </Button>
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
