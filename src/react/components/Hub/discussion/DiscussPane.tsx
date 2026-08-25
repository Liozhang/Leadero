/**
 * DiscussPane — 讨论室主页面（HubFunc "discuss"）。
 *
 * 群聊化模型（2026-08-21 改造）：零设置入口——hero 输入框说一句话即开讨论
 * （自动召集相关角色 + 路由器接管发言节奏）；"自定义召集"向导降级为可选。
 * 布局：hub-grid-discussion 双栏（左消息流 + 右控制面板），spec §20.1 衍生
 * 变体。
 *
 * 状态与动作在 useDiscussionPane（数据加载 + discussion:* 事件订阅 + 全部
 * handler）；hero 入口在 QuickStartHero；本文件只做视图组装。
 */

import React from "react";
import SectionHeader from "@/components/ui/SectionHeader";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { getString } from "../../../utils/locale";
import { formatTimeAgo } from "../../../utils/formatTime";
import type { HubFunc } from "../hubTypes";
import { DiscussionSetupDialog } from "./DiscussionSetupDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PHASE_TAB_IDS } from "./discussionUi";
import { DiscussionMessageList } from "./DiscussionMessageList";
import { DiscussionPanel } from "./DiscussionPanel";
import { DiscussionInterjectInput } from "./DiscussionInterjectInput";
import { QuickStartHero } from "./QuickStartHero";
import { useDiscussionPaneContext, DiscussionPaneProvider } from "./DiscussionContext";

interface DiscussionPaneProps {
  isActive?: boolean;
  /** 跨页跳转（模型预检横幅 → 设置页） */
  onSwitchFunc?: (func: HubFunc) => void;
}

export function DiscussPane({
  isActive = true,
  onSwitchFunc,
}: DiscussionPaneProps): React.ReactElement {
  // v1.53 审计批 C1：状态源上提 Provider（keep-alive 下持久），body 经 context 取数
  return (
    <DiscussionPaneProvider isActive={isActive}>
      <DiscussPaneBody onSwitchFunc={onSwitchFunc} />
    </DiscussionPaneProvider>
  );
}

