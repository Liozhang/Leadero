/**
 * ErrorBanner — Error message banner.
 *
 * Wraps .leadero-error-banner CSS from leadero-shared.css.
 * Set `onDismiss` to make the banner clickable (adds cursor pointer).
 *
 * @module react/components/ui/ErrorBanner
 */

import React from 'react';

interface ErrorBannerProps {
  /** Error message to display */
  message: string;
  /** If provided, clicking the banner calls this handler */
  onDismiss?: () => void;
  /** Additional className for the wrapper div */
  className?: string;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  message,
  onDismiss,
  className,
}) => (
  <div
    className={`leadero-error-banner${onDismiss ? ' leadero-error-banner-dismissible' : ''}${className ? ` ${className}` : ''}`}
    role="alert"
    {...(onDismiss ? { onClick: onDismiss } : {})}
  >
    {message}
  </div>
);

export default ErrorBanner;
