/**
 * HomePane — Hub 落地仪表盘（hub-redesign.html 形态，2026-08-16 重设计）。
 *
 * 布局：透明页头 → 4 等分统计卡 → 需要关注 + 配置就绪（双列单卡）→ 最近动态 →
 * 任务面板 → 写作助手。节间以 §23.6 深档规则线分节（原型 .section + .section
 * 制式，2026-08-25 对齐：去盒批次拆掉了容器，须由节间线补位分组结构；
 * 同日原型对齐批节奏升级 = SECTION_STYLE 每节 py-6 + 节间线，首 56/节间 49/底 56）。
 * 所有数字有后端字段支撑（hub.getHomeStats）；最近动态由
 * research.listSessions + unifiedTracking.getEvents 前端合并（零后端改动）。
 *
 * @module react/components/Hub/HomePane
 */

import React, { useMemo } from "react";
import {
  CheckCircle2,
  ChevronRight,
  FileText,
  FlaskConical,
  MessagesSquare,
  XCircle,
} from "lucide-react";
import type { HubFunc } from "./hubTypes";
import { getString, formatRelativeTime } from "../../utils/locale";
import { hubRequest } from "../../utils/hubBridge";
import { useToast } from "@/components/ui/Toast";
import ErrorBanner from "@/components/ui/ErrorBanner";
import SectionHeader from "@/components/ui/SectionHeader";
import EmptyState from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Spinner } from "@/components/ui/Spinner";
import StatCard from "@/components/ui/stat-card";
import Button from "@/components/ui/button";
import {
  useHubResource,
  HUB_RESOURCE_TIMEOUT_MS,
} from "../../hooks/useHubResource";
import { formatCount } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import {
  LayersIconSvg,
  QuoteIconSvg,
  PencilIconSvg,
  HomeIconSvg,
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

interface FocusItem {
  key: string;
  show: boolean;
  count: number;
  labelKey: FluentMessageId;
  tone: "warning" | "info" | "success";
  onClick: () => void;
}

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

// P0 fix: inline payload objects cause useHubResource refresh to change
// reference every render → mount useEffect re-fires → infinite loop.
// Extract to module-level constant so the reference is stable.
const HOME_ACTIVITY_EVENTS_PAYLOAD = { limit: 3 } as const;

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

/* §23.6 两级线制·深档：节间以规则线代盒（原型 .section + .section 制式）。
 * 原型对齐批（2026-08-25）：节奏照原型 .section { padding-block: s6 }——
 * 每节上下 24px + 节间 1px 线（节间总空隙 49px）；首节无线（pt 保留，
 * 与容器 pt-8 组成 56px 顶部，同原型 .page padding s8）。 */
const SECTION_STYLE =
  "border-t border-[var(--hub-hairline)] py-[var(--space-6)] first:border-t-0 first:pt-0";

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
 *
 * 2026-08-25：数据上提 HomePane（useHubResource），本组件转纯展示——
 * 外层需据两列任一非空决定分节容器是否渲染，否则节间线会画在空容器上。
 */
function ReadinessCard({
  items,
  loadFailed,
  onRetry,
  onSwitchFunc,
}: {
  items: ReadinessItem[] | null;
  loadFailed: boolean;
  onRetry: () => void;
  onSwitchFunc?: (func: HubFunc) => void;
}): React.ReactElement | null {
  // UX-L15：RPC 失败时不再静默吞掉整张清单——新用户将完全失去配置指引。
  if (loadFailed) {
    return (
      <section className="flex flex-col gap-[var(--space-4)]">
        <SectionHeader title={getString("hub-readiness-title")} />
        <ErrorState
          message={getString("ux3-settings-readiness-load-failed")}
          onRetry={onRetry}
        />
      </section>
    );
  }
  if (!items) return null;
  const pending = items.filter((r) => !r.ready);
  if (pending.length === 0) return null;

  return (
    <section className="flex flex-col gap-[var(--space-4)]">
      <SectionHeader
        title={getString("hub-readiness-title")}
        desc={getString("hub-readiness-sub")}
      />
      <div>
        {pending.map((r, idx) => {
          // 深链到第一个缺失步骤指向的分区（MissingStep.hubSection）。
          const target = r.missing?.[0]?.hubSection ?? "ai-models";
          const firstReason = r.missing?.[0]?.reasonKey;
          return (
            <div
              key={r.feature}
              className={`flex items-center gap-[var(--space-3)] min-h-[var(--row-height-md)] py-[var(--space-2)] px-0${idx > 0 ? " border-t border-[var(--hub-row-divider)]" : ""}`}
            >
              <div
                className="w-[var(--space-8)] h-[var(--space-8)] rounded-[var(--radius-sharp)] border border-[var(--hub-hairline)] shrink-0"
                aria-hidden="true"
              />
              <div className="flex-1 min-w-0 flex flex-col gap-[var(--space-0-5)]">
                <span className="[font:var(--ui-font-meta)] text-[color:var(--text-primary)] overflow-hidden text-ellipsis whitespace-nowrap">
                  {getString(
                    READINESS_LABELS[r.feature] ?? "hub-readiness-title",
                  )}
                </span>
                {firstReason && (
                  <span className="[font:var(--ui-font-body)] text-[color:var(--text-tertiary)] overflow-hidden text-ellipsis whitespace-nowrap">
                    {getString(firstReason)}
                  </span>
                )}
              </div>
              <Button
                variant="ghost"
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
    { isActive, timeoutMs: HUB_RESOURCE_TIMEOUT_MS },
  );
  const { data: events } = useHubResource<{
    items: Array<{
      id: string;
      summary: string;
      detectedAt: number;
    }>;
  }>("unifiedTracking.getEvents", {
    payload: HOME_ACTIVITY_EVENTS_PAYLOAD,
    isActive,
    timeoutMs: HUB_RESOURCE_TIMEOUT_MS,
  });

  const items = useMemo<ActivityItem[]>(() => {
    const list: ActivityItem[] = [];
    (sessions ?? []).slice(0, 3).forEach((s, i) => {
      const topic = s.topicName?.trim();
      const statusKey = RESEARCH_STATUS_LABEL[s.status ?? ""];
      const isRunning = ["running", "executing", "planning", "responding"].includes(
        s.status ?? "",
      );
      const isCompleted = s.status === "completed";
      const isFailed = ["failed", "cancelled"].includes(s.status ?? "");
      list.push({
        key: `research-${s.id ?? i}`,
        ts: s.updatedAt ?? s.createdAt ?? 0,
        icon: isRunning ? (
          <Spinner size={14} className="shrink-0" />
        ) : isCompleted ? (
          <CheckCircle2
            aria-hidden="true"
            className="w-[var(--icon-base)] h-[var(--icon-base)] text-[color:var(--signal-green)] shrink-0"
          />
        ) : isFailed ? (
          <XCircle
            aria-hidden="true"
            className="w-[var(--icon-base)] h-[var(--icon-base)] text-[color:var(--signal-red)] shrink-0"
          />
        ) : (
          <FlaskConical
            aria-hidden="true"
            className="w-[var(--icon-base)] h-[var(--icon-base)] text-[color:var(--text-secondary)] shrink-0"
          />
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
          <FileText
            aria-hidden="true"
            className="w-[var(--icon-base)] h-[var(--icon-base)] text-[color:var(--text-secondary)] shrink-0"
          />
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
      <EmptyState
        className="usage-empty-compact"
        desc={getString("hub-home-activity-empty")}
      />
    );
  }
  return (
    <div>
      {items.map((it, idx) => (
        <div
          key={it.key}
          className={`flex items-center gap-[var(--space-3)] min-h-[var(--row-height-md)] px-0${idx > 0 ? " border-t border-[var(--hub-row-divider)]" : ""}`}
        >
          {it.icon}
          <span className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap [font:var(--ui-font-body)] text-[color:var(--text-primary)]">
            {it.text}
          </span>
          <span className="shrink-0 tabular-nums [font:var(--ui-font-caption)] text-[color:var(--text-tertiary)]">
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
    timeoutMs: HUB_RESOURCE_TIMEOUT_MS,
  });

  // readiness 上提（原 ReadinessCard 内自取）：外层需知道两列是否全空，
  // 决定分节容器是否渲染——否则节间线会画在零高度空容器上（孤儿线）。
  const {
    data: readiness,
    loading: readinessLoading,
    error: readinessError,
    refresh: refreshReadiness,
  } = useHubResource<ReadinessItem[]>("settings.readiness", {
    isActive,
    timeoutMs: HUB_RESOURCE_TIMEOUT_MS,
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

  // 两列分节容器：任一列有内容（或 readiness 加载失败要展示 ErrorState）才渲染。
  const showFocus = !loading && focusItems.length > 0;
  const showReadiness =
    readinessError != null ||
    (!readinessLoading && (readiness?.some((r) => !r.ready) ?? false));

  return (
    <div className="hub-home-body flex-1 min-w-0 py-[var(--space-8)] px-[var(--page-content-padding)] overflow-y-auto [scrollbar-width:thin] flex flex-col">
      {/* 统计卡：4 等分网格，副行带环比/警示 */}
      {isEmpty ? (
        <section className="flex-1 flex flex-col items-center justify-center">
          <EmptyState
            icon={<HomeIconSvg size={ICON.xl} />}
            title={getString("hub-home-empty-title")}
            desc={getString("hub-home-empty-desc")}
          />
        </section>
      ) : (
        <section className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}>
          <SectionHeader
            title={getString("hub-home-stats-title")}
            desc={getString("hub-home-stats-desc")}
          />
          {loading ? (
            /* v1.52 S6：手写骨架退役（§21.2 加载=LoadingState 唯一） */
            <LoadingState title={getString("common-loading")} />
          ) : (
            <div className="grid grid-cols-[repeat(4,minmax(0,1fr))] gap-[var(--space-4)]">
              <StatCard
                label={getString("hub-home-stat-papers")}
                value={formatCount(stats?.totalPapers ?? 0)}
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
                label={getString("hub-home-stat-concepts")}
                value={formatCount(stats?.totalConcepts ?? 0)}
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
                label={getString("hub-home-stat-runs")}
                value={formatCount(stats?.activeResearchRuns ?? 0)}
                sub={getString("hub-home-stat-runs-sub")}
              />
              <StatCard
                label={getString("hub-home-stat-domains")}
                value={formatCount(stats?.trackedDomainsCount ?? 0)}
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

      {error && <ErrorBanner message={error} />}

      {/* 需要关注 + 配置就绪：双列单卡（两块内部各自判空，全空时容器不渲染，
          避免节间线落在零高度空容器上） */}
      {(showFocus || showReadiness) && (
        <div
          className={`grid grid-cols-[repeat(2,minmax(0,1fr))] gap-[var(--space-10)] items-start ${SECTION_STYLE}`}
        >
          {showFocus && (
            <section className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}>
              <SectionHeader
                title={getString("hub-home-focus-title")}
                count={focusItems.length}
              />
              <div>
                {focusItems.map((it, idx) => (
                  <Button
                    key={it.key}
                    variant="ghost"
                    className={`flex items-center gap-[var(--space-3)] w-full min-h-[var(--row-height-md)] px-0 text-left min-w-0${idx > 0 ? " border-t border-[var(--hub-row-divider)]" : ""}`}
                    onClick={it.onClick}
                  >
                    <span
                      className="hub-status"
                      data-tone={
                        it.tone === "warning"
                          ? "warn"
                          : it.tone === "info"
                            ? "info"
                            : "ok"
                      }
                      aria-hidden="true"
                      title={getString(
                        it.tone === "warning"
                          ? "hub-following-stale"
                          : it.tone === "info"
                            ? "tracking-events-filter-unread"
                            : "hub-following-health-ok",
                      )}
                    >
                      <span className="hub-status-dot" />
                    </span>
                    <span className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap [font:var(--ui-font-body)] text-[color:var(--text-primary)]">
                      {getString(it.labelKey)}
                    </span>
                    <span className="hub-section-count shrink-0">
                      {formatCount(it.count)}
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="w-[var(--icon-sm)] h-[var(--icon-sm)] text-[color:var(--text-tertiary)] shrink-0"
                    />
                  </Button>
                ))}
              </div>
            </section>
          )}
          <ReadinessCard
            items={readiness}
            loadFailed={readinessError != null}
            onRetry={() => void refreshReadiness()}
            onSwitchFunc={onSwitchFunc}
          />
        </div>
      )}

      {/* 最近动态：research 会话 + 关注事件合并 */}
      <section className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}>
        <SectionHeader title={getString("hub-home-activity")} />
        <HomeActivity isActive={isActive} />
      </section>

      {/* Research contexts (X3) — lightweight task bundles */}
      <section className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}>
        <TaskContextPanel />
      </section>

      {/* 讨论室入口 — 独立入口卡（融合 Stage 1 T1.4，2026-08-21 裁决：
          Home 的对话 primary 入口；描述文案复用折叠侧栏 tooltip 键） */}
      <section className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}>
        <SectionHeader title={getString("hub-home-discussion-title")} />
        <div>
          <Button
            variant="ghost"
            className="flex items-center gap-[var(--space-3)] w-full min-h-[var(--row-height-lg)] px-0 text-left min-w-0"
            onClick={() => onSwitchFunc?.("discuss")}
          >
            <MessagesSquare
              aria-hidden="true"
              className="w-[var(--icon-lg)] h-[var(--icon-lg)] text-[color:var(--text-secondary)] shrink-0"
            />
            <span className="flex-1 min-w-0 flex flex-col gap-[var(--space-0-5)]">
              <span className="[font:var(--ui-font-meta)] text-[color:var(--text-primary)]">
                {getString("hub-home-discussion-cta")}
              </span>
              <span className="[font:var(--ui-font-body)] text-[color:var(--text-tertiary)] overflow-hidden text-ellipsis whitespace-nowrap">
                {getString("ux3-misc-tab-desc-discuss")}
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="w-[var(--icon-sm)] h-[var(--icon-sm)] text-[color:var(--text-tertiary)] shrink-0"
            />
          </Button>
        </div>
      </section>

      {/* 写作与分析助手（C2/D2/D3）— 轻卡片行 */}
      <section className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}>
        <SectionHeader title={getString("hub-home-assistants")} />
        <div className="flex gap-[var(--space-2)] flex-wrap">
          {ASSISTANT_ACTIONS.map((aa) => {
            const Icon = aa.icon;
            return (
              <Button
                key={aa.soulId}
                variant="ghost"
                size="sm"
                className="flex items-center gap-[var(--space-1-5)] py-[var(--space-1-5)] px-[var(--space-2-5)] [font:var(--ui-font-meta)] text-[color:var(--text-secondary)] text-left min-w-0 min-h-[var(--row-height-md)]"
                onClick={() => launchAssistant(aa)}
                tooltip={getString(aa.descKey)}
              >
                <Icon className="w-[var(--icon-base)] h-[var(--icon-base)] [stroke-width:2] text-[color:var(--text-tertiary)] shrink-0" />
                <span className="flex-[0_1_auto] whitespace-nowrap">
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