function DiscussPaneBody({
  onSwitchFunc,
}: {
  onSwitchFunc?: (func: HubFunc) => void;
}): React.ReactElement {
  const d = useDiscussionPaneContext();

  // ── 渲染 ──────────────────────────────────────────────────

  if (d.loadError) {
    return (
      <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
        <SectionHeader
          title={getString("discussion-page-title")}
          desc={getString("discussion-page-sub")}
        />
        <ErrorState message={d.loadError} onRetry={() => void d.refreshList()} />
      </div>
    );
  }

  if (d.sessions === null) {
    return (
      <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
        <SectionHeader
          title={getString("discussion-page-title")}
          desc={getString("discussion-page-sub")}
        />
        <LoadingState />
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
      {!d.session ? (
        <div className="flex-1 min-w-0 overflow-y-auto p-[var(--space-4)] px-[var(--page-content-padding)]">
          <SectionHeader
            title={getString("discussion-page-title")}
            desc={getString("discussion-page-sub")}
          />
          <div className="mt-[var(--space-8)] flex flex-col gap-[var(--space-4)]">
            {/* 模型预检横幅（无模型时讨论无法开口——先引导配置再玩） */}
            {d.noModel && (
              /* v1.52 S23：手写盒横幅 → Banner 组件（§21.2 通知横幅唯一形态） */
              <Banner tone="info" className="shrink-0">
                <span className="min-w-0 flex-1">
                  {getString("discussion-model-missing")}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onSwitchFunc?.("settings")}
                >
                  {getString("discussion-model-goto")}
                </Button>
              </Banner>
            )}
            {/* 群聊化入口：hero 输入框（零设置——说了就开） */}
            <QuickStartHero onSubmit={d.handleQuickStart} />
            {d.sessions.length === 0 ? (
              <EmptyState
                title={getString("discussion-empty-title")}
                desc={getString("discussion-empty-sub")}
              />
            ) : (
              <>
                {/* 历史讨论小节：hub-overline 单源标题 + New 入口同行，
                    消除 hero 与列表之间的无标题断裂（2026-08-24 修复批） */}
                <div className="flex items-center justify-between">
                  <h3 className="hub-overline">
                    {getString("discussion-history-title")}
                  </h3>
                  <Button variant="outline" onClick={() => d.setSetupOpen(true)}>
                    {getString("discussion-new")}
                  </Button>
                </div>
                <ul className="flex flex-col">
                  {d.sessions.map((s) => (
                    <li
                      key={s.id}
                      className="group flex items-center gap-[var(--space-1)] border-b border-[var(--hub-row-divider)] last:border-b-0"
                    >
                      <Button
                        variant="ghost"
                        className="flex min-h-[var(--row-height-md)] min-w-0 flex-1 flex-col items-start justify-center gap-[var(--space-0-5)] rounded-md px-[var(--space-2)] text-left"
                        onClick={() => d.setActiveId(s.id)}
                      >
                        <span className="min-w-0 truncate [font:var(--ui-font-meta)] text-foreground">
                          {s.title}
                        </span>
                        <span className="flex min-w-0 items-center gap-[var(--space-1-5)] [font:var(--ui-font-caption)] text-muted-foreground">
                          <span className="shrink-0">
                            {getString(`discussion-status-${s.status}` as any)}
                          </span>
                          <span className="shrink-0">
                            ·{" "}
                            {getString(
                              `discussion-phase-${PHASE_TAB_IDS[s.turnState.phase]}`,
                            )}
                          </span>
                          <span className="min-w-0 truncate">
                            ·{" "}
                            {getString("discussion-session-participants", {
                              args: { count: String(s.participants.length) },
                            })}{" "}
                            · {formatTimeAgo(s.updatedAt)}
                          </span>
                        </span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mr-[var(--space-1)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        onClick={() => d.setDeleteTarget(s)}
                        aria-label={getString("discussion-delete")}
                      >
                        ×
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="hub-grid-discussion flex-1 min-h-0">
          {/* 左栏：消息流 + 插话输入 */}
          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex items-center gap-[var(--space-2)] border-b border-border px-[var(--space-3)] py-[var(--space-2)]">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => d.setActiveId(null)}
                aria-label={getString("discussion-page-title")}
              >
                ←
              </Button>
              <h2 className="min-w-0 flex-1 truncate [font:var(--ui-font-heading)] text-foreground">
                {d.session.title}
              </h2>
            </div>
            {/* 重启中断横幅（write-ahead 恢复入口） */}
            {d.session.status === "interrupted" && (
              <div className="flex flex-wrap items-center gap-[var(--space-2)] border-b border-[var(--hub-row-divider)] px-[var(--space-3)] py-[var(--space-2)]">
                <p className="min-w-0 flex-1 [font:var(--ui-font-meta)] text-muted-foreground">
                  {getString("discussion-interrupted-banner")}
                </p>
                <Button size="sm" variant="outline" onClick={d.handleResume}>
                  {getString("discussion-resume")}
                </Button>
                <Button size="sm" variant="outline" onClick={d.handleStop}>
                  {getString("discussion-abandon")}
                </Button>
              </div>
            )}
            {/* 召集失败死局面重召入口（paused + 空名单 + 有主题种子：
                quickStart 召集链在 participants 落库前失败时，proceed 会因
                无参与者静默拒绝——唯一出路是走 resume 的重召分支） */}
            {d.session.status === "paused" &&
              d.session.participants.length === 0 &&
              d.session.topicText && (
                <div className="flex flex-wrap items-center gap-[var(--space-2)] border-b border-[var(--hub-row-divider)] px-[var(--space-3)] py-[var(--space-2)]">
                  <p className="min-w-0 flex-1 [font:var(--ui-font-meta)] text-muted-foreground">
                    {getString("discussion-reconvene-banner")}
                  </p>
                  <Button size="sm" variant="outline" onClick={d.handleResume}>
                    {getString("discussion-reconvene")}
                  </Button>
                </div>
              )}
            <DiscussionMessageList
              messages={d.messages}
              speakingSoulId={d.speakingSoulId}
              souls={d.souls}
              workingHint={
                d.session.status === "running" && !d.speakingSoulId
                  ? d.session.participants.length === 0
                    ? getString("discussion-quickstart-busy")
                    : getString("discussion-routing-hint")
                  : null
              }
            />
            <DiscussionInterjectInput
              disabled={d.session.status === "ended"}
              running={d.session.status === "running"}
              onSend={d.handleInterject}
            />
          </div>

          {/* 右栏：控制面板（v1.53 审计批 C1：20+ props 隧道 → context 供给） */}
          <DiscussionPanel />
        </div>
      )}

      <ConfirmDialog
        open={d.deleteTarget !== null}
        title={getString("discussion-delete")}
        message={getString("discussion-delete-confirm")}
        onConfirm={() => void d.handleDelete()}
        onCancel={() => d.setDeleteTarget(null)}
      />
      <DiscussionSetupDialog
        open={d.setupOpen}
        souls={d.souls}
        onOpenChange={d.setSetupOpen}
        onCreate={d.handleCreate}
        onSoulCreated={d.handleSoulCreated}
      />
    </div>
  );
}
