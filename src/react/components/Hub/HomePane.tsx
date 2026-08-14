/**
 * HomePane — Hub 落地仪表盘。
 *
 * 接 hub.getHomeStats RPC 返回的真实聚合数据。所有显示的数字都有
 * 后端字段支撑（totalLibraryItems/totalKnowledge/recentNew/
 * processedThisWeek/activeResearchRuns/trackedDomainsCount/staleDomainsCount）。
 *
 * Today's focus 只放有数据支撑的项：逾期域、活跃运行、本周新概念。
 * 不显示 token 卡（usage.getStats({from}) 的按周聚合行为未确认，不造假）。
 * 不显示活动 feed / 阅读进度（Q1/Q2 数据缺失）。
 *
 * @module react/components/Hub/HomePane
 */

import React, { useEffect, useMemo, useState } from "react";
import type { HubFunc } from "./hubTypes";
import { getString } from "../../utils/locale";
import { hubRequest } from "../../utils/hubBridge";
import { useToast } from "@/components/ui/Toast";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/button";
import { useHubResource } from "../../hooks/useHubResource";
import { formatCount } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import {
  SearchIconSvg,
  FlaskIconSvg,
  RssIconSvg,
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
  { func: "research", labelKey: "hub-tab-research", icon: FlaskIconSvg },
  { func: "following", labelKey: "hub-tab-following", icon: RssIconSvg },
];

