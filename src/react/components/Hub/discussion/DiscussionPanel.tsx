/**
 * DiscussionPanel — 讨论室右栏控制面板。
 *
 * spec 映射（§4 UI 设计规范）：
 * - 三阶段切换 = TabBar pill（§5.4 页面级视图切换唯一形态；运行中禁切）
 * - 布尔开关 = Switch（§5.4，禁 Checkbox 表达开关；自动推进/自动批准两枚）
 * - 指定某人发言 = 参与者行 hover ghost Button（§19.1 hover 不抬升）
 * - 结束讨论 = destructive Button；审批卡 = §16.7 ApprovalCard 语义
 *   （Block/Allow once/Allow session + 300s mm:ss 倒计时，超时禁用——引擎侧
 *   同步自动 Block）；审批为**队列**（一次 turn 批量审批请求不互相覆盖）
 * - 参与者行阶梯 48px（§13/§18）；数值右对齐成扫读线（§20.3）
 * - 面板静态卡 border-only 零投影（§19.2）
 */

import React, { useEffect, useMemo, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DashboardPanel } from "../DashboardPanel";
import type { DashboardFocus } from "../../../atoms/dashboardAtom";
import { Toggle as Switch } from "@/components/ui/switch";
import { MarkdownRenderer } from "../../Markdown/MarkdownRenderer";
import { SearchInput } from "@/components/ui/SearchInput";
import type { SoulConfig } from "../../../../types/soul";
import type {
  DiscussionSession,
  DiscussionMessage,
} from "../../../../types/discussion";
import { speakerLabel, speakerInitial, countBySoul } from "./discussionUi";
import {
  stagnationThreshold,
  formatTokenTotal,
} from "../../../../core/discussion/discussionPure";
import { getString } from "../../../utils/locale";

interface PendingApproval {
  approvalId: string;
  toolId: string;
  argsSummary: string;
}

interface DiscussionPanelProps {
  session: DiscussionSession;
  messages: DiscussionMessage[];
  souls: SoulConfig[];
  speakingSoulId: string | null;
  /** 审批队列（一次 turn 可能产生多个请求，逐卡渲染不覆盖） */
  pendingApprovals: PendingApproval[];
  onContinue: () => void;
  onPickSpeaker: (soulId: string) => void;
  /** 与该角色单独继续：打开 Chat 窗口（纪要种子自动发送） */
  onContinueSolo: (soulId: string) => void;
  /** 看板舞台数据（融合 Stage 2 T2.4：TURN_PROGRESS → mapToolToFocus 产物） */
  dashboardFocus: DashboardFocus | null;
  onCancelTurn: () => void;
  onStop: () => void;
  onResolveApproval: (
    approvalId: string,
    decision: "block" | "allow_once" | "allow_session",
  ) => void;
  onToggleAutoApprove: (next: boolean) => void;
  onToggleAutoAdvance: (next: boolean) => void;
  onIntervene: () => void;
  onGenerateSummary: () => void;
  onExportSummary: (format: "note" | "markdown") => void;
  onCopyTranscript: () => void;
  onAddParticipant: (soulId: string) => void;
  onRemoveParticipant: (soulId: string) => void;
  summaryGenerating: boolean;
  /** 导出/复制等操作的即时反馈（父层 2.5s 自动清除） */
  notice: { text: string; tone: "ok" | "error" } | null;
  /** 本场发言 token 累计（参与者轮次；主持人调用未计） */
  tokenTotal: number;
}

