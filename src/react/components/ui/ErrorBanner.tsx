/**
 * ErrorBanner — Error message banner.
 *
 * Wraps .leadero-error-banner CSS from leadero-shared.css.
 * Set `onDismiss` to make the banner clickable (adds cursor pointer).
 * Set `onRetry` to render a "Retry" button (recovery affordance for
 * fetch-failure errors — previously only dismiss was available, leaving
 * the user no in-place recovery path).
 *
 * @module react/components/ui/ErrorBanner
 */

import React from 'react';
import { getString } from '../../utils/locale';

interface ErrorBannerProps {
  /** Error message to display */
  message: string;
  /** If provided, clicking the banner calls this handler */
  onDismiss?: () => void;
  /** If provided, renders a Retry button calling this handler (re-trigger fetch) */
  onRetry?: () => void;
  /** Additional className for the wrapper div */
  className?: string;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  message,
  onDismiss,
  onRetry,
  className,
}) => (
  <div
    className={`leadero-error-banner${onDismiss ? ' leadero-error-banner-dismissible' : ''}${onRetry ? ' leadero-error-banner-retryable' : ''}${className ? ` ${className}` : ''}`}
    role="alert"
    {...(onDismiss ? {
      tabIndex: 0,
      onClick: onDismiss,
      onKeyDown: (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onDismiss();
        }
      }
    } : {})}
  >
    <span className="leadero-error-banner-message">{message}</span>
    {onRetry && (
      <button
        type="button"
        className="leadero-error-banner-retry"
        aria-label={getString('btn-retry')}
        onClick={e => {
          e.stopPropagation();
          onRetry();
        }}
      >
        {getString('btn-retry')}
      </button>
    )}
  </div>
);

export default ErrorBanner;
