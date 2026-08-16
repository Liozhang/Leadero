/**
 * HomePane — Hub 落地仪表盘（hub-redesign.html 形态，2026-08-16 重设计）。
 *
 * 布局：透明页头 → 4 等分统计卡 → 快捷操作（无框 ghost 行）→ 需要关注 +
 * 配置就绪（双列单卡）→ 最近动态 → 任务面板 → 写作助手。
 * 所有数字有后端字段支撑（hub.getHomeStats）；最近动态由
 * research.listSessions + unifiedTracking.getEvents 前端合并（零后端改动）。
 *
 * @module react/components/Hub/HomePane
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  Database,
  Brain,
  FlaskConical,
  Rss,
  ChevronRight,
  FileText,
} from "lucide-react";
import type { HubFunc } from "./hubTypes";
import { getString, formatRelativeTime } from "../../utils/locale";
import { hubRequest } from "../../utils/hubBridge";
import { useToast } from "@/components/ui/Toast";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/button";
import Badge from "@/components/ui/Badge";
import { useHubResource } from "../../hooks/useHubResource";
import { formatCount } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import {
  SearchIconSvg,
  LayersIconSvg,
  QuoteIconSvg,
  PencilIconSvg,
  SparklesIconSvg,
  HomeIconSvg,
  NetworkIconSvg,
} from "../../utils/icons";
import type { FluentMessageId } from "../../../../typings/i10n";
import { TaskContextPanel } from "./TaskContextPanel";
import { focusSettingsSection } from "./settingsNavigation";
import { ICON } from "../../utils/iconSizes";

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
  { func: "workspace", labelKey: "hub-tab-workspace", icon: SparklesIconSvg },
  { func: "graph", labelKey: "hub-tab-graph", icon: NetworkIconSvg },
  { func: "search", labelKey: "hub-tab-search", icon: SearchIconSvg },
  { func: "research", labelKey: "hub-tab-research", icon: FlaskConicalIcon },
  { func: "following", labelKey: "hub-tab-following", icon: Rss },
];

/**
 * 写作与分析助手 — 把 Chat 里的 preset agent（C2/D2/D3）暴露为 Hub 行动入口。
 * 点击后带预填 prompt + soulId 打开 Chat，直达对应专家。
 */
interface AssistantAction {
  soulId: string;
  labelKey: FluentMessageId;
  descKey: FluentMessageId;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  promptKey: FluentMessageId;
}

const ASSISTANT_ACTIONS: AssistantAction[] = [
  {
    soulId: "synthesis-agent",
    labelKey: "hub-assistant-synthesis",
    descKey: "hub-assistant-synthesis-desc",
    icon: LayersIconSvg,
    promptKey: "hub-assistant-synthesis-prompt",
  },
  {
    soulId: "rebuttal-strategist",
    labelKey: "hub-assistant-rebuttal",
    descKey: "hub-assistant-rebuttal-desc",
    icon: QuoteIconSvg,
    promptKey: "hub-assistant-rebuttal-prompt",
  },
  {
    soulId: "writing-coach",
    labelKey: "hub-assistant-writing",
    descKey: "hub-assistant-writing-desc",
    icon: PencilIconSvg,
    promptKey: "hub-assistant-writing-prompt",
  },
];

// lucide 直用（QUICK_ACTIONS 的 FlaskConical/Rss 需要与 SVGProps 兼容的组件类型）
function FlaskConicalIcon(props: React.SVGProps<SVGSVGElement>) {
  return <FlaskConical aria-hidden="true" {...props} />;
}

export interface HomePaneProps {
  isActive?: boolean;
  onSwitchFunc?: (func: HubFunc) => void;
}

/** Feature id → label key for the readiness checklist. */
const READINESS_LABELS: Record<string, string> = {
  chat: "hub-readiness-feature-chat",
  agent: "hub-readiness-feature-agent",
  translation: "hub-readiness-feature-translation",
  research: "hub-readiness-feature-research",
  brain: "hub-readiness-feature-brain",
  embedding: "hub-readiness-feature-embedding",
  pdfParse: "hub-readiness-feature-pdf-parse",
};

