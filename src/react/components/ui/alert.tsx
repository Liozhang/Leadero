/**
 * alert.tsx — 统一通知横幅（合并 Banner + ErrorBanner）。
 *
 * 合并 leadero 原 Banner（success/error/info 三态）与 ErrorBanner（error 单态）
 * 为单一组件（官方 v4 Alert 表面度量）。两个旧组件保留为 re-export shim，
 * 26 个消费端零改动。
 *
 * API：
 *   <Banner tone="success" onDismiss={...} onRetry={...}>消息</Banner>
 *   <ErrorBanner message="出错" onDismiss={...} onRetry={...} />
 *
 * 表面度量对齐官方 v4 Alert（rounded-lg / px-4 py-3 / text-sm）；tone 四态
 * 着色为 leadero 扩展（官方只有 default/destructive），API 冻结。
 * 保留 Banner 的 role/aria-live 语义 + ErrorBanner 的键盘 Enter/Space 关闭。
 *
 * @module react/components/ui/alert
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { getString } from "../../utils/locale";
import { Button } from "./button";

export type BannerTone = "success" | "error" | "info" | "warn";

// tone → Tailwind 颜色映射（与原 leadero-banner-<tone> 视觉一致；
// warn 为 v1.5x 画廊批新增——文字档对齐 Badge.warning 的 --signal-yellow-text）
const TONE_CLASS: Record<BannerTone, string> = {
  success: "bg-success/6 text-success border-success/30",
  error: "bg-destructive/6 text-destructive border-destructive/30",
  info: "bg-info/6 text-info border-info/30",
  warn: "bg-warning/6 text-[color:var(--signal-yellow-text)] border-warning/30",
};

interface BannerProps {
  /** 通知文案（或 children） */
  children?: React.ReactNode;
  /** 消息文本（ErrorBanner 兼容：优先于 children） */
  message?: string;
  /** 语义色调：success=绿、error=红、info=蓝、warn=黄 */
  tone?: BannerTone;
  /** 提供则渲染关闭按钮，点击调此回调 */
  onDismiss?: () => void;
  /** 提供则渲染重试按钮（如加载失败时重新拉取） */
  onRetry?: () => void;
  /** 额外 className */
  className?: string;
}

function Banner({
  children,
  message,
  tone = "info",
  onDismiss,
  onRetry,
  className,
}: BannerProps): React.ReactElement {
  const content = message ?? children;
  return (
    <div
      data-slot="alert"
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      className={cn(
        "flex items-center gap-3 rounded-[var(--card-radius)] border py-[9px] px-3 text-[12.5px]",
        TONE_CLASS[tone],
        className,
      )}
      {...(onDismiss
        ? {
            tabIndex: 0,
            onClick: onDismiss,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onDismiss();
              }
            },
          }
        : {})}
    >
      <span className="flex-1">{content}</span>
      {onRetry && (
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onRetry();
          }}
        >
          {getString("btn-retry")}
        </Button>
      )}
      {onDismiss && (
        <button
          type="button"
          data-slot="alert-close"
          className="shrink-0 cursor-pointer rounded-[var(--radius-btn)] text-current/60 transition-colors hover:text-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label={getString("common-close")}
        >
          ×
        </button>
      )}
    </div>
  );
}

export { Banner };
export default Banner;