/**
 * 写作与分析助手 — 把 Chat 里的 preset agent（C2/D2/D3）暴露为 Hub 行动入口。
 * 这些能力此前只在 Chat 对话里可达，Hub 无入口，用户不知道它们存在。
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
    // C2 发现跨论文联系
    soulId: "synthesis-agent",
    labelKey: "hub-assistant-synthesis",
    descKey: "hub-assistant-synthesis-desc",
    icon: LayersIconSvg,
    promptKey: "hub-assistant-synthesis-prompt",
  },
  {
    // D2 回应审稿人
    soulId: "rebuttal-strategist",
    labelKey: "hub-assistant-rebuttal",
    descKey: "hub-assistant-rebuttal-desc",
    icon: QuoteIconSvg,
    promptKey: "hub-assistant-rebuttal-prompt",
  },
  {
    // D3 起草学术文本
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
 * Setup checklist — per-feature readiness from FeatureReadiness
 * (settings.readiness RPC). Every not-ready row carries a "fix" exit into
 * Settings; the card hides itself entirely when everything is green so it
 * never becomes wallpaper.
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
    // 轻量错误行：清单加载失败可见，而非整块消失（UX-L15）
    return (
      <section className="hub-home-section hub-home-readiness">
        <h2 className="hub-home-section-title">
          {getString("hub-readiness-title")}
        </h2>
        <p className="hub-home-readiness-sub hub-home-readiness-error">
          {getString("ux3-settings-readiness-load-failed")}
        </p>
      </section>
    );
  }
  const pending = items.filter((r) => !r.ready);
  if (pending.length === 0) return null;

  return (
    <section className="hub-home-section hub-home-readiness">
      <h2 className="hub-home-section-title">
        {getString("hub-readiness-title")}
      </h2>
      <p className="hub-home-readiness-sub">{getString("hub-readiness-sub")}</p>
      <div className="hub-home-readiness-list">
        {pending.map((r) => {
          // 深链到第一个缺失步骤指向的分区（MissingStep.hubSection）。
          const target = r.missing?.[0]?.hubSection ?? "ai-models";
          return (
            <div key={r.feature} className="hub-home-readiness-row">
              <div className="hub-home-readiness-main">
                <div className="hub-home-readiness-head">
                  <span className="hub-home-readiness-dot" aria-hidden="true" />
                  <span className="hub-home-readiness-label">
                    {getString(
                      READINESS_LABELS[r.feature] ?? "hub-readiness-title",
                    )}
                  </span>
                  <span className="hub-home-readiness-missing">
                    {getString("hub-readiness-missing-count", {
                      count: String(r.missing?.length ?? 1),
                    })}
                  </span>
                </div>
                {r.missing && r.missing.length > 0 && (
                  <ul className="hub-home-readiness-reasons">
                    {r.missing.slice(0, 3).map((m, i) => (
                      <li key={`${m.prefKey}-${i}`}>
                        {getString(m.reasonKey)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Button
                variant="outline"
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

export function HomePane({
  isActive = true,
  onSwitchFunc,
}: HomePaneProps): React.ReactElement {
  const toast = useToast();
  // useHubResource: 统一的 fetch/loading/error/stale-guard/refresh-on-activate。
  // 替代原来手写的 reqIdRef + 双 effect + mountedRef（与其他 4 个面板复制同一模式）。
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
  // stats===null（RPC 失败）由上方 ErrorBanner 承载，此处只处理"加载成功但全 0"。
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
      <section className="hub-home-hero">
        <div className="hub-home-hero-glow" aria-hidden="true" />
        <h1 className="hub-home-title">{getString("hub-home-welcome")}</h1>
        <p className="hub-home-sub">{getString("hub-home-welcome-sub")}</p>
      </section>

      {/* 快捷操作 — 前置：对新用户友好，落地即可直达功能区 */}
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
                <span className="hub-home-qa-icon">
                  <Icon className="hub-home-qa-icon-svg" />
                </span>
                <span className="hub-home-qa-label">
                  {getString(qa.labelKey)}
                </span>
              </Button>
            );
          })}
        </div>
      </section>

      {/* 配置就绪清单 — 有未完成配置项时才出现（全绿自动隐藏） */}
      <ReadinessCard onSwitchFunc={onSwitchFunc} />

      {error && <ErrorBanner message={error} />}

      {/* 统计卡：4 个有真实数据支撑的指标。
          全 0（新用户/空库）时降级为 EmptyState 引导，而非渲染 4 张 0 卡。 */}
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
          {loading ? (
            <div className="hub-home-stats">
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </div>
          ) : (
            <div className="hub-home-insight-layout">
              {/* 大洞察卡：本周新概念（变化信号，符合"被告知什么变了"的设计意图）。
                  有新概念时突出展示 + CTA；无新概念时 fallback 到论文总数（知识库规模）。 */}
              <Button
                variant="ghost"
                size="sm"
                className="hub-home-insight-hero"
                onClick={() => onSwitchFunc?.("brain")}
              >
                <div className="hub-home-insight-hero-value">
                  {formatCount(
                    stats && stats.recentNewConcepts > 0
                      ? stats.recentNewConcepts
                      : (stats?.totalPapers ?? 0),
                  )}
                </div>
                <div className="hub-home-insight-hero-label">
                  {stats && stats.recentNewConcepts > 0
                    ? getString("hub-home-insight-new-concepts")
                    : getString("hub-home-stat-papers")}
                </div>
              </Button>
              {/* 3 个次要指标行：横向小卡 */}
              <div className="hub-home-insight-minor">
                <MiniStat
                  label={getString("hub-home-stat-concepts")}
                  value={stats?.totalConcepts ?? 0}
                />
                <MiniStat
                  label={getString("hub-home-stat-runs")}
                  value={stats?.activeResearchRuns ?? 0}
                />
                <MiniStat
                  label={getString("hub-home-stat-domains")}
                  value={stats?.trackedDomainsCount ?? 0}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Today's focus：只显示有内容且数据真实支撑的关注项 */}
      {!loading && focusItems.length > 0 && (
        <section className="hub-home-section">
          <h2 className="hub-home-section-title">
            {getString("hub-home-focus-title")}
          </h2>
          <div className="hub-home-focus-list">
            {focusItems.map((it) => (
              <Button
                key={it.key}
                variant="ghost"
                size="sm"
                className={`hub-home-focus-item tone-${it.tone}`}
                onClick={it.onClick}
              >
                <span className="hub-home-focus-count">
                  {formatCount(it.count)}
                </span>
                <span className="hub-home-focus-label">
                  {getString(it.labelKey)}
                </span>
              </Button>
            ))}
          </div>
        </section>
      )}

      {/* Research contexts (X3) — lightweight task bundles。
          概念门槛较高，下移至 stats / focus 之后，避免对新用户造成认知负担。 */}
      <section className="hub-home-section">
        <TaskContextPanel />
      </section>

      {/* 写作与分析助手（C2/D2/D3）— Chat preset agent 的 Hub 行动入口 */}
      <section className="hub-home-section">
        <h2 className="hub-home-section-title">
          {getString("hub-home-assistants")}
        </h2>
        <div className="hub-home-assistants">
          {ASSISTANT_ACTIONS.map((aa) => {
            const Icon = aa.icon;
            return (
              <Button
                key={aa.soulId}
                variant="ghost"
                size="sm"
                className="hub-home-assistant"
                onClick={() => launchAssistant(aa)}
                tooltip={getString(aa.descKey)}
              >
                <span className="hub-home-assistant-icon">
                  <Icon className="hub-home-assistant-icon-svg" />
                </span>
                <span className="hub-home-assistant-label">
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

/** 统计卡骨架（加载态） */
function StatCardSkeleton(): React.ReactElement {
  return (
    <div className="hub-home-stat is-loading">
      <div className="hub-home-stat-label">{"\u00A0"}</div>
      <div className="hub-home-stat-value hub-home-skeleton-bar" />
    </div>
  );
}

/** 次要指标小卡（大洞察旁的 3 个小指标） */
function MiniStat({
  label,
  value,
}: {
  label: string;
  value: number;
}): React.ReactElement {
  return (
    <div className="hub-home-mini-stat">
      <span className="hub-home-mini-stat-value">{formatCount(value)}</span>
      <span className="hub-home-mini-stat-label">{label}</span>
    </div>
  );
}