interface ReadinessItem {
  feature: string;
  ready: boolean;
  missing?: Array<{ prefKey: string; reasonKey: string; hubSection: string }>;
}

/**
 * Setup checklist — 单卡 + divider 行（hub-redesign 形态）。只列未就绪项，
 * 全绿自动隐藏；每行携带"去配置"深链（focusSettingsSection）。
 */
function ReadinessCard({
  onSwitchFunc,
}: {
  onSwitchFunc?: (func: HubFunc) => void;
}): React.ReactElement | null {
  const [items, setItems] = useState<ReadinessItem[] | null>(null);
  // UX-L15：RPC 失败时不再静默吞掉整张清单——新用户将完全失去配置指引。
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await hubRequest<ReadinessItem[]>("settings.readiness");
        if (!cancelled) setItems(res ?? []);
      } catch {
        if (!cancelled) {
          setItems([]);
          setLoadFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!items) return null;
  if (loadFailed) {
    return (
      <section className="hub-home-section">
        <h2 className="hub-home-section-title">
          {getString("hub-readiness-title")}
        </h2>
        <p className="hub-home-section-desc hub-home-readiness-error">
          {getString("ux3-settings-readiness-load-failed")}
        </p>
      </section>
    );
  }
  const pending = items.filter((r) => !r.ready);
  if (pending.length === 0) return null;

  return (
    <section className="hub-home-section">
      <h2 className="hub-home-section-title">
        {getString("hub-readiness-title")}
      </h2>
      <p className="hub-home-section-desc">{getString("hub-readiness-sub")}</p>
      <div className="hub-home-card">
        {pending.map((r, idx) => {
          // 深链到第一个缺失步骤指向的分区（MissingStep.hubSection）。
          const target = r.missing?.[0]?.hubSection ?? "ai-models";
          const firstReason = r.missing?.[0]?.reasonKey;
          return (
            <div
              key={r.feature}
              className={`hub-home-ready-row${idx > 0 ? " has-divider" : ""}`}
            >
              <div className="hub-home-ready-square" aria-hidden="true" />
              <div className="hub-home-ready-main">
                <span className="hub-home-ready-label">
                  {getString(
                    READINESS_LABELS[r.feature] ?? "hub-readiness-title",
                  )}
                </span>
                {firstReason && (
                  <span className="hub-home-ready-reason">
                    {getString(firstReason)}
                  </span>
                )}
              </div>
              <Button
                variant="default"
                size="sm"
                onClick={() => {
                  onSwitchFunc?.("settings");
                  focusSettingsSection(target);
                }}
              >
                {getString("hub-readiness-fix")}
              </Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** 最近动态行（前端合并 research 会话 + 关注事件，按时间倒序取前 5） */
interface ActivityItem {
  key: string;
  ts: number;
  icon: React.ReactNode;
  text: string;
}

interface ResearchSessionLite {
  id?: string;
  status?: string;
  topicName?: string;
  createdAt?: number;
  updatedAt?: number;
}

const RESEARCH_STATUS_LABEL: Record<string, FluentMessageId> = {
  running: "research-status-running",
  executing: "research-status-running",
  planning: "research-status-running",
  responding: "research-status-running",
  completed: "research-status-completed",
  failed: "research-status-failed",
  cancelled: "research-status-cancelled",
  paused: "research-status-running",
};

function HomeActivity({ isActive }: { isActive: boolean }): React.ReactElement {
  const { data: sessions } = useHubResource<ResearchSessionLite[]>(
    "research.listSessions",
    { isActive, timeoutMs: 6000 },
  );
  const { data: events } = useHubResource<{
    items: Array<{
      id: string;
      summary: string;
      detectedAt: number;
    }>;
  }>("unifiedTracking.getEvents", {
    payload: { limit: 3 },
    isActive,
    timeoutMs: 6000,
  });

  const items = useMemo<ActivityItem[]>(() => {
    const list: ActivityItem[] = [];
    (sessions ?? []).slice(0, 3).forEach((s, i) => {
      const topic = s.topicName?.trim();
      const statusKey = RESEARCH_STATUS_LABEL[s.status ?? ""];
      list.push({
        key: `research-${s.id ?? i}`,
        ts: s.updatedAt ?? s.createdAt ?? 0,
        icon: (
          <FlaskConical aria-hidden="true" className="hub-home-activity-icon" />
        ),
        text: topic
          ? `${topic} · ${getString(statusKey ?? "hub-tab-research")}`
          : getString("hub-tab-research"),
      });
    });
    (events?.items ?? []).slice(0, 3).forEach((e) => {
      if (!e.summary) return;
      list.push({
        key: `event-${e.id}`,
        ts: e.detectedAt,
        icon: (
          <FileText aria-hidden="true" className="hub-home-activity-icon" />
        ),
        text: e.summary,
      });
    });
    return list
      .filter((x) => x.ts > 0)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 5);
  }, [sessions, events]);

  if (items.length === 0) {
    return (
      <p className="hub-home-activity-empty">
        {getString("hub-home-activity-empty")}
      </p>
    );
  }
  return (
    <div className="hub-home-card">
      {items.map((it, idx) => (
        <div
          key={it.key}
          className={`hub-home-activity-row${idx > 0 ? " has-divider" : ""}`}
        >
          {it.icon}
          <span className="hub-home-activity-text">{it.text}</span>
          <span className="hub-home-activity-time">
            {formatRelativeTime(it.ts)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function HomePane({
  isActive = true,
  onSwitchFunc,
}: HomePaneProps): React.ReactElement {
  const toast = useToast();
  // useHubResource: 统一的 fetch/loading/error/stale-guard/refresh-on-activate。
  const {
    data: stats,
    loading,
    error,
  } = useHubResource<HomeStats>("hub.getHomeStats", {
    isActive,
    timeoutMs: 6000,
  });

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

  // 启动一个写作/分析助手：带预填 prompt + soulId 打开 Chat，直达对应专家。
  const launchAssistant = useMemo(
    () => async (action: AssistantAction) => {
      try {
        await hubRequest("chat.open", {
          soulId: action.soulId,
          initialPrompt: getString(action.promptKey),
        });
      } catch (e: unknown) {
        toast.error(
          toErrorMessage(e) || getString("hub-assistant-launch-failed"),
        );
      }
    },
    [toast],
  );

  // 全零判断：库为空 / 无概念 / 无运行 / 无关注域时，用 EmptyState 引导新用户，
  // 而非渲染 4 张值为 0 的统计卡（视觉信息密度为零、无引导价值）。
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
      {/* 页头：透明 page-header（无卡片） */}
      <section className="hub-home-header">
        <h1 className="hub-home-title">{getString("hub-home-welcome")}</h1>
        <p className="hub-home-sub">{getString("hub-home-welcome-sub")}</p>
      </section>

      {/* 统计卡：4 等分网格，副行带环比/警示 */}
      {isEmpty ? (
        <section className="hub-home-section">
          <EmptyState
            icon={<HomeIconSvg size={ICON.xl} />}
            title={getString("hub-home-empty-title")}
            desc={getString("hub-home-empty-desc")}
          />
        </section>
      ) : (
        <section className="hub-home-section">
          <h2 className="hub-home-section-title">
            {getString("hub-home-stats-title")}
          </h2>
          <p className="hub-home-section-desc">
            {getString("hub-home-stats-desc")}
          </p>
          {loading ? (
            <div className="hub-home-stats">
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </div>
          ) : (
            <div className="hub-home-stats">
              <StatCard
                icon={<Database aria-hidden="true" />}
                label={getString("hub-home-stat-papers")}
                value={stats?.totalPapers ?? 0}
                sub={
                  stats && stats.processedThisWeek > 0
                    ? getString("hub-home-week-plus", {
                        count: String(stats.processedThisWeek),
                      })
                    : undefined
                }
                subTone="success"
              />
              <StatCard
                icon={<Brain aria-hidden="true" />}
                label={getString("hub-home-stat-concepts")}
                value={stats?.totalConcepts ?? 0}
                sub={
                  stats && stats.recentNewConcepts > 0
                    ? getString("hub-home-week-plus", {
                        count: String(stats.recentNewConcepts),
                      })
                    : undefined
                }
                subTone="success"
              />
              <StatCard
                icon={<FlaskConical aria-hidden="true" />}
                label={getString("hub-home-stat-runs")}
                value={stats?.activeResearchRuns ?? 0}
                sub={getString("hub-home-stat-runs-sub")}
              />
              <StatCard
                icon={<Rss aria-hidden="true" />}
                label={getString("hub-home-stat-domains")}
                value={stats?.trackedDomainsCount ?? 0}
                sub={
                  stats && stats.staleDomainsCount > 0
                    ? getString("hub-home-stat-domains-stale", {
                        count: String(stats.staleDomainsCount),
                      })
                    : getString("hub-home-stat-domains-fresh")
                }
                subTone={
                  stats && stats.staleDomainsCount > 0 ? "warning" : undefined
                }
              />
            </div>
          )}
        </section>
      )}

      {/* 快捷操作：无框 ghost 行 */}
      <section className="hub-home-section">
        <h2 className="hub-home-section-title">
          {getString("hub-home-quick-actions")}
        </h2>
        <div className="hub-home-quickactions">
          {QUICK_ACTIONS.map((qa) => {
            const Icon = qa.icon;
            return (
              <Button
                key={qa.func}
                variant="ghost"
                size="sm"
                className="hub-home-qa"
                onClick={() => onSwitchFunc?.(qa.func)}
              >
                <Icon className="hub-home-action-icon" />
                <span className="hub-home-action-label">
                  {getString(qa.labelKey)}
                </span>
              </Button>
            );
          })}
        </div>
      </section>

      {error && <ErrorBanner message={error} />}

      {/* 需要关注 + 配置就绪：双列单卡（两块内部各自判空，全空时容器无高度） */}
      <div className="hub-home-duo">
        {!loading && focusItems.length > 0 && (
          <section className="hub-home-section">
            <h2 className="hub-home-section-title">
              {getString("hub-home-focus-title")}
            </h2>
            <div className="hub-home-card">
              {focusItems.map((it, idx) => (
                <Button
                  key={it.key}
                  variant="ghost"
                  className={`hub-home-focus-row${idx > 0 ? " has-divider" : ""}`}
                  onClick={it.onClick}
                >
                  <Badge tone={it.tone}>{formatCount(it.count)}</Badge>
                  <span className="hub-home-focus-label">
                    {getString(it.labelKey)}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="hub-home-focus-chevron"
                  />
                </Button>
              ))}
            </div>
          </section>
        )}
        <ReadinessCard onSwitchFunc={onSwitchFunc} />
      </div>

      {/* 最近动态：research 会话 + 关注事件合并 */}
      <section className="hub-home-section">
        <h2 className="hub-home-section-title">
          {getString("hub-home-activity")}
        </h2>
        <HomeActivity isActive={isActive} />
      </section>

      {/* Research contexts (X3) — lightweight task bundles */}
      <section className="hub-home-section">
        <TaskContextPanel />
      </section>

      {/* 写作与分析助手（C2/D2/D3）— 无框 ghost 行 */}
      <section className="hub-home-section">
        <h2 className="hub-home-section-title">
          {getString("hub-home-assistants")}
        </h2>
        <div className="hub-home-quickactions">
          {ASSISTANT_ACTIONS.map((aa) => {
            const Icon = aa.icon;
            return (
              <Button
                key={aa.soulId}
                variant="ghost"
                size="sm"
                className="hub-home-qa"
                onClick={() => launchAssistant(aa)}
                tooltip={getString(aa.descKey)}
              >
                <Icon className="hub-home-action-icon" />
                <span className="hub-home-action-label">
                  {getString(aa.labelKey)}
                </span>
              </Button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** 统计卡：标签 + 右上图标 + 大数值 + 副行（环比/警示） */
function StatCard({
  icon,
  label,
  value,
  sub,
  subTone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub?: string;
  subTone?: "success" | "warning";
}): React.ReactElement {
  return (
    <div className="hub-home-stat">
      <div className="hub-home-stat-top">
        <span className="hub-home-stat-label">{label}</span>
        <span className="hub-home-stat-icon">{icon}</span>
      </div>
      <div className="hub-home-stat-value">{formatCount(value)}</div>
      {sub && (
        <div className={`hub-home-stat-sub${subTone ? ` is-${subTone}` : ""}`}>
          {sub}
        </div>
      )}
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
