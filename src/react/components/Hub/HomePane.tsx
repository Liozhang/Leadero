/**
 * HomePane — Hub 落地仪表盘（hub-redesign.html 形态，2026-08-16 重设计）。
 *
 * 布局：透明页头 → 4 等分统计卡 → 需要关注 + 配置就绪（双列单卡）→ 最近动态 →
 * 任务面板 → 写作助手。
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
  MessagesSquare,
} from "lucide-react";
import type { HubFunc } from "./hubTypes";
import { getString, formatRelativeTime } from "../../utils/locale";
import { hubRequest } from "../../utils/hubBridge";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/Toast";
import ErrorBanner from "@/components/ui/ErrorBanner";
import SectionHeader from "@/components/ui/SectionHeader";
import EmptyState from "@/components/ui/EmptyState";
import StatCard from "@/components/ui/stat-card";
import Button from "@/components/ui/button";
import Badge from "@/components/ui/Badge";
import { useHubResource } from "../../hooks/useHubResource";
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
      } catch (e) {
        Zotero.debug("[Leadero] src\react\components\Hub\HomePane: " + e);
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
      <section className="flex flex-col gap-[var(--space-4)]">
        <SectionHeader
          title={getString("hub-readiness-title")}
          desc={getString("ux3-settings-readiness-load-failed")}
          descClassName="text-[color:var(--accent-red-strong)]"
        />
      </section>
    );
  }
  const pending = items.filter((r) => !r.ready);
  if (pending.length === 0) return null;

  return (
    <section className="flex flex-col gap-[var(--space-4)]">
      <SectionHeader
        title={getString("hub-readiness-title")}
        desc={getString("hub-readiness-sub")}
      />
      <Card className="bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)] overflow-hidden">
        {pending.map((r, idx) => {
          // 深链到第一个缺失步骤指向的分区（MissingStep.hubSection）。
          const target = r.missing?.[0]?.hubSection ?? "ai-models";
          const firstReason = r.missing?.[0]?.reasonKey;
          return (
            <div
              key={r.feature}
              className={`flex items-center gap-[var(--space-3)] min-h-[var(--row-height-md)] py-[var(--space-1-5)] px-[var(--space-4)]${idx > 0 ? " border-t border-[var(--fill-quinary)]" : ""}`}
            >
              <div
                className="w-[var(--icon-lg)] h-[var(--icon-lg)] rounded-[var(--radius-xs)] border border-[var(--fill-quinary)] shrink-0"
                aria-hidden="true"
              />
              <div className="flex-1 min-w-0 flex flex-col gap-[var(--space-0-5)]">
                <span className="[font:var(--ui-font-meta)] text-[color:var(--fill-primary)] overflow-hidden text-ellipsis whitespace-nowrap">
                  {getString(
                    READINESS_LABELS[r.feature] ?? "hub-readiness-title",
                  )}
                </span>
                {firstReason && (
                  <span className="[font:var(--ui-font-caption)] text-[color:var(--fill-tertiary)] overflow-hidden text-ellipsis whitespace-nowrap">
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
      </Card>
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
            <FlaskConical
              aria-hidden="true"
              className="w-[var(--icon-base)] h-[var(--icon-base)] text-[color:var(--fill-secondary)] shrink-0"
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
              className="w-[var(--icon-base)] h-[var(--icon-base)] text-[color:var(--fill-secondary)] shrink-0"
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
      <p className="m-0 [font:var(--ui-font-meta)] text-[color:var(--fill-tertiary)]">
        {getString("hub-home-activity-empty")}
      </p>
    );
  }
  return (
    <Card className="bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)] overflow-hidden">
      {items.map((it, idx) => (
        <div
          key={it.key}
          className={`flex items-center gap-[var(--space-3)] min-h-[var(--row-height-md)] px-[var(--space-4)]${idx > 0 ? " border-t border-[var(--fill-quinary)]" : ""}`}
        >
          {it.icon}
          <span className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap [font:var(--ui-font-meta)] text-[color:var(--fill-primary)]">
            {it.text}
          </span>
          <span className="shrink-0 tabular-nums [font:var(--ui-font-caption)] text-[color:var(--fill-tertiary)]">
            {formatRelativeTime(it.ts)}
          </span>
        </div>
      ))}
    </Card>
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
    <div className="flex-1 min-w-0 py-[var(--space-4)] px-[var(--page-content-padding)] overflow-y-auto [scrollbar-width:thin] flex flex-col gap-[var(--space-8)]">
      {/* 统计卡：4 等分网格，副行带环比/警示 */}
      {isEmpty ? (
        <section className="flex flex-col gap-[var(--space-4)]">
          <EmptyState
            icon={<HomeIconSvg size={ICON.xl} />}
            title={getString("hub-home-empty-title")}
            desc={getString("hub-home-empty-desc")}
          />
        </section>
      ) : (
        <section className="flex flex-col gap-[var(--space-4)]">
          <SectionHeader
            title={getString("hub-home-stats-title")}
            desc={getString("hub-home-stats-desc")}
            level="display"
          />
          {loading ? (
            /* 骨架与成品同用 leadero-stat-card 家族（原 hub-home-stat 家族
               让加载→加载完成发生卡片形态跳变——审计 K 遗留项） */
            <div className="grid grid-cols-2 md:grid-cols-[repeat(4,minmax(0,1fr))] gap-[var(--space-4)]">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="leadero-stat-card">
                  <span className="stat-label">{"\u00A0"}</span>
                  <div className="stat-value h-6 mt-[var(--space-2)] rounded-[var(--radius-sm)] bg-[linear-gradient(90deg,var(--fill-quinary)_0%,var(--fill-quarternary)_50%,var(--fill-quinary)_100%)] bg-[length:200%_100%] animate-[hub-home-skeleton-shimmer_1.4s_var(--ease-standard)_infinite] motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-[repeat(4,minmax(0,1fr))] gap-[var(--space-4)]">
              <StatCard
                icon={<Database aria-hidden="true" />}
                iconPosition="end"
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
                icon={<Brain aria-hidden="true" />}
                iconPosition="end"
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
                icon={<FlaskConical aria-hidden="true" />}
                iconPosition="end"
                label={getString("hub-home-stat-runs")}
                value={formatCount(stats?.activeResearchRuns ?? 0)}
                sub={getString("hub-home-stat-runs-sub")}
              />
              <StatCard
                icon={<Rss aria-hidden="true" />}
                iconPosition="end"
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

      {/* 需要关注 + 配置就绪：双列单卡（两块内部各自判空，全空时容器无高度） */}
      <div className="grid grid-cols-1 lg:grid-cols-[repeat(2,minmax(0,1fr))] gap-[var(--space-8)] items-start">
        {!loading && focusItems.length > 0 && (
          <section className="flex flex-col gap-[var(--space-4)]">
            <SectionHeader title={getString("hub-home-focus-title")} />
            <Card className="bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)] overflow-hidden">
              {focusItems.map((it, idx) => (
                <Button
                  key={it.key}
                  variant="ghost"
                  className={`flex items-center gap-[var(--space-3)] w-full min-h-[var(--row-height-md)] px-[var(--space-4)] text-left rounded-[var(--radius-md)] min-w-0${idx > 0 ? " border-t border-[var(--fill-quinary)] rounded-tl-none rounded-tr-none" : ""}`}
                  onClick={it.onClick}
                >
                  <Badge tone={it.tone}>{formatCount(it.count)}</Badge>
                  <span className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap [font:var(--ui-font-meta)] text-[color:var(--fill-primary)]">
                    {getString(it.labelKey)}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="w-[var(--icon-sm)] h-[var(--icon-sm)] text-[color:var(--fill-tertiary)] shrink-0"
                  />
                </Button>
              ))}
            </Card>
          </section>
        )}
        <ReadinessCard onSwitchFunc={onSwitchFunc} />
      </div>

      {/* 最近动态：research 会话 + 关注事件合并 */}
      <section className="flex flex-col gap-[var(--space-4)]">
        <SectionHeader title={getString("hub-home-activity")} />
        <HomeActivity isActive={isActive} />
      </section>

      {/* Research contexts (X3) — lightweight task bundles */}
      <section className="flex flex-col gap-[var(--space-4)]">
        <TaskContextPanel />
      </section>

      {/* 讨论室入口 — 独立入口卡（融合 Stage 1 T1.4，2026-08-21 裁决：
          Home 的对话 primary 入口；描述文案复用折叠侧栏 tooltip 键） */}
      <section className="flex flex-col gap-[var(--space-4)]">
        <SectionHeader title={getString("hub-home-discussion-title")} />
        <Card className="bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)] overflow-hidden">
          <Button
            variant="ghost"
            className="flex items-center gap-[var(--space-3)] w-full min-h-[var(--row-height-lg)] px-[var(--space-4)] text-left rounded-[var(--radius-md)] min-w-0"
            onClick={() => onSwitchFunc?.("discuss")}
          >
            <MessagesSquare
              aria-hidden="true"
              className="w-[var(--icon-lg)] h-[var(--icon-lg)] text-[color:var(--fill-secondary)] shrink-0"
            />
            <span className="flex-1 min-w-0 flex flex-col gap-[var(--space-0-5)]">
              <span className="[font:var(--ui-font-meta)] text-[color:var(--fill-primary)]">
                {getString("hub-home-discussion-cta")}
              </span>
              <span className="[font:var(--ui-font-caption)] text-[color:var(--fill-tertiary)] overflow-hidden text-ellipsis whitespace-nowrap">
                {getString("ux3-misc-tab-desc-discuss")}
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="w-[var(--icon-sm)] h-[var(--icon-sm)] text-[color:var(--fill-tertiary)] shrink-0"
            />
          </Button>
        </Card>
      </section>

      {/* 写作与分析助手（C2/D2/D3）— 轻卡片行 */}
      <section className="flex flex-col gap-[var(--space-4)]">
        <SectionHeader title={getString("hub-home-assistants")} />
        <Card className="flex gap-[var(--space-1)] flex-wrap bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)] p-[var(--space-3)]">
          {ASSISTANT_ACTIONS.map((aa) => {
            const Icon = aa.icon;
            return (
              <Button
                key={aa.soulId}
                variant="ghost"
                size="sm"
                className="flex items-center gap-[var(--space-1-5)] py-[var(--space-1-5)] px-[var(--space-2-5)] [font:var(--ui-font-meta)] text-[color:var(--fill-secondary)] text-left min-w-0"
                onClick={() => launchAssistant(aa)}
                tooltip={getString(aa.descKey)}
              >
                <Icon className="w-[var(--icon-base)] h-[var(--icon-base)] [stroke-width:2] text-[color:var(--fill-tertiary)] shrink-0" />
                <span className="flex-[0_1_auto] whitespace-nowrap">
                  {getString(aa.labelKey)}
                </span>
              </Button>
            );
          })}
        </Card>
      </section>
    </div>
  );
}
