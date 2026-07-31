/**
 * Banner — 通用通知横幅（success / error / info 三态）。
 *
 * ErrorBanner 只支持 error 单态且语义绑定"错误"；Research 等场景需要 success（研究完成/
 * 删除成功）和 error（启动失败）并存，故抽此通用组件。
 *
 * 配色用深色底 + 白字（--accent-green-dark / --accent-red-strong / --accent-blue-strong），
 * 对比度达 WCAG AA 4.5:1（与原 hub-research-notification 的验证一致：
 * --accent-green(#22c55e)+白字仅 2.6:1 不达标，故用 -dark/strong 变体）。
 *
 * @module react/components/ui/Banner
 */

import React from 'react';
import { getString } from '../../utils/locale';

export type BannerTone = 'success' | 'error' | 'info';

interface BannerProps {
  /** 通知文案 */
  children: React.ReactNode;
  /** 语义色调：success=绿、error=红、info=蓝 */
  tone?: BannerTone;
  /** 提供则渲染关闭按钮，点击调此回调 */
  onDismiss?: () => void;
  /** 提供则渲染重试按钮（如加载失败时重新拉取） */
  onRetry?: () => void;
  /** 额外 className */
  className?: string;
}

export const Banner: React.FC<BannerProps> = ({
  children,
  tone = 'info',
  onDismiss,
  onRetry,
  className,
}) => (
  <div
    className={`leadero-banner leadero-banner-${tone}${className ? ` ${className}` : ''}`}
    role={tone === 'error' ? 'alert' : 'status'}
    aria-live={tone === 'error' ? 'assertive' : 'polite'}
  >
    <span className="leadero-banner-message">{children}</span>
    {onRetry && (
      <button
        type="button"
        className="leadero-banner-retry"
        onClick={onRetry}
      >
        {getString('btn-retry')}
      </button>
    )}
    {onDismiss && (
      <button
        type="button"
        className="leadero-banner-close"
        onClick={onDismiss}
        aria-label={getString('common-close')}
      >
        ×
      </button>
    )}
  </div>
);

export default Banner;
