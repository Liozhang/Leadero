/**
 * ErrorBanner.tsx — re-export 自 ui/alert（error tone 专用）。
 *
 * 由原独立实现迁移到 ui/alert.tsx 的 Banner（tone=error），
 * 对外 API 完全不变（message/onDismiss/onRetry/className），
 * 25 个消费端零改动。
 *
 * @module react/components/ui/ErrorBanner
 */

import * as React from "react";
import { Banner } from "./alert";

interface ErrorBannerProps {
  /** Error message to display */
  message: string;
  /** If provided, clicking the banner calls this handler */
  onDismiss?: () => void;
  /** If provided, renders a Retry button calling this handler */
  onRetry?: () => void;
  /** Additional className for the wrapper div */
  className?: string;
}

function ErrorBanner({
  message,
  onDismiss,
  onRetry,
  className,
}: ErrorBannerProps): React.ReactElement {
  return (
    <Banner
      message={message}
      tone="error"
      onDismiss={onDismiss}
      onRetry={onRetry}
      className={className}
    />
  );
}

export { ErrorBanner };
export default ErrorBanner;
