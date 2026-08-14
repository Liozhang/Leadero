/**
 * ActionPanel — 独立窗口右侧操作面板（审批/续轮/文献导入/会话产出/后台任务）。
 *
 * 按需展开（布局 P3）：存在活跃操作卡片（approval/continuation/review/grill）
 * 时自动展开；空闲时折叠为 44px 图标条，不再常驻 280px 挤压聊天区。
 * 用户手动折叠优先于自动展开（与 AgentRail 的折叠语义一致）。
 * 抽屉模式（<700px 底部抽屉）不折叠——它不占水平空间，无需折叠入口。
 */

import React, { useState } from "react";
import { useAtomValue } from "jotai";
import {
  approvalStateAtom,
  continuationStateAtom,
  reviewCardStateAtom,
} from "../../atoms/agent";
import { grillCardStateAtom } from "../../atoms/grill";
import { getString } from "../../utils/locale";
import { ICON } from "../../utils/iconSizes";
import { PanelRightIconSvg } from "../../utils/icons";
import { ScrollArea } from "@/components/ui/scroll-area";
import Button from "@/components/ui/button";

export interface ActionPanelProps {
  /** 窄窗口（<700px）时为底部固定抽屉 */
  isDrawer?: boolean;
  children?: React.ReactNode;
}

export function ActionPanel({ isDrawer, children }: ActionPanelProps) {
  const approval = useAtomValue(approvalStateAtom);
  const continuation = useAtomValue(continuationStateAtom);
  const review = useAtomValue(reviewCardStateAtom);
  const grill = useAtomValue(grillCardStateAtom);

  // 与 MessageList 的 OverlayCards 渲染条件保持一致（review 需有文章）
  const activeCardCount =
    (approval.active ? 1 : 0) +
    (continuation.active ? 1 : 0) +
    (review?.visible && review.articles.length > 0 ? 1 : 0) +
    (grill.active ? 1 : 0);

  const [userCollapsed, setUserCollapsed] = useState(true);
  const collapsed = !isDrawer && userCollapsed && activeCardCount === 0;

  return (
    <aside
      className={`leadero-action-panel${isDrawer ? " is-drawer" : ""}${collapsed ? " is-collapsed" : ""}`}
      aria-label={getString("action-panel-label")}
    >
      {/* 折叠/展开开关 —— 折叠态是唯一可见元素（44px 图标条） */}
      {!isDrawer && (
        <Button
          variant="ghost"
          size="icon"
          className="leadero-action-panel-toggle"
          onClick={() => setUserCollapsed((c) => !c)}
          aria-label={getString("action-panel-label")}
          tooltip={getString("action-panel-title")}
        >
          <PanelRightIconSvg size={ICON.sm} />
          {activeCardCount > 0 && (
            <span
              className="leadero-action-panel-badge"
              aria-label={String(activeCardCount)}
            >
              {activeCardCount}
            </span>
          )}
        </Button>
      )}
      {!collapsed && (
        <>
          <div className="leadero-action-panel-header">
            {getString("action-panel-title")}
          </div>
          <ScrollArea className="leadero-action-panel-body leadero-scroll">
            {children}
          </ScrollArea>
        </>
      )}
    </aside>
  );
}