/** §16.7 ApprovalCard 的 300s 倒计时（引擎侧同值超时自动 Block） */
function ApprovalCountdown({ approvalId }: { approvalId: string }): React.ReactElement {
  const [left, setLeft] = useState(300);
  useEffect(() => {
    setLeft(300);
    const timer = setInterval(() => {
      setLeft((v) => (v > 0 ? v - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [approvalId]);
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <span className="[font:var(--ui-font-caption)] tabular-nums text-muted-foreground">
      {mm}:{ss}
    </span>
  );
}

function isStalled(session: DiscussionSession): boolean {
  const threshold = stagnationThreshold(session.participants.length);
  const since =
    session.turnState.roundIndex -
    (session.turnState.lastInterventionRound ?? 0);
  return since >= threshold;
}

export function DiscussionPanel({
  session,
  messages,
  souls,
  speakingSoulId,
  pendingApprovals,
  onContinue,
  onPickSpeaker,
  onContinueSolo,
  dashboardFocus,
  onCancelTurn,
  onStop,
  onResolveApproval,
  onToggleAutoApprove,
  onToggleAutoAdvance,
  onIntervene,
  onGenerateSummary,
  onExportSummary,
  onCopyTranscript,
  onAddParticipant,
  onRemoveParticipant,
  summaryGenerating,
  notice,
  tokenTotal,
}: DiscussionPanelProps): React.ReactElement {
  const running = session.status === "running";
  const ended = session.status === "ended";
  const counts = countBySoul(messages);
  const stalled = !running && !ended && isStalled(session);
  const canRemove = session.participants.length > 2;

  // 参与者添加区（内联折叠；候选 = souls 中未入场的）
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  /** 舞台视图（融合 Stage 2 T2.4，2026-08-21 裁决：议程优先默认） */
  const [view, setView] = useState<"agenda" | "dashboard">("agenda");
  const candidates = useMemo(() => {
    const inRoom = new Set(session.participants);
    const q = addQuery.trim().toLowerCase();
    return souls
      .filter((s) => !inRoom.has(s.id))
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.personality ?? "").toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [souls, session.participants, addQuery]);

  const statusText = getString(`discussion-status-${session.status}` as any);

  return (
    <aside className="discussion-panel-aside flex min-h-0 flex-col overflow-y-auto scrollbar border-l border-border bg-background">
      <div className="flex flex-col gap-[var(--space-4)] p-[var(--space-4)]">
        {/* 操作反馈（导出/复制/删除收尾等） */}
        {notice && (
          <p
            role="status"
            className={
              notice.tone === "error"
                ? "[font:var(--ui-font-meta)] text-destructive"
                : "[font:var(--ui-font-meta)] text-muted-foreground"
            }
          >
            {notice.text}
          </p>
        )}

        {/* 舞台切换（融合 Stage 2 T2.4）：议程 | 看板——ToggleGroup filter
            单选（控制面唯一分段器，§5.4） */}
        <ToggleGroup
          variant="filter"
          multiple={false}
          value={[view]}
          onValueChange={(v) => {
            if (v.length) setView(v[0] as "agenda" | "dashboard");
          }}
        >
          <ToggleGroupItem value="agenda">
            {getString("discussion-panel-view-agenda")}
          </ToggleGroupItem>
          <ToggleGroupItem value="dashboard">
            {getString("discussion-panel-view-dashboard")}
          </ToggleGroupItem>
        </ToggleGroup>
        {view === "dashboard" ? (
          <DashboardPanel focusOverride={dashboardFocus} />
        ) : (
        <>

        {/* 状态行（群聊模型：阶段结构隐式，由路由器内部把握） */}
        <section className="flex flex-col gap-[var(--space-1)]">
          <p className="[font:var(--ui-font-meta)] text-muted-foreground">
            {statusText}
            {tokenTotal > 0 && (
              <span className="ml-[var(--space-1-5)] tabular-nums">
                ·{" "}
                {getString("discussion-token-usage", {
                  args: { total: formatTokenTotal(tokenTotal) },
                })}
              </span>
            )}
          </p>
          {(session.turnState.consecutiveSilent ?? 0) >= 1 &&
            session.status === "paused" && (
              <p className="[font:var(--ui-font-caption)] text-muted-foreground">
                {getString("discussion-silent-hint")}
              </p>
            )}
        </section>

        {/* 主控制：继续（暂停点）/ 取消发言 / 结束讨论 */}
        <section className="flex flex-col gap-[var(--space-2)]">
          {running ? (
            <Button variant="outline" onClick={onCancelTurn}>
              {getString("discussion-cancel-turn")}
            </Button>
          ) : (
            !ended && (
              <Button onClick={onContinue}>
                {getString("discussion-continue")}
              </Button>
            )
          )}
          {/* 主持人介入（决策 6 LLM 路径）；停滞时提示语点亮（非错误语义色） */}
          {!running && !ended && (
            <div className="flex flex-col gap-[var(--space-1)]">
              <Button variant="outline" onClick={onIntervene}>
                {getString("discussion-intervene")}
              </Button>
              {stalled && (
                <p className="[font:var(--ui-font-caption)] text-muted-foreground">
                  {getString("discussion-intervene-hint")}
                </p>
              )}
            </div>
          )}
          {!ended && (
            <Button variant="destructive" onClick={onStop}>
              {getString("discussion-stop")}
            </Button>
          )}
        </section>

        {/* 审批卡队列（§16.7 语义；多请求并排不覆盖） */}
        {pendingApprovals.length > 0 && (
          <section className="flex flex-col gap-[var(--space-2)]">
            {pendingApprovals.map((ap) => (
              <div
                key={ap.approvalId}
                className="flex flex-col gap-[var(--space-2)] rounded-lg border border-border p-[var(--space-3)]"
              >
                <div className="flex items-center justify-between gap-[var(--space-2)]">
                  <h4 className="[font:var(--ui-font-heading)]">
                    {getString("discussion-approval-title")}
                  </h4>
                  <ApprovalCountdown approvalId={ap.approvalId} />
                </div>
                <p className="min-w-0 break-words [font:var(--ui-font-meta)] text-muted-foreground">
                  {ap.toolId}
                  {ap.argsSummary ? ` — ${ap.argsSummary}` : ""}
                </p>
                <div className="flex flex-wrap gap-[var(--space-2)]">
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => onResolveApproval(ap.approvalId, "block")}
                  >
                    {getString("discussion-block")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onResolveApproval(ap.approvalId, "allow_once")}
                  >
                    {getString("discussion-approve-once")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onResolveApproval(ap.approvalId, "allow_session")}
                  >
                    {getString("discussion-approve-session")}
                  </Button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* 参与者列表（行阶梯 48px；hover ghost button 指定发言/移出；数值右对齐） */}
        <section className="flex flex-col gap-[var(--space-2)]">
          <h3 className="[font:var(--ui-font-caption)] uppercase tracking-wide text-muted-foreground">
            {getString("discussion-participants-title")}
          </h3>
          <ul className="flex flex-col">
            {session.participants.map((soulId) => {
              const label = speakerLabel(soulId, souls, getString);
              const isSpeaking = speakingSoulId === soulId;
              const isMuted = session.turnState.failedSouls.includes(soulId);
              return (
                <li
                  key={soulId}
                  className="group flex min-h-[var(--row-height-md)] items-center gap-[var(--space-2)] rounded-md px-[var(--space-2)] hover:bg-[color:var(--hub-bg-hover)]"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary [font:var(--ui-font-caption)] font-medium text-secondary-foreground"
                  >
                    {speakerInitial(label)}
                  </span>
                  <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)] text-foreground">
                    {label}
                    {isMuted && (
                      <span className="ml-[var(--space-1)] [font:var(--ui-font-caption)] text-muted-foreground">
                        ({getString("discussion-status-idle")})
                      </span>
                    )}
                  </span>
                  {/* 当前发言指示：2px 强调左条语义以 border 呈现（§19.3） */}
                  {isSpeaking && (
                    <span
                      aria-hidden="true"
                      className="h-[var(--row-height-md)] w-[2px] self-stretch border-l-2 border-[color:var(--leadero-brand)]"
                    />
                  )}
                  <span className="shrink-0 text-right [font:var(--ui-font-caption)] tabular-nums text-muted-foreground">
                    {getString("discussion-speaker-count", {
                      args: { count: String(counts[soulId] ?? 0) },
                    })}
                  </span>
                  {/* 单独继续：hover 出现；打开 Chat 窗口带纪要种子
                      （融合 Stage 2 T2.3；进行中/结束后均可用） */}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="opacity-0 group-hover:opacity-100"
                    onClick={() => onContinueSolo(soulId)}
                    aria-label={getString("discussion-solo-continue")}
                    title={getString("discussion-solo-continue")}
                  >
                    <MessageSquare
                      aria-hidden="true"
                      className="w-[var(--icon-sm)] h-[var(--icon-sm)]"
                    />
                  </Button>
                  {/* 指定发言：hover 出现（暂停点可用） */}
                  {!running && !ended && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="opacity-0 group-hover:opacity-100"
                      onClick={() => onPickSpeaker(soulId)}
                    >
                      {getString("discussion-pick-speaker")}
                    </Button>
                  )}
                  {/* 移出讨论：hover 出现；最少保留 2 位 */}
                  {!ended && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!canRemove}
                      title={
                        canRemove
                          ? undefined
                          : getString("discussion-participants-min")
                      }
                      className="opacity-0 group-hover:opacity-100"
                      onClick={() => onRemoveParticipant(soulId)}
                      aria-label={getString("discussion-remove-participant")}
                    >
                      ×
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {/* 添加参与者（内联折叠：SearchInput + 候选行） */}
          {!ended && (
            <div className="flex flex-col gap-[var(--space-2)]">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAddOpen((v) => !v)}
              >
                {getString("discussion-add-participant")}
              </Button>
              {addOpen && (
                <div className="flex flex-col gap-[var(--space-1)] rounded-md border border-border p-[var(--space-2)]">
                  <SearchInput
                    size="sm"
                    value={addQuery}
                    onChange={(e) => setAddQuery(e.target.value)}
                    placeholder={getString("discussion-setup-search-placeholder")}
                    aria-label={getString("discussion-setup-search-placeholder")}
                  />
                  <ul className="flex max-h-40 flex-col overflow-y-auto scrollbar">
                    {candidates.map((soul) => (
                      <li
                        key={soul.id}
                        className="flex items-center gap-[var(--space-2)]"
                      >
                        <span className="min-w-0 flex-1 truncate [font:var(--ui-font-meta)] text-foreground">
                          {soul.name}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onAddParticipant(soul.id)}
                          aria-label={getString("discussion-add-participant")}
                        >
                          +
                        </Button>
                      </li>
                    ))}
                    {candidates.length === 0 && (
                      <li className="px-[var(--space-1)] py-[var(--space-1)] [font:var(--ui-font-caption)] text-muted-foreground">
                        —
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 开关：自动推进（决策 5）+ 本场自动批准（决策 4 兜底） */}
        <section className="flex flex-col gap-[var(--space-2)]">
          <div className="flex items-center justify-between gap-[var(--space-2)]">
            <label className="[font:var(--ui-font-meta)] text-muted-foreground">
              {getString("discussion-auto-advance")}
            </label>
            <Switch
              checked={session.turnState.autoAdvance}
              onChange={onToggleAutoAdvance}
              ariaLabel={getString("discussion-auto-advance")}
            />
          </div>
          <div className="flex items-center justify-between gap-[var(--space-2)]">
            <label className="[font:var(--ui-font-meta)] text-muted-foreground">
              {getString("discussion-auto-approve")}
            </label>
            <Switch
              checked={session.turnState.autoApproveSession}
              onChange={onToggleAutoApprove}
              ariaLabel={getString("discussion-auto-approve")}
            />
          </div>
        </section>

        {/* 纪要（决策 7 收敛产出 + 决策 10 双通道导出 + 复制讨论记录） */}
        <section className="flex flex-col gap-[var(--space-2)] rounded-lg border border-border p-[var(--space-3)]">
          <h3 className="[font:var(--ui-font-caption)] uppercase tracking-wide text-muted-foreground">
            {getString("discussion-summary-title")}
          </h3>
          {session.summary ? (
            <>
              <div className="max-h-64 overflow-y-auto scrollbar [font:var(--ui-font-meta)] text-muted-foreground">
                <MarkdownRenderer content={session.summary} />
              </div>
              <div className="flex flex-wrap gap-[var(--space-2)]">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onExportSummary("note")}
                >
                  {getString("discussion-save-note")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onExportSummary("markdown")}
                >
                  {getString("discussion-copy-md")}
                </Button>
                <Button size="sm" variant="ghost" onClick={onCopyTranscript}>
                  {getString("discussion-copy-transcript")}
                </Button>
                {!ended && (
                  <Button size="sm" variant="ghost" onClick={onGenerateSummary}>
                    {getString("discussion-generate-summary")}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-[var(--space-2)]">
              <Button
                variant="ghost"
                size="sm"
                disabled={summaryGenerating}
                onClick={onGenerateSummary}
              >
                {summaryGenerating
                  ? getString("discussion-summary-generating")
                  : getString("discussion-generate-summary")}
              </Button>
              <Button size="sm" variant="ghost" onClick={onCopyTranscript}>
                {getString("discussion-copy-transcript")}
              </Button>
            </div>
          )}
        </section>
        </>
        )}
      </div>
    </aside>
  );
}
